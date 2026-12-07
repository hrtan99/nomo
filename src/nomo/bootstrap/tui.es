module nomo.bootstrap.tui;

import nomo.adapters.storage.tui.NativeWorkbench;
import nomo.adapters.storage.journals.NativeAttempts;
import nomo.application.execution.attempts.{returned, complete_attempt};
import nomo.adapters.storage.conversations.{NativeHistory, conversation_cache};
import nomo.adapters.tui.bindings.run as bind_ui;
import nomo.adapters.tui.controller.{ApplicationTask, WorkerTask, SessionStart, Outcome, split_launch, run as run_ui};
import nomo.application.conversation.ports.{ConversationCatalog, ConversationReader, ConversationWriter, TurnControl};
import nomo.application.conversation.ports.acquire_turn;
import nomo.application.execution.ports.AttemptRepository;
import nomo.adapters.tui.mailbox.Mailbox;
import nomo.application.resources.{ProjectRoot, LaunchRoot};
import std.effects.{Command, Fs, Clock, Terminal};
import std.task.Async;
import nomo.bootstrap.main.application_run;
import nomo.domain.conversation.EntryMode;

flow record_interruption(attempts: NativeAttempts, history: NativeHistory, session: string, notice: string) -> unit {
    match attempts.interrupted(session, false) {
        Some(attempt) => {
            returned(attempts, history, attempt.id, "error", "operation", notice, attempt.input_event);
            complete_attempt(attempts, history, history, attempt.id);
        },
        None() => { history.append(session, "error", "operation", notice, -1); },
    }
}


