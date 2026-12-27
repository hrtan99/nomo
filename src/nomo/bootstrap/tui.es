module nomo.bootstrap.tui;

import std.memory.{MemoryConflict, StorageError};
import nomo.adapters.tui.entry.{launch, ApplicationRunner};

import nomo.adapters.storage.journals.NativeAttempts;
import nomo.adapters.storage.conversations.{NativeHistory, conversation_cache};
import nomo.application.conversation.ports.TurnControl;
import nomo.application.resources.{ProjectRoot, LaunchRoot};
import std.effects.{Command, Fs, Clock, Terminal};
import std.task.Async;
import nomo.bootstrap.main.application_run;
import nomo.adapters.process.jobs.{HostJobs, host_jobs};
import nomo.domain.conversation.EntryMode;

type ApplicationEntry = {
    active: HostJobs,
    host: string,
    tool_rounds: Option<usize>,
    reply: Option<nomo.adapters.storage.conversations.ConversationCache>,
    projection: Option<nomo.adapters.codec.RollingContext>
};

impl ApplicationEntry ~ ApplicationRunner {
    flow run(self, args: Array<string>, control: TurnControl, turn: bool) -> i32 ![
    nomo.application.scope.NativeInteraction, nomo.application.conversation.ports.ApplicationRequests, nomo.application.conversation.ports.ApplicationEvents,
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
    nomo.application.execution.ports.TerminalOperations
    ] {
        if turn {
            return nomo.bootstrap.main.configured_run(args, EntryMode::Workbench,
                self.host, control, self.active, self.tool_rounds, self.reply, self.projection);
        }
        return application_run(args, EntryMode::Workbench, self.host, control, self.active,
            self.tool_rounds, self.reply, self.projection);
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
    let (options, tool_rounds) = nomo.bootstrap.main.tool_round_options(argv);
    let host_at = options.iter().position(value => value == "--gui-host");
    let host = host_at.map(at => options.get(at + 1).unwrap()).unwrap_or("");
    let reply = Some(conversation_cache());
    let projection = Some(nomo.adapters.codec.rolling_context());
    let history = NativeHistory { control = None(), reply };
    let application = ApplicationEntry { active = host_jobs(), host, tool_rounds, reply, projection };
    let (arguments, _) = nomo.adapters.tui.entry.split_launch(options);
    return launch(options, history, NativeAttempts { host, control = None() },
        nomo.adapters.filesystem.workspace.ProjectFiles {}, nomo.adapters.model.summary.NativeTitleModel {},
        nomo.adapters.cli.input.options_parse(arguments).check, application,
        (session: string, command: bool) => (NativeAttempts { host, control = None() }).interrupted(session, command));
}
