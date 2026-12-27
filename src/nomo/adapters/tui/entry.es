module nomo.adapters.tui.entry;

import std.memory.{MemoryConflict, StorageError};
import nomo.adapters.tui.runtime.workers.AgentScenes;
public import nomo.adapters.tui.runtime.ports.ApplicationRunner;
import std.task.Async;
import nomo.application.execution.ports.AttemptRepository;
import std.effects.Clock;
import std.effects.Command;
import nomo.application.conversation.ports.ConversationCatalog;
import nomo.application.conversation.ports.ConversationReader;
import nomo.application.conversation.ports.ConversationWriter;
import nomo.adapters.tui.core.ports.Dashboard;
import nomo.adapters.tui.core.ports.Draft;
import nomo.adapters.tui.core.ports.DraftRepository;
import nomo.adapters.tui.core.ports.Event;
import std.effects.Fs;
import nomo.adapters.tui.runtime.workers.InputReader;
import nomo.adapters.tui.core.ports.InterruptedLookup;
import nomo.application.resources.LaunchRoot;
import nomo.adapters.tui.runtime.mailbox.Mailbox;
import nomo.adapters.tui.core.ports.MessageOutbox;
import nomo.adapters.tui.core.ports.ModelPreferences;
import nomo.adapters.tui.core.ports.ModelTransfer;
import nomo.adapters.tui.core.ports.Outcome;
import nomo.adapters.tui.core.ports.Pane;
import nomo.adapters.tui.runtime.ports.PresentationJob;
import nomo.adapters.tui.runtime.presenter.Presenter;
import nomo.application.workspace.ports.ProjectFileSource;
import nomo.application.resources.ProjectRoot;
import nomo.adapters.tui.runtime.ports.ReadEarlier;
import std.task.scheduler.SchedulerHandle;
import nomo.adapters.tui.runtime.workers.ScopedPresentationJobs;
import nomo.adapters.tui.runtime.workers.SelectionTask;
import nomo.adapters.tui.core.ports.Session;
import nomo.adapters.tui.runtime.ports.SessionLaunch;
import nomo.adapters.tui.runtime.workers.SessionSelectionWriter;
import nomo.adapters.tui.core.ports.SessionStart;
import nomo.adapters.tui.runtime.workers.SessionWorkers;
import nomo.application.signal.Signal;
import std.effects.Terminal;
import nomo.adapters.tui.runtime.ports.TerminalDevices;
import std.terminal.TerminalSession;
import nomo.application.conversation.ports.TranscriptPageSize;
import nomo.application.conversation.ports.TranscriptReader;
import nomo.adapters.tui.runtime.ports.WorkerTask;
import nomo.application.execution.attempts.complete_attempt;
import nomo.adapters.tui.core.session.initial;
import nomo.adapters.tui.runtime.loop.interact;
import nomo.adapters.tui.core.session.option;
import nomo.adapters.tui.runtime.workers.persist_selection;
import std.io.println;
import nomo.adapters.tui.runtime.mailbox.publish;
import nomo.adapters.tui.runtime.workers.render_graph;
import nomo.application.execution.attempts.returned;
import nomo.adapters.tui.runtime.workers.settle;
import std.task.run as task_run;
import std.task.start as task_start;
import nomo.adapters.tui.io.terminal.timing;
import nomo.adapters.tui.runtime.workers.work;

public flow configure_provider(argv: Array<string>) -> i32 ![
    std.effects.Terminal::open, std.effects.Terminal::close, std.effects.Terminal::size,
    std.effects.Terminal::write, std.effects.Terminal::flush, std.effects.Terminal::read_event,
    std.effects.Fs::atomic_replace<LaunchRoot>, Error<std.fs.IOError>,
    Error<std.terminal.TerminalError>, Error<std.resource.ResourceError>, Error<IndexError>, Error<BudgetExceeded>
] {
    return std.resource.scope(() => {
        let terminal = nomo.adapters.tui.io.terminal.open();
        let saved = nomo.adapters.tui.components.provider.edit(terminal, argv);
        nomo.adapters.tui.io.terminal.close(terminal);
        return if saved { 1 } else { 0 };
    });
}

