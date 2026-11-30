module nomo.adapters.tui.bindings;

import nomo.adapters.cli.console.show;
import nomo.adapters.tui.controller.{ApplicationTask, Event, WorkerInbox, handoff, next_answer, next_request};
import nomo.application.conversation.ports.{ApplicationEvent, ApplicationEvents, ApplicationRequests, ConversationWriter};
import nomo.application.scope.NativeInteraction;
import nomo.application.resources.{LaunchRoot, ProjectRoot};
import std.effects.{Command, Fs, Clock};
import std.task.Async;
import nomo.domain.changes.ChangeStatus;
import nomo.domain.commands.CommandOutput;

flow exit_error(operation: string, output: CommandOutput) -> Option<string> {
    if output.exit_code == 0 || (output.exit_code == 126 && output.stderr == nomo.domain.commands.ApprovalDeclined) { return None(); }
    let reason = std.text.split_iter(std.text.trim(output.stderr), "\n").nth(0).unwrap_or("");
    return Some(operation + " exited with code " + std.text.from_i32(output.exit_code) + "."
        + (if reason == "" { "" } else { " " + nomo.adapters.tui.view.clipped(reason, 180) }) + " See Activity for the output.");
}

flow request_error(event: ApplicationEvent) -> Option<string> {
    return match event {
        ApplicationEvent.Git(output) => exit_error("Git", output),
        ApplicationEvent.CommandResult(output) => exit_error("Command", output),
        ApplicationEvent.Discovery(output) => if output.exit_code > 1 { exit_error("Project search", output) } else { None() },
        ApplicationEvent.Check(check) => match check.output.iter().find(item => item.exit_code != 0) {
            Some(output) => exit_error("Check", output),
            None() => None(),
        },
        ApplicationEvent.EditResult(change) => match change.status {
            ChangeStatus.Applied => None(),
            ChangeStatus.Undone => None(),
            ChangeStatus.RolledBack => None(),
            ChangeStatus.RecordedResultRetained => None(),
            _ => Some(change.message),
        },
        _ => None(),
    };
}

public flow run<W ~ ConversationWriter>(body: ApplicationTask, history: W, interrupted: (string) -> unit ![Memory, Error<StorageError>, Error<MemoryConflict>, Error<BudgetExceeded>]) -> i32 ![
    WorkerInbox,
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
    Error<BudgetExceeded>
] {
    var session = "";
    let output: ![ApplicationEvents => Console, WorkerInbox, Memory, Error<StorageError>, Error<MemoryConflict>, Error<BudgetExceeded>, Error<std.io.IOError>] = handler {
        ApplicationEvents.show(event) => match event {
            ApplicationEvent.TurnInterrupted(id) => interrupted(id),
            ApplicationEvent.Workbench(frame) => {
                session = frame.session;
                perform WorkerInbox.publish(Event.Workspace(frame))
            },
            _ => {
                match event {
                    ApplicationEvent.Git(result) => {
                        if result.stdout != "" { std.io.println(result.stdout); }
                        if result.stderr != "" { std.io.println(result.stderr); }
                        if result.exit_code == 0 && result.stdout == "" && result.stderr == "" {
                            std.io.println("Git completed with no output.");
                        }
                    },
                    _ => show(event),
                }
                match request_error(event) {
                    Some(message) => {
                        if session != "" { history.append(session, "error", "operation", message, -1); }
                    },
                    None() => (),
                }
            },
        };
    };
    let input: ![ApplicationRequests => WorkerInbox, Clock, Error<std.runtime.time.TimeError>] = handler {
        ApplicationRequests.next() => next_request();
    };
    let console: ![Console => WorkerInbox, Clock, Error<std.runtime.time.TimeError>] = handler {
        Console.stdout_write(text) => perform WorkerInbox.publish(Event.Output(text));
        Console.stderr_write(text) => perform WorkerInbox.publish(Event.Output(text));
        Console.stdin_read_line() => next_answer();
    };
    let interaction: ![NativeInteraction => WorkerInbox, Clock, Error<std.runtime.time.TimeError>] = handler {
        NativeInteraction.begin() => handoff(true);
        NativeInteraction.end() => handoff(false);
    };
    return (((body() with output) with input) with console) with interaction;
}
