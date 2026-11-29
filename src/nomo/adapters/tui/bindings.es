module nomo.adapters.tui.bindings;

import nomo.adapters.cli.console.show;
import nomo.adapters.tui.controller.{ApplicationTask, Event, Inbox, handoff, next_answer, next_request};
import nomo.application.conversation.ports.{ApplicationEvent, ApplicationEvents, ApplicationRequests};
import nomo.application.scope.NativeInteraction;
import nomo.application.resources.{LaunchRoot, ProjectRoot};
import std.effects.{Command, Fs, Clock};
import std.task.Async;


public flow run(body: ApplicationTask) -> i32 ![
    Inbox,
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
    let output: ![ApplicationEvents => Console, Inbox, Error<std.io.IOError>] = handler {
        ApplicationEvents.show(event) => match event {
            ApplicationEvent.Workbench(frame) => perform Inbox.publish(Event.Workspace(frame)),
            _ => show(event),
        };
    };
    let input: ![ApplicationRequests => Inbox, Clock, Error<std.runtime.time.TimeError>] = handler {
        ApplicationRequests.next() => next_request();
    };
    let console: ![Console => Inbox, Clock, Error<std.runtime.time.TimeError>] = handler {
        Console.stdout_write(text) => perform Inbox.publish(Event.Output(text));
        Console.stderr_write(text) => perform Inbox.publish(Event.Output(text));
        Console.stdin_read_line() => next_answer();
    };
    let interaction: ![NativeInteraction => Inbox, Clock, Error<std.runtime.time.TimeError>] = handler {
        NativeInteraction.begin() => handoff(true);
        NativeInteraction.end() => handoff(false);
    };
    return (((body() with output) with input) with console) with interaction;
}