// ABC's ArgvPacketV1 holds 1024 bytes. Load the variable-size catalog from
// the private launch region, outside the project and the conversation store.
public flow provider_catalog() -> Array<string> ![std.effects.Fs::read<LaunchRoot>, Error<std.fs.IOError>, Error<std.fs.ReadLimitError>] {
    let path = std.fs.path<LaunchRoot>("catalog.json").unwrap();
    let text = std.codec.text.utf8_decode(std.fs.read_bytes_limited(path, 1048576), std.codec.text.Strict).unwrap();
    return nomo.domain.wire.decode_fields(text).unwrap();
}

public flow split_launch(args: Array<string>) -> (Array<string>, Array<string>) {
    let end = args.iter().enumerate().filter_map(pair => {
        let (index, value) = pair;
        return if value == "--gui-settings" && args.get(index + 1) == Some("--gui-model") { Some(index) } else { None() };
    }).last().unwrap_or(args.len());
    return (args.iter().take(end).collect(), args.iter().skip(end + 1).collect());
}

public effect InterfaceLifetime {
    action close(state: Session) -> Session;
}

// Keep wheel reports aimed at the growing composer in its own input path.

public flow run<S ~ DraftRepository + MessageOutbox + ModelPreferences, R ~ ConversationReader + TranscriptReader + ConversationCatalog, F ~ ProjectFileSource, B ~ nomo.adapters.tui.runtime.ports.SessionWorker>(project: string, args: Array<string>, body: B, drafts: S, history: R, files: F, transfer: Option<ModelTransfer>, trace_ui: bool = false, demo: Option<Dashboard> = None(), presentation: nomo.adapters.tui.runtime.ports.PresentationOptions = nomo.adapters.tui.runtime.ports.PresentationOptions { selected = None(), pane = Pane::Chat, frame_limit = None() }) -> Outcome ![
    Command,
    Async,
    Clock,
    Error<std.command.PtyError>,
    Error<std.runtime.time.TimeError>,
    Error<std.resource.ResourceError>,
    Agentic,
    Memory,
    Console,
    Fs::read<ProjectRoot>,
    Fs::list<ProjectRoot>,
    Fs::stat<ProjectRoot>,
    Fs::atomic_replace<ProjectRoot>,
    Fs::atomic_replace<LaunchRoot>,
    Error<StorageError>,
    Error<MemoryConflict>,
    Error<std.fs.IOError>,
    Error<std.fs.ReadLimitError>,
    Error<std.io.IOError>,
    Error<IndexError>,
    Error<BudgetExceeded>,
    std.effects.Clipboard::write_text, Terminal::open, Terminal::close, Terminal::size, Terminal::read_event, Terminal::write, Terminal::flush,
    Error<std.terminal.TerminalError>
] {
    let draft = drafts.load(project).unwrap_or(Draft { left = "", right = "" });
    drafts.save(project, Draft { left = "", right = "" });
    return std.resource.scope(() => {
        let state = handle {
            task_run((scheduler: SchedulerHandle) => {
                let launch: WorkerTask<unit> = (destination: SessionStart, channel: Mailbox) => {
                    let running = task_start(() => work(body, destination, channel));
                };
                let read_earlier: ReadEarlier = (id: string, end: i64, pane: Pane, channel: Mailbox) => {
                    let running = task_start(() => {
                        if trace_ui { timing(if pane == Pane::Graph { "tools.read" } else { "history.read" }, id, " before=" + std.text.from_i64(end)); }
                        let page = handle (if pane == Pane::Graph { Some(history.tool_history(id, end)) }
                            else { Some(history.transcript(id, 0, end, Some(TranscriptPageSize))) }) with {
                            Error<StorageError>::raise(_) => finish None();
                            Error<BudgetExceeded>::raise(_) => finish None();
                        };
                        if trace_ui { timing(if pane == Pane::Graph { "tools.return" } else { "history.return" }, id, " before=" + std.text.from_i64(end)); }
                        publish(channel, if pane == Pane::Graph { Event::ToolHistory(id, end, page) } else { Event::Earlier(id, end, page) });
                    });
                };
                let writer = SessionSelectionWriter { pending = None(), busy = false };
                var selection_task: Option<SelectionTask> = None();
                let selection_write: (Option<string>) -> unit ![Async, Memory, Error<StorageError>] = (next: Option<string>) => {
                    match next {
                        Some(id) => if writer.offer(id) {
                            let task: SelectionTask = task_start(() => persist_selection(writer, history, project));
                            selection_task = Some(task);
                        } else { () },
                        None() => settle(selection_task),
                    }
                };
                let ui = Signal::new(scheduler);
                let read_input: (InputReader, TerminalSession) -> unit ![Terminal::read_event, Error<std.terminal.TerminalError>, Error<BudgetExceeded>] = (reader: InputReader, terminal: TerminalSession) => {
                    let pending = task_start(() => nomo.adapters.tui.runtime.workers.read_input(reader, terminal, ui));
                };
                let scenes = AgentScenes { busy = false, saved = [] };
                let jobs = ScopedPresentationJobs { scenes, ready = ui.another(), pending = [] };
                let preparations = task_start(() => {
                    while true {
                        match nomo.adapters.tui.runtime.workers.next_presentation(jobs) {
                            PresentationJob::Layout(job, session) => {
                                let pending = task_start(() => job.run(trace_ui, session, () => ui.notify()));
                            },
                            PresentationJob::Graph(job) => {
                                let pending = task_start(() => render_graph(job, scenes, ui));
                            },
                        }
                    }
                });
                let workers = SessionWorkers { endpoints = Map::new(), next_endpoint = 0 };
                let endpoint = workers.register(nomo.adapters.tui.runtime.mailbox.open(ui));
                let fresh = initial(project, args, draft, endpoint);
                let opening = fresh { dashboard = demo.unwrap_or(fresh.dashboard),
                    desk = fresh.desk { pane = presentation.pane, graph_node = presentation.selected.unwrap_or(fresh.desk.graph_node) } };
                let presenter = Presenter::new();
                let sessions = history.sessions(project).iter().map(item => nomo.adapters.tui.core.ports.Choice { id = item.id, title = item.title }).collect();
                let devices = TerminalDevices {
                    display = nomo.adapters.tui.io.terminal.NativeTerminal {},
                    clipboard = nomo.adapters.tui.io.terminal.NativeClipboard { writer = nomo.adapters.tui.io.terminal.ClipboardWriter::new() },
                    diagnostics = nomo.adapters.tui.io.terminal.NativeDiagnostics {},
                    appearance = nomo.adapters.tui.io.terminal.NativeAppearance {
                        theme = nomo.adapters.tui.io.terminal.AutoTheme { appearance = nomo.adapters.tui.render.theme.Appearance::Terminal, ticks = 0 }
                    }
                };
                let state = interact(opening { desk = opening.desk { sessions } }, presenter, ui, read_input, history, drafts, files, launch, read_earlier, selection_write,
                    option(args, "--gui-default-model", option(args, "--gui-model", "MiniMax-M3.1-Flash")),
                    option(args, "--gui-override", "false") == "true",
                    args.iter().any(item => item == "--gui-screen-held"), trace_ui, transfer, workers, devices, jobs, presentation.frame_limit)
                    with nomo.adapters.tui.runtime.workers.session_bindings(workers)
                    with nomo.adapters.tui.runtime.workers.workbench_bindings(launch, workers)
                    with { nomo.adapters.tui.core.ports.CommandParsing::parse(text) => (nomo.adapters.tui.io.application.ExistingCommandParser {}).parse(text); };
                perform InterfaceLifetime::close(state)
            })
        } with {
            InterfaceLifetime::close(state) => finish state;
        };
        drafts.save(if state.desk.session == "" { project } else { state.desk.session }, state.message_draft.unwrap_or(state.draft));
        match state.restart {
            Some(outcome) => { return outcome; },
            None() => {
                return Outcome::Exited(state.exit.unwrap_or(0));
            },
        }
    });
}

