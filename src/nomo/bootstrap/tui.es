module nomo.bootstrap.tui;

import nomo.adapters.filesystem.workspace.NativeProjectLaunch;
import nomo.adapters.storage.tui.NativeWorkbench;
import nomo.adapters.storage.journals.NativeAttempts;
import nomo.application.execution.attempts.{returned, complete_attempt};
import nomo.adapters.storage.conversations.NativeHistory;
import nomo.adapters.tui.bindings.run as bind_ui;
import nomo.adapters.tui.controller.{ApplicationTask, WorkerTask, WorkbenchStore, Outcome, split_launch, run as run_ui};
import nomo.application.workspace.ports.ProjectLaunchControl;
import nomo.application.conversation.ports.{TurnControl, ConversationCatalog, ConversationReader, ConversationWriter};
import nomo.application.resources.{ProjectRoot, LaunchRoot};
import std.effects.{Command, Fs, Clock, Terminal};
import std.task.Async;
import nomo.bootstrap.main.application_run;
import nomo.domain.conversation.EntryMode;
import nomo.domain.workspace.LaunchRequest;
import nomo.domain.commands.ApprovalDeclined;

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
    Terminal.open, Terminal.close, Terminal.size, Terminal.read_event, Terminal.write, Terminal.flush,
    Error<std.terminal.TerminalError>
] {
    let (arguments, args) = split_launch(argv);
    let index = arguments.iter().position(item => item == "--workspace").unwrap();
    let workspace = arguments.get(index + 1).unwrap();
    let history = NativeHistory {};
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
                let attempts = NativeAttempts { host = args.get(at + 2).unwrap() };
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
        },
        None() => (),
    }
    let host = args.iter().position(item => item == "--gui-host").map(at => args.get(at + 1).unwrap()).unwrap_or("");
    let store = NativeWorkbench {};
    let check = arguments.iter().position(item => item == "--check");
    let retained = check.map(index => arguments.iter().skip(index).collect()).unwrap_or([]);
    var startup = arguments;
    var keep_model = false;
    while true {
        let current = startup;
        let control = TurnControl { stopped = false, permission_denied = false, activity = nomo.application.conversation.ports.ToolProgress.Waiting };
        let application: ApplicationTask = () => application_run(current, EntryMode.Workbench, host, control);
        let worker: WorkerTask = () => bind_ui(application, history, (session: string) => {
            record_interruption(NativeAttempts { host }, history, session, "You stopped this turn. Completed tool actions are recorded in Activity.");
        });
        let outcome = run_ui(workspace, args, worker, store, history, nomo.adapters.filesystem.workspace.ProjectFiles {}, control, keep_model);
        match outcome {
            Outcome.Exited(code) => { return code; },
            Outcome.Restart(model, session, remember) => {
                let published = handle {
                    (NativeProjectLaunch {}).publish(LaunchRequest {
                        workspace, arguments = ["--session-host-model", model, "--id", session].extend(retained),
                    });
                    true
                } with {
                    Error<std.io.IOError>.raise(std.io.IOError.PermissionDenied) => finish false;
                };
                if published {
                    if remember {
                        let at = args.iter().position(item => item == "--gui-service");
                        let service = at.map(index => args.get(index + 1).unwrap()).unwrap_or("https://api.minimax.cn/v1");
                        store.set_model(session, service, model);
                    }
                    return 0;
                }
                history.append(session, "error", "operation", ApprovalDeclined, -1);
                keep_model = true;
                startup = ["--workspace", workspace, "--id", session].extend(retained);
            },
        }
    }
    return 0;
}
