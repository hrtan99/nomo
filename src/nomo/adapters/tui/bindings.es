module nomo.adapters.tui.bindings;

import nomo.adapters.cli.console.show;
import nomo.adapters.tui.controller.ApplicationTask;
import nomo.adapters.tui.mailbox.{Mailbox, Event, next_request, next_answer, lend_terminal, publish};
import nomo.application.conversation.ports.{ApplicationEvent, ApplicationEvents, ApplicationRequests, ConversationWriter};
import nomo.application.scope.NativeInteraction;
import nomo.application.resources.{LaunchRoot, ProjectRoot};
import std.effects.{Command, Fs, Clock};
import std.task.Async;
import nomo.domain.changes.ChangeStatus;
import nomo.domain.commands.CommandOutput;

flow exit_error(operation: string, output: CommandOutput) -> Option<string> {
    if output.exit_code == 0 || (output.exit_code == 126 && output.stderr == nomo.domain.commands.PermissionNotGranted) { return None(); }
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

public flow run<W ~ ConversationWriter>(body: ApplicationTask, channel: Mailbox, history: W, interrupted: (string) -> unit ![Memory, Error<StorageError>, Error<MemoryConflict>, Error<BudgetExceeded>], turn_worker: bool = false) -> i32 ![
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
    var session = match channel.turn_control().workbench_cursor() { Some((id, _)) => id, None() => "" };
    let output: ![ApplicationEvents => Console, Memory, Error<StorageError>, Error<MemoryConflict>, Error<BudgetExceeded>, Error<std.io.IOError>] = handler {
        ApplicationEvents.show(event) => match event {
            ApplicationEvent.ManagedTerminal(view) => { if !channel.collect_view(view) { show(event); } },
            ApplicationEvent.TerminalOutputPage(page) => { if !channel.collect_page(page) { show(event); } },
            ApplicationEvent.TurnInterrupted(id) => interrupted(id),
            ApplicationEvent.Workbench(frame) => {
                session = frame.session;
                let substantial = frame.messages.iter().any(item => item.message.role == "assistant" && item.message.text.length >= 1024);
                let prepared = if frame.reset && !frame.messages.is_empty() && !substantial {
                    channel.history_view().map(view => view.prepare(frame))
                } else { None() };
                publish(channel, Event.Workspace(frame, prepared));
                channel.history_published()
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
    let input: ![ApplicationRequests => []] = handler {
        ApplicationRequests.next() => next_request(channel);
    };
    let console: ![Console => []] = handler {
        Console.stdout_write(text) => publish(channel, Event.Output(text));
        Console.stderr_write(text) => {
            let line = std.text.trim_end(text);
            if std.text.starts_with(line, "NOMO_MODEL_STEP ") && nomo.adapters.tui.workspace.single_line(line) {
                publish(channel, Event.ModelTiming(line))
            } else { publish(channel, Event.Output(text)) }
        };
        Console.stdin_read_line() => next_answer(channel);
    };
    let interaction: ![NativeInteraction => []] = handler {
        NativeInteraction.file(preview) => lend_terminal(channel, true, Some(preview));
        NativeInteraction.begin() => {
            // The separate conversation worker publishes committed tool events
            // before this model worker hands stdin to native approval.
            if turn_worker {
                channel.request_history();
                nomo.application.conversation.ports.mark_history_changed(channel.turn_control().peers());
            }
            lend_terminal(channel, true)
        };
        NativeInteraction.end() => lend_terminal(channel, false);
    };
    return (((body() with output) with input) with console) with interaction;
}