public flow launch<R ~ ConversationCatalog + ConversationReader + ConversationWriter + TranscriptReader + nomo.application.conversation.ports.ConversationTitleStore + nomo.application.conversation.ports.ResultPublication, A ~ AttemptRepository, F ~ ProjectFileSource, M ~ nomo.application.conversation.ports.ConversationTitleModel, E ~ ApplicationRunner>(argv: Array<string>, history: R, attempts: A, files: F, title_model: M, check_command: Option<Array<string>>, application_entry: E, interrupted_lookup: InterruptedLookup) -> i32 ![
    Command,
    Async,
    Clock,
    Error<std.command.PtyError>,
    Error<std.runtime.time.TimeError>,
    Error<std.resource.ResourceError>,
    Agentic,
    Memory,
    Console,
    Fs::read<ProjectRoot>,
    Fs::list<ProjectRoot>,
    Fs::stat<ProjectRoot>,
    Fs::atomic_replace<ProjectRoot>,
    Fs::atomic_replace<LaunchRoot>,
    Error<StorageError>,
    Error<MemoryConflict>,
    Error<std.fs.IOError>,
    Error<std.fs.ReadLimitError>,
    Error<std.io.IOError>,
    Error<IndexError>,
    Error<BudgetExceeded>,
    std.effects.Clipboard::write_text, Terminal::open, Terminal::close, Terminal::size, Terminal::read_event, Terminal::write, Terminal::flush,
    Error<std.terminal.TerminalError>
] {
    let (arguments, args) = split_launch(argv);
    let trace_ui = args.iter().any(item => item == "--gui-trace-ui");
    let index = arguments.iter().position(item => item == "--workspace").unwrap();
    let workspace = arguments.get(index + 1).unwrap();
    let fault = if args.len() >= 6 && args.get(args.len() - 4) == Some("--gui-error") && args.get(args.len() - 6) == Some("--gui-host") { Some(args.len() - 4) } else { None() };
    match fault {
        Some(at) => {
            let id = arguments.iter().position(item => item == "--id").map(index => arguments.get(index + 1).unwrap());
            let session = match id {
                Some(requested) => requested,
                None() => match history.selected(workspace) {
                    Some(current) => current,
                    None() => history.create(workspace, "New conversation").id,
                },
            };
            if history.load(session).workspace == workspace {
                let notice = args.get(at + 1).unwrap();
                if args.get(at + 3) == Some("workspace") {
                    history.append(session, "notice", "workspace", notice, -1);
                } else {
                    if args.get(at + 3) == Some("command") {
                        match interrupted_lookup(session, true) {
                            Some(command) => {
                                returned(attempts, history, command.id, "error", "command", notice, command.input_event);
                                complete_attempt(attempts, history, history, command.id);
                            },
                            None() => (),
                        }
                    }
                    nomo.adapters.tui.io.application.record_interruption(attempts, history, session, notice, interrupted_lookup);
                }
            }
        },
        None() => (),
    }
    let host = args.iter().position(item => item == "--gui-host").map(at => args.get(at + 1).unwrap()).unwrap_or("");
    let store = nomo.adapters.tui.io.storage.NativeWorkbench {};
    let check = check_command;
    let config = SessionLaunch { workspace, arguments, check, trace_ui };
    let in_app = args.iter().any(item => item == "--gui-confirm");
    let runtime = nomo.adapters.tui.runtime.workers.SessionRuntime {
        config, history, attempts, title_model, application = application_entry,
        bridge = nomo.adapters.tui.io.application.NativeApplication {
            history, in_app,
            access = nomo.application.execution.permissions.open(option(args, "--gui-programs", ""), in_app)
        },
        diagnostics = nomo.adapters.tui.io.terminal.NativeDiagnostics {}
    };

    let source = args.iter().position(item => item == "--gui-submit-from").map(at => args.get(at + 1).unwrap()).unwrap_or("");
    let transfer = if source == "" { None() } else {
        let id = arguments.iter().position(item => item == "--id").map(at => arguments.get(at + 1).unwrap()).unwrap_or("");
        let model = args.iter().position(item => item == "--gui-model").map(at => args.get(at + 1).unwrap()).unwrap_or("");
        let service = args.iter().position(item => item == "--gui-service").map(at => args.get(at + 1).unwrap()).unwrap_or("");
        store.claim(source, id, model, service)
    };
    match run(workspace, args, runtime, store, history, files, transfer, trace_ui) {
        Outcome::Exited(code) => {
            if code != 0 { abort("Nomo workspace stopped; retained work can be inspected on restart"); }
            return 0;
        },
        Outcome::Configure(session, endpoint) => {
            let setup = nomo.domain.wire.encode([session, endpoint], "Invalid provider", "Could not encode provider").unwrap();
            std.io.eprintln("NOMO_TUI_PROVIDER_SETUP " + setup);
            return 2;
        },
        Outcome::Restart(transfer) => {
            if transfer.queues.is_empty() {
                let choice = nomo.domain.wire.encode([transfer.session, transfer.model, transfer.service], "Invalid provider", "Could not encode provider").unwrap();
                std.io.eprintln("NOMO_TUI_MODEL_HANDOFF " + choice);
                return 1;
            }
            store.stage(host, transfer);
            let route = nomo.domain.wire.encode([transfer.session, transfer.model], "Invalid model selection", "Could not encode model selection").unwrap();
            std.io.eprintln("NOMO_TUI_MODEL_HANDOFF " + route);
            return 1;
        },
    }
}

