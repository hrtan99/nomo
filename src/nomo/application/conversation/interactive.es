module nomo.application.conversation.interactive;

import std.host.sandbox.DefaultCommandSandbox;
import std.memory.{MemoryConflict, StorageError};
import nomo.domain.archives.{CopyKind, CopyPhase};
import nomo.application.conversation.ports.{
    ConversationCatalog,
    ConversationOutput,
    ConversationPicker,
    ConversationReader,
    TranscriptReader,
    ConversationService,
    ConversationWriter,
    SessionChoice,
    WorkspaceSnapshot,
    ResultPublication,
    ApplicationEvent,
    ApplicationRequests, TurnControl,
    ApplicationEvents
};
import nomo.application.conversation.session.{ready, select, supported};
import nomo.application.editing.ports.ChangeOperations;
import nomo.application.execution.attempts.{report_phase, resolve};
import nomo.application.execution.commands.{checks_run, commands_requests_execute, git_execute};
import nomo.application.execution.ports.{AttemptRepository, CommandOperations, ProcessOperations, TerminalOperations};
import nomo.application.resources.{LaunchRoot, ProjectRoot};
import nomo.application.scope.{SessionContext, SettingsContext};
import nomo.application.transfer.ports.TransferOperations;
import nomo.application.workspace.ports.{ProjectOperations, WorkspaceObservations};
import nomo.application.workspace.service.{find_files, search_project};
import nomo.domain.commands.{Command as commands_Command, GitRequest, ProcessRequest, TerminalRequest};
import nomo.domain.conversation.{EntryMode, Options, SavedSession, SessionSelection, forwarded, offline};
import nomo.domain.settings.{Settings, status};
import nomo.domain.workspace.LaunchRequest;
import std.effects.Fs;
import std.fs.{IOError, ReadLimitError};
import std.io.IOError as io_IOError;
import std.text.contains;

// Pure control state only: no admission, durable fact, approval or work authority.
public enum State {
    First,
    Second,
    Stopped(i32)
}

public flow fresh(continuing: bool) -> State {
    return if continuing {
        State::Second
    } else {
        State::First
    };
}

public flow turn(state: State) -> i32 {
    return match state {
        State::First => 1,
        State::Second => 2,
        State::Stopped(last) => last
    };
}

public flow work_error(state: State) -> string {
    return match state {
        State::First => "",
        State::Second => "",
        State::Stopped(_) => "terminal session stopped; no retry or third turn",
    };
}

// Only the existing work-chain call's confirmed success may advance the session.
// Help/show/EOF never call this transition; --once always ends the invocation.
public flow after_turn(state: State, confirmed: bool, once: bool) -> Result<State, string> {
    return match state {
        State::First => Ok(if confirmed && !once {
            State::Second
        } else {
            State::Stopped(1)
        }),
        State::Second => Ok(State::Stopped(2)),
        State::Stopped(_) => Err("terminal session stopped; no retry or third turn"),
    };
}

flow show_git(session: string, request: GitRequest) -> unit {
    let output = handle git_execute(request) with {
        SessionContext::current() => session;
    };
    perform ApplicationEvents::show(ApplicationEvent::Git(output));
}

flow process_command(session: string, request: ProcessRequest) -> unit {
    handle match request {
        ProcessRequest::Jobs => {
            for value in perform ProcessOperations::list(session) {
                perform ApplicationEvents::show(ApplicationEvent::ProcessJob(value));
            }
            for value in perform ProcessOperations::archived_jobs(session) {
                perform ApplicationEvents::show(ApplicationEvent::ArchivedProcessJob(value));
            }
        }
        ProcessRequest::Exec(argv) => perform ApplicationEvents::show(
            ApplicationEvent::CommandResult(commands_requests_execute(argv.program, argv.arguments))
        ),
        ProcessRequest::Spawn(argv) => perform ApplicationEvents::show(
            ApplicationEvent::ProcessJob(perform ProcessOperations::start(session, argv.program, argv.arguments))
        ),
        ProcessRequest::Poll(job, bytes) => perform ApplicationEvents::show(
            ApplicationEvent::JobRead(perform ProcessOperations::read(session, job, bytes))
        ),
        ProcessRequest::Send(job, input) => perform ApplicationEvents::show(
            ApplicationEvent::JobInput(perform ProcessOperations::write(session, job, input))
        ),
        ProcessRequest::CloseInput(job) => perform ApplicationEvents::show(
            ApplicationEvent::JobInput(perform ProcessOperations::close_input(session, job))
        ),
        ProcessRequest::Stop(job) => perform ApplicationEvents::show(
            ApplicationEvent::JobRead(perform ProcessOperations::stop(session, job))
        ),
        ProcessRequest::Output(job) => perform ApplicationEvents::show(
            ApplicationEvent::JobOutput(perform ProcessOperations::output(session, job))
        ),
        ProcessRequest::ArchivedOutput(job, part) => perform ApplicationEvents::show(
            ApplicationEvent::ArchivedOutput(perform ProcessOperations::archived_output(session, job, part))
        ),
    } with {
        SessionContext::current() => session;
    };
}

