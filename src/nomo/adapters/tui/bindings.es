module nomo.adapters.tui.bindings;

import nomo.adapters.cli.console.show;
import nomo.adapters.tui.controller.{ApplicationTask, Event, WorkerInbox, handoff, next_answer, next_request};
import nomo.application.conversation.ports.{ApplicationEvent, ApplicationEvents, ApplicationRequests};
import nomo.application.scope.NativeInteraction;
import nomo.application.resources.{LaunchRoot, ProjectRoot};
import std.effects.{Command, Fs, Clock};
import std.task.Async;


public flow run(body: ApplicationTask) -> i32 ![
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
    let output: ![ApplicationEvents => Console, WorkerInbox, Error<std.io.IOError>] = handler {
        ApplicationEvents.show(event) => match event {
            ApplicationEvent.Workbench(frame) => perform WorkerInbox.publish(Event.Workspace(frame)),
            _ => show(event),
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