public flow run_demo(args: Array<string>) -> i32 ![
    Command,
    Async,
    Clock,
    Error<std.command.PtyError>,
    Error<std.runtime.time.TimeError>,
    Error<std.resource.ResourceError>,
    Agentic,
    Memory,
    Console,
    Fs::read<ProjectRoot>,
    Fs::list<ProjectRoot>,
    Fs::stat<ProjectRoot>,
    Fs::atomic_replace<ProjectRoot>,
    Fs::atomic_replace<LaunchRoot>,
    Error<StorageError>,
    Error<MemoryConflict>,
    Error<std.fs.IOError>,
    Error<std.fs.ReadLimitError>,
    Error<std.io.IOError>,
    Error<IndexError>,
    Error<BudgetExceeded>,
    std.effects.Clipboard::write_text, Terminal::open, Terminal::close, Terminal::size, Terminal::read_event, Terminal::write, Terminal::flush,
    Error<std.terminal.TerminalError>
] {
    let config = match nomo.adapters.tui.demo.options(args) { Ok(value) => value, Err(message) => { println(message); return 2; } };
    if config.help || !config.demo { nomo.adapters.tui.demo.usage(); return 0; }
    if config.export_frames { return nomo.adapters.tui.demo.main(args); }
    let fixture = nomo.adapters.tui.demo.workbench();
    let worker = nomo.adapters.tui.demo.DemoRuntime { fixture };
    return match nomo.adapters.tui.entry.run("reading-room", ["--gui-model", "sample-model", "--gui-service", "demo", "--gui-default-model", "sample-model"],
        worker, fixture, fixture, fixture, None(), false, Some(nomo.adapters.tui.demo.example()),
        nomo.adapters.tui.runtime.ports.PresentationOptions { selected = Some(config.selected),
            pane = if args.iter().any(item => item == "--agent") { Pane::Graph } else { Pane::Chat },
            frame_limit = if config.bounded { Some(config.frames) } else { None() } }) {
        Outcome::Exited(code) => code,
        Outcome::Restart(_) => 0,
        Outcome::Configure(_, _) => 0,
    };
}

public flow preview(args: Array<string>) -> i32 = nomo.adapters.tui.demo.main(args);