public flow run(argv: Array<string>) -> i32 ![
    Command,
    Async,
    Clock,
    Error<std.command.PtyError>,
    Error<std.runtime.time.TimeError>,
    Error<std.resource.ResourceError>,
    Agentic,
    Memory,
    Console,
    Fs.read<ProjectRoot>,
    Fs.list<ProjectRoot>,
    Fs.stat<ProjectRoot>,
    Fs.atomic_replace<ProjectRoot>,
    Fs.atomic_replace<LaunchRoot>,
    Error<StorageError>,
    Error<MemoryConflict>,
    Error<std.fs.IOError>,
    Error<std.fs.ReadLimitError>,
    Error<std.io.IOError>,
    Error<IndexError>,
    Error<BudgetExceeded>,
    std.effects.Clipboard.write_text, Terminal.open, Terminal.close, Terminal.size, Terminal.read_event, Terminal.write, Terminal.flush,
    Error<std.terminal.TerminalError>
] {
    let (options, tool_rounds) = nomo.bootstrap.main.tool_round_options(argv);
    let (arguments, args) = split_launch(options);
    let trace_ui = args.iter().any(item => item == "--gui-trace-ui");
    let index = arguments.iter().position(item => item == "--workspace").unwrap();
    let workspace = arguments.get(index + 1).unwrap();
    let reply = Some(conversation_cache());
    let projection = Some(nomo.adapters.codec.rolling_context());
    let history = NativeHistory { control = None(), reply };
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
                let attempts = NativeAttempts { host = args.get(at + 2).unwrap(), control = None() };
                if args.get(at + 3) == Some("workspace") {
                    history.append(session, "notice", "workspace", notice, -1);
                } else {
                    if args.get(at + 3) == Some("command") {
                        match attempts.interrupted(session, true) {
                            Some(command) => {
                                returned(attempts, history, command.id, "error", "command", notice, command.input_event);
                                complete_attempt(attempts, history, history, command.id);
                            },
                            None() => (),
                        }
                    }
                    record_interruption(attempts, history, session, notice);
                }
            }
        },
        None() => (),
    }
    let host = args.iter().position(item => item == "--gui-host").map(at => args.get(at + 1).unwrap()).unwrap_or("");
    let store = NativeWorkbench {};
    let check = nomo.adapters.cli.input.options_parse(arguments).check;
    let worker: WorkerTask<i32> = (start: SessionStart, channel: Mailbox) => {
        match start {
            SessionStart.Title(id, request, model) => {
                let title = handle nomo.application.conversation.session.name_conversation(
                    nomo.adapters.model.summary.NativeTitleModel {}, history, id, request, model
                ) with {
                    Error<StorageError>.raise(_) => finish None();
                    Error<MemoryConflict>.raise(_) => finish None();
                };
                match title {
                    Some(value) => nomo.adapters.tui.mailbox.publish(channel, nomo.adapters.tui.mailbox.Event.Titled(id, value)),
                    None() => (),
                }
                return 0;
            },
            _ => (),
        }
        let base = ["--workspace", workspace];
        let argv = match start {
            SessionStart.Initial => arguments,
            SessionStart.Turn(id, text, _) => base.extend(["--id", id, "--once", text]),
            SessionStart.Existing(id) => base.extend(["--id", id]),
            SessionStart.New(title) => if title == "" { base.push("--new") } else { base.extend(["--new", "--title", title]) },
            SessionStart.Title(_, _, _) => base,
        };
        let options = match (start, check) {
            (SessionStart.Initial, _) => argv,
            (_, Some(command)) => argv.push("--check").extend(command),
            _ => argv,
        };
        let control = match start { SessionStart.Turn(_, _, turn) => turn, _ => channel.turn_control() };
        let application: ApplicationTask = () => {
            match start {
                SessionStart.Turn(_, _, _) => {
                    return nomo.bootstrap.main.configured_run(options, EntryMode.Workbench, host, control, tool_rounds, reply, projection)
                        with nomo.adapters.tui.mailbox.terminal_bindings(channel);
                },
                _ => {
                    return application_run(options, EntryMode.Workbench, host, control, tool_rounds, reply, projection);
                },
            }
        };
        let attempts = NativeAttempts { host, control = Some(control) };
        let interrupted: (string) -> unit ![Memory, Error<StorageError>, Error<MemoryConflict>, Error<BudgetExceeded>] = (session: string) => {
            let id = control.current_attempt();
            if id != "" {
                let run = attempts.load(id);
                returned(attempts, history, id, "error", "operation", "You stopped this turn. Completed tool actions are recorded in Activity.", run.input_event);
                complete_attempt(attempts, history, history, id);
            }
        };
        match start {
            SessionStart.Turn(id, _, _) => {
                let stop = control.peers().listen(control.number());
                let done = std.task.race<bool, std.runtime.time.TimeError>([
                    () => {
                        let ticket = if trace_ui { " turn=" + std.text.from_usize(control.number()) } else { "" };
                        if trace_ui { nomo.adapters.tui.terminal.timing("turn.admission", id, ticket); }
                        acquire_turn(control);
                        if trace_ui { nomo.adapters.tui.terminal.timing("turn.run", id, ticket); }
                        let lane = control.number();
                        handle bind_ui(application, channel, history, interrupted, true) with {
                            std.effects.ModelText.delta(request, text) => if channel.stream(lane, request, text) {
                                channel.display_signal().notify();
                                perform std.task.Async.yield()
                            } else { () };
                        };
                        if trace_ui { nomo.adapters.tui.terminal.timing("turn.return", id, ticket); }
                        return true;
                    },
                    () => {
                        while true {
                            if control.requested() && !control.owns_section() { break; }
                            stop.wait();
                        }
                        return false;
                    },
                ]);
                if !done { acquire_turn(control); interrupted(id); }
                nomo.application.conversation.ports.release_turn(control);
                control.peers().unlisten(control.number());
                return 0;
            },
            _ => { return bind_ui(application, channel, history, interrupted); },
        }
    };
    let source = args.iter().position(item => item == "--gui-submit-from").map(at => args.get(at + 1).unwrap()).unwrap_or("");
    let transfer = if source == "" { None() } else {
        let id = arguments.iter().position(item => item == "--id").map(at => arguments.get(at + 1).unwrap()).unwrap_or("");
        let model = args.iter().position(item => item == "--gui-model").map(at => args.get(at + 1).unwrap()).unwrap_or("");
        let service = args.iter().position(item => item == "--gui-service").map(at => args.get(at + 1).unwrap()).unwrap_or("");
        store.claim(source, id, model, service)
    };
    match run_ui(workspace, args, worker, store, history, nomo.adapters.filesystem.workspace.ProjectFiles {}, transfer, trace_ui) {
        Outcome.Exited(code) => {
            if code != 0 { abort("Nomo workspace stopped; retained work can be inspected on restart"); }
            return 0;
        },
        Outcome.Restart(transfer) => {
            store.stage(host, transfer);
            let route = nomo.domain.wire.encode([transfer.session, transfer.model], "Invalid model selection", "Could not encode model selection").unwrap();
            std.io.eprintln("NOMO_TUI_MODEL_HANDOFF " + route);
            return 1;
        },
    }
}
