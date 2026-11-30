module nomo.bootstrap.tui;

import nomo.adapters.filesystem.workspace.NativeProjectLaunch;
import nomo.adapters.storage.tui.NativeWorkbench;
import nomo.adapters.storage.conversations.NativeHistory;
import nomo.adapters.tui.bindings.run as bind_ui;
import nomo.adapters.tui.controller.{ApplicationTask, WorkerTask, WorkbenchStore, Outcome, application_args, run as run_ui};
import nomo.application.workspace.ports.ProjectLaunchControl;
import nomo.application.resources.{ProjectRoot, LaunchRoot};
import std.effects.{Command, Fs, Clock, Terminal};
import std.task.Async;
import nomo.bootstrap.main.application_run;
import nomo.domain.conversation.EntryMode;
import nomo.domain.workspace.LaunchRequest;

public flow run(args: Array<string>) -> i32 ![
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
    let arguments = application_args(args);
    let application: ApplicationTask = () => application_run(arguments, EntryMode.Workbench);
    let worker: WorkerTask = () => bind_ui(application);
    let store = NativeWorkbench {};
    let outcome = run_ui(args, worker, store, NativeHistory {});
    return match outcome {
        Outcome.Exited(code) => code,
        Outcome.Restart(model, session, remember) => {
            let at = arguments.iter().position(item => item == "--workspace").unwrap();
            let workspace = arguments.get(at + 1).unwrap();
            let check = arguments.iter().position(item => item == "--check");
            let retained = match check {
                Some(index) => arguments.iter().skip(index).collect(),
                None() => [],
            };
            (NativeProjectLaunch {}).publish(LaunchRequest {
                workspace,
                arguments = ["--session-host-model", model, "--id", session].extend(retained),
            });
            if remember {
                let at = args.iter().position(item => item == "--gui-service");
                let service = at.map(index => args.get(index + 1).unwrap()).unwrap_or("https://api.minimax.cn/v1");
                store.set_model(session, service, model);
            }
            0
        },
    };
}