flow generation_supported<W ~ ConversationWriter>(writer: W, session: string, settings: Settings) -> bool {
    return supported(writer, session, -1, settings) with {
        ConversationOutput::write(line) => perform ApplicationEvents::show(ApplicationEvent::Message(line));
    };
}

flow ready_for_turn<A ~ AttemptRepository>(attempts: A, session: string) -> bool {
    return ready(attempts, session) with {
        ConversationOutput::write(line) => perform ApplicationEvents::show(ApplicationEvent::Message(line));
    };
}

flow navigation_command<C ~ ConversationService>(
    conversation: C,
    session: string,
    operation: string,
    argument: string,
    check: Option<Array<string>>
) -> unit {
    let settings = conversation.settings(session, check);
    let result = handle match operation {
        "tree" => find_files(argument, "", 3),
        "glob" => find_files(".", argument, 0),
        _ => search_project(".", argument, true)
    } with {
        SessionContext::current() => session;
        SettingsContext::current() => settings;
    };
    perform ApplicationEvents::show(ApplicationEvent::Discovery(result));
}

flow show<A ~ AttemptRepository>(attempts: A, value: SavedSession) -> unit {
    perform ApplicationEvents::show(ApplicationEvent::SessionHeader(value));
    match perform TransferOperations::status(value.id) {
        Some(job) => {
            if job.phase != CopyPhase::Ready {
                perform ApplicationEvents::show(ApplicationEvent::CopyState(job));
            }
        },
        None() => (),
    }
    if value.pending != "" {
        perform ApplicationEvents::show(ApplicationEvent::Pending(value.pending));
    }
    for attempt in attempts.list(value.id, true) {
        perform ApplicationEvents::show(ApplicationEvent::UnresolvedAttempt(attempt));
    }
}

flow show_history<R ~ ConversationReader>(archive: R, session: string, query: string, first: i64, count: i64) -> unit {
    let selected = archive.load(session);
    var index = first;
    var shown: i64 = 0;
    @limits([Iterations(2147483647)]) while index < selected.next_event && (count < 0 || shown < count) {
        let item = archive.message(session, index);
        if query == "" || contains(item.text, query) || contains(item.name, query) {
            perform ApplicationEvents::show(ApplicationEvent::History(item));
            shown = shown + 1;
        }
        index = index + 1;
    }
    if index < selected.next_event {
        perform ApplicationEvents::show(ApplicationEvent::MoreHistory(index));
    }
}

flow edit_command(session: string, operation: string, id: string) -> unit {
    handle if operation == "read" {
        perform ApplicationEvents::show(ApplicationEvent::File(perform WorkspaceObservations::read(session, id)));
    }
    else if operation == "list" {
        for item in perform ChangeOperations::list(session) {
            perform ApplicationEvents::show(ApplicationEvent::Edit(item));
        }
    }
    else {
        let result = match operation {
            "undo" => perform ChangeOperations::undo(session, id),
            "reconcile" => perform ChangeOperations::reconcile(session, id),
            _ => perform ChangeOperations::rollback(session, id)
        };
        perform ApplicationEvents::show(ApplicationEvent::EditResult(result));
    } with {
        SessionContext::current() => session;
    };
}

