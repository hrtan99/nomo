module nomo.adapters.tui.runtime.ports;

import std.memory.{MemoryConflict, StorageError};
import nomo.application.conversation.ports.ApplicationEvents;
import nomo.application.conversation.ports.ApplicationRequests;
import std.task.Async;
import std.effects.Clock;
import std.effects.Command;
import nomo.adapters.tui.core.ports.Dashboard;
import nomo.adapters.tui.core.ports.Desk;
import nomo.adapters.tui.render.canvas.Frame;
import std.effects.Fs;
import nomo.application.resources.LaunchRoot;
import nomo.adapters.tui.render.layout.LayoutJob;
import nomo.adapters.tui.runtime.mailbox.Mailbox;
import nomo.application.scope.NativeInteraction;
import nomo.adapters.tui.render.theme.Palette;
import nomo.adapters.tui.core.ports.Pane;
import nomo.application.resources.ProjectRoot;
import nomo.adapters.tui.render.graph.Scene;
import nomo.adapters.tui.core.ports.SessionStart;
import nomo.adapters.tui.render.canvas.Size;

public alias ApplicationTask = () -> i32 ![
    NativeInteraction, ApplicationRequests, ApplicationEvents,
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
    Error<BudgetExceeded>
];

public alias WorkerTask<ResultType> = (SessionStart, Mailbox) -> ResultType ![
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
    Error<BudgetExceeded>
];

public spec SessionWorker {
    flow run(self, start: SessionStart, channel: Mailbox) -> i32 ![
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
    Error<BudgetExceeded>
];
}

public alias ReadEarlier = (string, i64, Pane, Mailbox) -> unit ![Memory, Console, Clock, Error<std.io.IOError>, Error<StorageError>, Error<BudgetExceeded>];

public effect SessionEndpoints {
    action register(channel: Mailbox) -> usize;
    action lookup(id: usize) -> Mailbox;
}
public flow endpoint(state: nomo.adapters.tui.core.ports.Session) -> Mailbox {
    return perform SessionEndpoints::lookup(state.endpoint);
}
public flow register_endpoint(channel: Mailbox) -> usize = perform SessionEndpoints::register(channel);

public spec TerminalDriver {
    flow open(self, held: bool) -> std.terminal.TerminalSession ![std.effects.Terminal::open, std.effects.Terminal::close, std.effects.Terminal::read_event, std.effects.Terminal::write, std.effects.Terminal::flush, Error<std.terminal.TerminalError>];
    flow close(self, terminal: std.terminal.TerminalSession) -> unit ![std.effects.Terminal::open, std.effects.Terminal::close, std.effects.Terminal::read_event, std.effects.Terminal::write, std.effects.Terminal::flush, Error<std.terminal.TerminalError>];
    flow release(self, terminal: std.terminal.TerminalSession) -> bool ![std.effects.Terminal::open, std.effects.Terminal::close, std.effects.Terminal::read_event, std.effects.Terminal::write, std.effects.Terminal::flush, Error<std.terminal.TerminalError>];
    flow mouse(self, terminal: std.terminal.TerminalSession, enabled: bool) -> unit ![std.effects.Terminal::open, std.effects.Terminal::close, std.effects.Terminal::read_event, std.effects.Terminal::write, std.effects.Terminal::flush, Error<std.terminal.TerminalError>];
}
public spec ClipboardSink {
    flow request(self, text: string) -> unit;
    flow busy(self) -> bool;
    flow advance(self, terminal: std.terminal.TerminalSession) -> Option<string> ![std.effects.Clipboard::write_text, std.effects.Terminal::write, std.effects.Terminal::flush, Error<std.terminal.TerminalError>];
}
public spec DiagnosticSink { flow timing(self, stage: string, session: string, details: string = "") -> unit ![Clock, Console, Error<std.io.IOError>]; }

public spec AppearanceSource {
    flow open(self, terminal: std.terminal.TerminalSession) -> unit ![std.effects.Terminal::open, std.effects.Terminal::close, std.effects.Terminal::read_event, std.effects.Terminal::write, std.effects.Terminal::flush, Error<std.terminal.TerminalError>];
    flow palette(self) -> nomo.adapters.tui.render.theme.Palette;
    flow observe(self, data: bytes) -> bool;
    flow refresh(self, terminal: std.terminal.TerminalSession) -> unit ![std.effects.Terminal::write, std.effects.Terminal::flush, Error<std.terminal.TerminalError>];
    flow timeout(self, terminal: std.terminal.TerminalSession) -> unit ![std.effects.Terminal::write, std.effects.Terminal::flush, Error<std.terminal.TerminalError>];
}

public type SessionLaunch = { workspace: string, arguments: Array<string>, check: Option<Array<string>>, trace_ui: bool };

public spec ApplicationRunner {
    flow run(self, args: Array<string>, control: nomo.application.conversation.ports.TurnControl, turn: bool) -> i32 ![
    NativeInteraction, ApplicationRequests, ApplicationEvents,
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
    ];
}

public alias InterruptTurn = (string) -> unit ![Memory, Error<StorageError>, Error<MemoryConflict>, Error<BudgetExceeded>];
public type ApplicationHandlers = {
    output: ![ApplicationEvents => Console, Memory, Error<StorageError>, Error<MemoryConflict>, Error<BudgetExceeded>, Error<std.io.IOError>],
    input: ![ApplicationRequests => []],
    console: ![Console => []],
    interaction: ![NativeInteraction => []]
};
public spec SessionApplication {
    flow handlers(self, channel: Mailbox, interrupted: InterruptTurn, turn: bool) -> ApplicationHandlers ![];
}

public flow wheel(kind: std.terminal.MouseKind) -> Option<i32> {
    return match kind {
        std.terminal.MouseKind::Scroll { columns, rows } => Some(rows),
        _ => None(),
    };
}

public type GraphKey = { model: string, earlier: bool, dashboard: Dashboard, session: string, sessions: Array<nomo.adapters.tui.core.ports.Choice>, size: Size, ink: string };

public type GraphRender = { key: GraphKey, desk: Desk, colors: Palette, background: Frame };

public type SavedScene = { key: GraphKey, scene: Scene };

public spec PresentationJobs {
    flow layout(self, job: nomo.adapters.tui.render.layout.LayoutJob, session: string) -> unit;
    flow graph(self, job: GraphRender) -> unit;
    flow claim(self, key: GraphKey) -> bool;
    flow lookup(self, key: GraphKey) -> Option<nomo.adapters.tui.render.graph.Scene>;
}

public type TerminalDevices<D ~ TerminalDriver, C ~ ClipboardSink, A ~ AppearanceSource, N ~ DiagnosticSink> = {
    display: D, clipboard: C, appearance: A, diagnostics: N
};

public enum PresentationJob {
    Layout(LayoutJob, string),
    Graph(GraphRender)
}

public type PresentationOptions = {
    selected: Option<string>,
    pane: Pane,
    frame_limit: Option<usize>
};