public type Application<
    History ~ ConversationReader + TranscriptReader + ConversationWriter + ConversationCatalog
        + ResultPublication,
    Attempts ~ AttemptRepository,
    Picker ~ ConversationPicker,
    Conversation ~ ConversationService
> = {
    @inject history: History,
    @inject attempts: Attempts,
    @inject picker: Picker,
    @inject conversation: Conversation,
};

impl Application<
    History ~ ConversationReader + TranscriptReader + ConversationWriter + ConversationCatalog
        + ResultPublication,
    Attempts ~ AttemptRepository,
    Picker ~ ConversationPicker,
    Conversation ~ ConversationService
> {
    public flow run(self, options: Options, mode: EntryMode, control: TurnControl) -> i32
    ![
        std.task.Async, std.effects.Clock, Error<std.runtime.time.TimeError>,
        ApplicationEvents,
        ApplicationRequests,
        Agentic,
        CommandOperations,
        WorkspaceObservations,
        ChangeOperations,
        ProcessOperations,
        TerminalOperations::start,
        TerminalOperations::read,
        TerminalOperations::write,
        TerminalOperations::resize,
        TerminalOperations::stop,
        TerminalOperations::list,
        TransferOperations,
        ProjectOperations,
        Memory,
        Console,
        Command::run<DefaultCommandSandbox>,
        Command::start<DefaultCommandSandbox>,
        Command::read<DefaultCommandSandbox>,
        Command::write<DefaultCommandSandbox>,
        Command::stop<DefaultCommandSandbox>,
        Fs::read<ProjectRoot>,
        Fs::list<ProjectRoot>,
        Fs::stat<ProjectRoot>,
        Fs::atomic_replace<ProjectRoot>,
        Fs::atomic_replace<LaunchRoot>,
        Error<StorageError>,
        Error<MemoryConflict>,
        Error<IOError>,
        Error<ReadLimitError>,
        Error<io_IOError>,
        Error<IndexError>,
        Error<BudgetExceeded>
    ] {
        let history = self.history;
        let attempts = self.attempts;
        let picker = self.picker;
        if mode == EntryMode::Workbench {
            match (options.selection, options.once) {
                (SessionSelection::Exact(id), Some(text)) => {
                    if history.load(id).workspace != options.workspace { return 4; }
                    return if self.conversation.ask(id, text, options.check) { 0 } else { 4 };
                },
                _ => (),
            }
        }
        if mode == EntryMode::Attach {
            match options.once {
                Some(_) => abort("one-shot requests use a separate native invocation"),
                None() => (),
            }
            match options.check {
                Some(_) => abort("a running endpoint keeps its check override; use --once or start a new endpoint"),
                None() => (),
            }
        }
        if options.projects {
            perform ProjectOperations::show();
            return 0;
        }
        match options.open_project {
            Some(pathname) => {
                perform ProjectOperations::open(
                    pathname,
                    options.workspace,
                    forwarded(options, options.selection)
                );
                return 0;
            }
            None() => (),
        }
        if options.sessions {
            let items = if options.all_sessions {
                history.all_sessions()
            } else {
                history.sessions(options.workspace)
            };
            for item in items {
                perform ApplicationEvents::show(ApplicationEvent::Project(item.workspace));
                show(attempts, item);
            }
            return 0;
        }
        let resume_from = if mode == EntryMode::Workbench { control.workbench_cursor() } else { None() };
        var selected = match resume_from {
            Some((session, _)) => history.load(session),
            None() => match options.import_path {
                Some(pathname) => perform TransferOperations::load(options.workspace, pathname),
                None() => match select(
                    history,
                    history,
                    picker,
                    options.workspace,
                    options.selection,
                    !offline(options),
                    options.all_sessions
                ) {
                    Some(value) => value,
                    None() => {
                        return 0;
                    }
                }
            },
        };
        if resume_from == None() {
            if selected.workspace != options.workspace && !options.status && !options.history {
                perform ProjectOperations::launch(
                    LaunchRequest {
                        workspace = selected.workspace,
                        arguments = forwarded(options, SessionSelection::Exact(selected.id))
                    }
                );
                return 0;
            }
            perform ProjectOperations::remember(selected.workspace);
            match options.title {
                Some(title) => {
                    history.rename(selected.id, title);
                    selected = history.load(selected.id);
                }
                None() => (),
            }
            if options.status {
                perform ApplicationEvents::show(ApplicationEvent::Status(selected));
                return 0;
            }
            if options.history {
                show_history(history, selected.id, "", 0, -1);
                return 0;
            }
            match options.export_path {
                Some(pathname) => {
                    perform TransferOperations::save(selected.id, pathname);
                    return 0;
                }
                None() => (),
            }
            show(attempts, selected);
            if mode == EntryMode::Attach {
                perform ApplicationEvents::show(ApplicationEvent::Message("[SESSION] The next terminal command uses this conversation. Any in-flight operation keeps its original session; no terminal input or approval answer is injected."));
                return 0;
            }
            for job in perform TransferOperations::copies(options.workspace) {
                if job.phase == CopyPhase::Staging || job.phase == CopyPhase::Copying {
                    perform ApplicationEvents::show(ApplicationEvent::UnfinishedCopy(job));
                }
            }
            match options.once {
                Some(request) => {
                    return if self.conversation.ask(selected.id, request, options.check) {
                        0
                    } else {
                        4
                    };
                }
                None() => (),
            }
            perform ApplicationEvents::show(ApplicationEvent::Welcome);
        }
        var displayed = selected.id;
        var cursor: i64 = 0;
        var publish_frame = resume_from == None();
        match resume_from {
            Some((_, through)) => { cursor = through; },
            None() => { displayed = ""; },
        }
        @limits([Iterations(2147483647)]) while true {
            if mode == EntryMode::Workbench && publish_frame {
                let current = history.load(selected.id);
                let reset = displayed != current.id;
                let first = if reset { 0 } else { cursor };
                let projects = perform ProjectOperations::recent();
                let frame = std.task.run((scheduler: std.task.scheduler.SchedulerHandle) => {
                    let transcript = std.task.start(() => history.transcript(current.id, first, current.next_event,
                        if reset { Some(2) } else { None() }));
                    let catalog = std.task.start(() => history.sessions(current.workspace));
                    let unresolved: Array<SessionChoice> = attempts.list(current.id, true).iter()
                        .filter(item => item.kind.requires_recovery() && !attempts.running(item.id))
                        .map(item => SessionChoice { id = item.id, title = item.kind.wire() + " · " + item.label + " · " + item.phase.wire() }).collect();
                    let page = std.task.await(transcript);
                    let sessions = std.task.await(catalog).iter().map(item => SessionChoice { id = item.id, title = item.title }).collect();
                    return WorkspaceSnapshot { context_bytes = current.ledger.context_bytes, session = current.id, title = current.title, projects, sessions,
                        unresolved, reset, earlier = page.earlier, messages = page.messages };
                });
                displayed = current.id;
                // A result reserves its index before publishing its payload. The
                // completion refresh must read that index again if it was still empty.
                cursor = if reset { current.next_event } else {
                    frame.messages.iter().last().map(item => std.text.parse_i64(item.message.id).unwrap() + 1).unwrap_or(cursor)
                };
                control.displayed(current.id, cursor);
                perform ApplicationEvents::show(ApplicationEvent::Workbench(frame));
            }
            publish_frame = true;
            let request = match perform ApplicationRequests::next() {
                Some(value) => value,
                None() => {
                    return 0;
                }
            };
            // CLI attachments may change the selection between commands. Each
            // workbench worker owns its session even when another gains focus.
            if mode != EntryMode::Workbench {
                match history.selected(options.workspace) {
                    Some(id) => {
                        if id != selected.id {
                            selected = history.load(id);
                            show(attempts, selected);
                        }
                    },
                    None() => (),
                }
            }
            // Slash commands can reach a process without starting a model turn.
            let needs_policy = match request {
                commands_Command::Read(_) => true,
                commands_Command::Git(_) => true,
                commands_Command::Process(_) => true,
                commands_Command::Terminal(_) => true,
                commands_Command::Undo(_) => true,
                commands_Command::Rollback(_) => true,
                commands_Command::Recover(_) => true,
                commands_Command::Permissions(_) => true,
                _ => false,
            };
            if needs_policy { self.conversation.settings(selected.id, options.check); }
            match request {
                commands_Command::Empty => (),
                commands_Command::Quit => {
                    return 0;
                }
                commands_Command::Help => perform ApplicationEvents::show(ApplicationEvent::Help),
                commands_Command::Projects => perform ProjectOperations::show(),
                commands_Command::Open(value) => {
                    if perform ProjectOperations::open(value, options.workspace, []) {
                        return 0;
                    }
                }
                commands_Command::Git(value) => show_git(selected.id, value),
                commands_Command::Process(value) => process_command(selected.id, value),
                commands_Command::Terminal(value) => terminal_command(selected.id, value),
                commands_Command::Tree(value) => navigation_command(
                    self.conversation,
                    selected.id,
                    "tree",
                    value,
                    options.check
                ),
                commands_Command::Glob(value) => navigation_command(
                    self.conversation,
                    selected.id,
                    "glob",
                    value,
                    options.check
                ),
                commands_Command::Search(value) => navigation_command(
                    self.conversation,
                    selected.id,
                    "search",
                    value,
                    options.check
                ),
                commands_Command::History(query, first, count) => show_history(
                    history,
                    selected.id,
                    query,
                    first,
                    count
                ),
                commands_Command::Fork(index) => {
                    let through = match index {
                        Some(value) => value,
                        None() => history.load(selected.id).next_event - 1
                    };
                    selected = perform TransferOperations::fork(selected.id, through);
                    show(attempts, selected);
                }
                commands_Command::Read(value) => {
                    if perform CommandOperations::review("read_file", "Read " + value) {
                        edit_command(selected.id, "read", value);
                    } else {
                        perform ApplicationEvents::show(ApplicationEvent::Message("Read not authorized. See /permissions."));
                    }
                },
                commands_Command::Edits => edit_command(selected.id, "list", ""),
                commands_Command::Undo(value) => edit_command(selected.id, "undo", value),
                commands_Command::Rollback(value) => edit_command(selected.id, "rollback", value),
                commands_Command::Recover(value) => edit_command(selected.id, "reconcile", value),
                commands_Command::Sessions(all) => {
                    let items = if all {
                        history.all_sessions()
                    } else {
                        history.sessions(options.workspace)
                    };
                    for item in items {
                        perform ApplicationEvents::show(ApplicationEvent::Project(item.workspace));
                        show(attempts, item);
                    }
                }
                commands_Command::New(title) => {
                    selected = history.create(options.workspace, title);
                    show(attempts, selected);
                }
                commands_Command::Resume(id) => {
                    let selection = match id {
                        Some(value) => SessionSelection::Exact(value),
                        None() => SessionSelection::Choose
                    };
                    match select(history, history, picker, options.workspace, selection, true, true) {
                        Some(value) => {
                            if value.workspace != options.workspace {
                                perform ProjectOperations::launch(
                                    LaunchRequest {
                                        workspace = value.workspace,
                                        arguments = ["--id", value.id]
                                    }
                                );
                                return 0;
                            } else {
                                selected = value;
                                show(attempts, selected);
                            }
                        }
                        None() => (),
                    }
                }
                commands_Command::Rename(title) => {
                    history.rename(selected.id, title);
                    selected = history.load(selected.id);
                    show(attempts, selected);
                }
                commands_Command::Export(pathname) => perform TransferOperations::save(selected.id, pathname),
                commands_Command::Import(pathname) => {
                    selected = perform TransferOperations::load(options.workspace, pathname);
                    show(attempts, selected);
                }
                commands_Command::Copies => {
                    for job in perform TransferOperations::copies(options.workspace) {
                        perform ApplicationEvents::show(ApplicationEvent::Copy(job));
                    }
                }
                commands_Command::ResumeCopy(id) => {
                    let job = perform TransferOperations::job(id);
                    selected = if job.kind == CopyKind::Fork {
                        perform TransferOperations::resume_fork(options.workspace, job.id)
                    } else {
                        perform TransferOperations::resume_import(options.workspace, job.id)
                    };
                    show(attempts, selected);
                }
                commands_Command::DiscardCopy(id) => {
                    perform TransferOperations::discard(options.workspace, id);
                    perform ApplicationEvents::show(ApplicationEvent::Message("[COPY   ] Unfinished copy discarded; original and retained copied records are preserved."));
                }
                commands_Command::Runs => {
                    for attempt in attempts.list(selected.id, false) {
                        perform ApplicationEvents::show(ApplicationEvent::Run(attempt, report_phase(history, attempt)));
                    }
                }
                commands_Command::ResolveRun(id, note) => {
                    let result = resolve(attempts, history, history, history, selected.id, id, note);
                    perform ApplicationEvents::show(ApplicationEvent::Resolved(result, report_phase(history, result)));
                }
                commands_Command::Compact => {
                    if ready_for_turn(attempts, selected.id) {
                        let settings = self.conversation.settings(selected.id, options.check);
                        if generation_supported(history, selected.id, settings) && self.conversation.compact(selected.id, settings) {
                            perform ApplicationEvents::show(ApplicationEvent::Message("[CONTEXT] Summary saved; full original events retained."));
                        }
                    }
                },
                commands_Command::Permissions(value) => {
                    let message = perform CommandOperations::permissions(value);
                    perform ApplicationEvents::show(ApplicationEvent::Message(message));
                },
                commands_Command::Config => {
                    let value = status(self.conversation.settings(selected.id, options.check));
                    perform ApplicationEvents::show(ApplicationEvent::Config(value));
                    perform ApplicationEvents::show(ApplicationEvent::Message("[CONFIG ] Context policy uses text estimates. Runtime token ceilings are static; command_timeout needs retained native jobs and is not active."));
                }
                commands_Command::Check => {
                    let settings = self.conversation.settings(selected.id, options.check);
                    let session = selected.id;
                    let value = handle checks_run() with {
                        SessionContext::current() => session;
                        SettingsContext::current() => settings;
                    };
                    perform ApplicationEvents::show(ApplicationEvent::Check(value));
                }
                commands_Command::Status => perform ApplicationEvents::show(ApplicationEvent::Status(history.load(selected.id))),
                commands_Command::Ask(value) => {
                    if mode == EntryMode::Workbench {
                        let session = selected.id;
                        let conversation = self.conversation;
                        let check = options.check;
                        let stop = control.peers().listen(control.number());
                        let finished = handle std.task.race([
                            () => { conversation.ask(session, value, check); return true; },
                            () => {
                                while !control.requested() { stop.wait(); }
                                return false;
                            }
                        ]) with {
                            Error<std.task.TaskError>::raise(_) => {
                                perform ApplicationEvents::show(ApplicationEvent::Message("[ERROR  ] Could not schedule this turn."));
                                finish false;
                            };
                        };
                        control.peers().unlisten(control.number());
                        if !finished { perform ApplicationEvents::show(ApplicationEvent::TurnInterrupted(session)); }
                    } else {
                        self.conversation.ask(selected.id, value, options.check);
                    }
                }
            }
        }
        return 0;
    }
}

flow terminal_command(session: string, request: TerminalRequest) -> unit {
    match request {
        TerminalRequest::Start(argv, size) => perform ApplicationEvents::show(
            ApplicationEvent::ManagedTerminal(
                perform TerminalOperations::start(session, argv.program, argv.arguments, size)
            )
        ),
        TerminalRequest::Read(id, offset, maximum, wait_ms) => perform ApplicationEvents::show(
            ApplicationEvent::TerminalOutputPage(
                perform TerminalOperations::read(session, id, offset, maximum, wait_ms)
            )
        ),
        TerminalRequest::Write(id, text) => perform ApplicationEvents::show(
            ApplicationEvent::ManagedTerminal(perform TerminalOperations::write(session, id, text))
        ),
        TerminalRequest::Resize(id, size) => perform ApplicationEvents::show(
            ApplicationEvent::ManagedTerminal(perform TerminalOperations::resize(session, id, size))
        ),
        TerminalRequest::Stop(id) => perform ApplicationEvents::show(
            ApplicationEvent::ManagedTerminal(perform TerminalOperations::stop(session, id))
        ),
        TerminalRequest::List => {
            for value in perform TerminalOperations::list(session) {
                perform ApplicationEvents::show(ApplicationEvent::ManagedTerminal(value));
            }
        }
    }
}
