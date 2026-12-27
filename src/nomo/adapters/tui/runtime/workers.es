module nomo.adapters.tui.runtime.workers;

import std.memory.{MemoryConflict, StorageError};
import nomo.adapters.tui.runtime.ports.ApplicationHandlers;
import nomo.adapters.tui.runtime.ports.ApplicationRunner;
import nomo.adapters.tui.runtime.ports.ApplicationTask;
import nomo.application.execution.ports.AttemptRepository;
import std.effects.Clock;
import std.effects.Command;
import nomo.application.conversation.ports.ConversationCatalog;
import nomo.application.conversation.ports.ConversationReader;
import nomo.application.conversation.ports.ConversationWriter;
import nomo.adapters.tui.runtime.ports.DiagnosticSink;
import nomo.adapters.tui.core.ports.Event;
import std.effects.Fs;
import nomo.adapters.tui.runtime.ports.GraphKey;
import nomo.adapters.tui.runtime.ports.GraphRender;
import nomo.adapters.tui.core.ports.InputMode;
import nomo.application.resources.LaunchRoot;
import nomo.adapters.tui.render.layout.LayoutJob;
import nomo.adapters.tui.runtime.mailbox.Mailbox;
import nomo.adapters.tui.core.ports.MessageOutbox;
import nomo.adapters.tui.runtime.ports.PresentationJob;
import nomo.adapters.tui.runtime.ports.PresentationJobs;
import nomo.application.resources.ProjectRoot;
import nomo.domain.commands.Command as Request;
import nomo.adapters.tui.runtime.ports.SavedScene;
import nomo.adapters.tui.render.graph.Scene;
import nomo.adapters.tui.core.ports.Session;
import nomo.adapters.tui.runtime.ports.SessionApplication;
import nomo.adapters.tui.core.session.SessionDeck;
import nomo.adapters.tui.runtime.ports.SessionLaunch;
import nomo.adapters.tui.core.ports.SessionStart;
import nomo.adapters.tui.runtime.ports.SessionWorker;
import nomo.application.signal.Signal;
import std.terminal.TerminalEvent;
import std.terminal.TerminalSession;
import nomo.application.conversation.ports.TranscriptReader;
import nomo.adapters.tui.core.ports.WorkbenchOperations;
import nomo.adapters.tui.runtime.ports.WorkerTask;
import nomo.application.conversation.ports.acquire_turn;
import nomo.application.execution.attempts.complete_attempt;
import nomo.adapters.tui.core.workbench.dequeue;
import nomo.adapters.tui.runtime.ports.endpoint;
import nomo.adapters.tui.core.session.events;
import nomo.adapters.tui.runtime.mailbox.publish;
import nomo.application.execution.attempts.returned;
import nomo.adapters.tui.runtime.mailbox.signal_work;
import nomo.adapters.tui.core.workbench.submit;
import nomo.adapters.tui.runtime.mailbox.submit_request;
import nomo.adapters.tui.core.session.updated_titles;
import nomo.adapters.tui.core.session.with_titles;

// Display the first motion immediately, then share the cost of a frame
// across a small batch while the terminal has more input ready.

public flow frame_limit(event: std.terminal.TerminalEvent, scrolling: bool, previous: usize) -> usize {
    return match event {
        std.terminal.TerminalEvent::Mouse(mouse) => match mouse.kind {
            std.terminal.MouseKind::Drag => if scrolling { 16 } else { 1 },
            std.terminal.MouseKind::Scroll { columns, rows } => if scrolling { 32 } else { 1 },
            _ => previous,
        },
        _ => previous,
    };
}

// The VT profile owns a normal shell terminal with mouse reporting initially off.
// Use SGR drag reporting directly, without a DECRQM capability-query round trip.
// Etas still decodes every event; close and the launcher release reporting.

public enum InputSlot { Ready(TerminalEvent), Pending, Idle }

public agent InputReader = {
    reading: bool, stopped: bool, event: Option<TerminalEvent>, demand: Signal, stop: Signal
};

public flow input_reader(ui: Signal) -> InputReader {
    return InputReader { reading = false, stopped = false, event = None(), demand = ui.another(), stop = ui.another() };
}

impl InputReader {
    public flow demand_signal(self) -> Signal = self.demand;
    public flow stop_signal(self) -> Signal = self.stop;
    public flow next(var self, block: bool) -> (InputSlot, bool) {
        match self.take() { Some(event) => { return (InputSlot::Ready(event), false); }, None() => () }
        if self.reading { return (InputSlot::Pending, false); }
        if !block { return (InputSlot::Idle, false); }
        self.reading = true;
        return (InputSlot::Pending, true);
    }
    public flow finished(self) -> bool = self.stopped;
    public flow settle(var self) -> unit { self.stopped = true; }
    public flow deliver(var self, event: Option<TerminalEvent>) -> unit {
        self.event = event;
        self.reading = false;
    }
    public flow take(var self) -> Option<TerminalEvent> {
        let value = self.event;
        self.event = None();
        return value;
    }
}

public flow request_input(reader: InputReader, block: bool) -> InputSlot {
    let (slot, requested) = reader.next(block);
    if requested { reader.demand_signal().notify(); }
    return slot;
}

public flow read_input(reader: InputReader, terminal: TerminalSession, ui: Signal) -> unit {
    let result = handle std.task.race([
        () => {
            let demand = reader.demand_signal();
            while true {
                demand.wait();
                match std.terminal.read_event(terminal)? {
                    Ok(event) => { reader.deliver(event); ui.notify(); },
                    Err(reason) => { return Err(reason); },
                }
            }
            return Ok(());
        },
        () => { reader.stop_signal().wait(); return Ok(()); },
    ]) with {
        Error<std.task.TaskError>::raise(_) => finish Err(std.terminal.TerminalError::Io("Could not schedule terminal input."));
    };
    reader.settle();
    ui.notify();
    match result { Err(reason) => perform Error<std.terminal.TerminalError>::raise(reason), Ok(_) => () }
}

public flow stop_reader(reader: InputReader, ui: Signal) -> unit {
    reader.stop_signal().notify();
    while !reader.finished() { ui.wait(); }
}

public flow work<B ~ SessionWorker>(body: B, destination: SessionStart, channel: Mailbox) -> i32 ![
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
] {
    let code = body.run(destination, channel);
    match destination {
        SessionStart::Turn(_, _, control) => channel.finish_turn(control.number()),
        SessionStart::Title(_, _, _) => channel.title_finished(),
        _ => channel.worker_returned(code),
    }
    signal_work(channel);
    return code;
}

public agent SessionSelectionWriter = { pending: Option<string>, busy: bool };

impl SessionSelectionWriter {
    public flow offer(var self, id: string) -> bool {
        self.pending = Some(id);
        if self.busy { return false; }
        self.busy = true;
        return true;
    }

    public flow take(var self) -> Option<string> {
        let next = self.pending;
        self.pending = None();
        if next == None() { self.busy = false; }
        return next;
    }

}

public alias SelectionTask = std.task.Task<unit, ![Memory, Error<StorageError>]>;

public flow settle(task: Option<SelectionTask>) -> unit {
    match task { Some(writer) => std.task.await(writer), None() => () }
}

public flow persist_selection<R ~ ConversationCatalog>(writer: SessionSelectionWriter, history: R, project: string) -> unit {
    while true {
        match writer.take() {
            Some(id) => { history.select(project, id); },
            None() => { return; },
        }
    }
}

public agent SessionWorkers = { endpoints: Map<usize, Mailbox>, next_endpoint: usize };
impl SessionWorkers {
    public flow register(var self, channel: Mailbox) -> usize {
        let id = self.next_endpoint;
        self.next_endpoint = id + 1;
        self.endpoints = self.endpoints.insert(id, channel);
        return id;
    }
    public flow lookup(self, id: usize) -> Mailbox = self.endpoints.get(id).unwrap();
}
public flow session_bindings(workers: SessionWorkers) -> ![nomo.adapters.tui.runtime.ports.SessionEndpoints => []] {
    return handler {
        nomo.adapters.tui.runtime.ports.SessionEndpoints::register(channel) => workers.register(channel);
        nomo.adapters.tui.runtime.ports.SessionEndpoints::lookup(id) => workers.lookup(id);
    };
}
public flow workbench_bindings(launch: WorkerTask<unit>, workers: SessionWorkers) -> ![WorkbenchOperations => Async, Clock, Console, Error<std.io.IOError>, Error<std.runtime.time.TimeError>, Error<std.command.PtyError>, Error<std.resource.ResourceError>, Command, Agentic, Memory, Fs::read<ProjectRoot>, Fs::list<ProjectRoot>, Fs::stat<ProjectRoot>, Fs::atomic_replace<ProjectRoot>, Fs::atomic_replace<LaunchRoot>, Error<StorageError>, Error<MemoryConflict>, Error<std.fs.IOError>, Error<std.fs.ReadLimitError>, Error<IndexError>, Error<BudgetExceeded>] {
    return handler {
        WorkbenchOperations::answer(id, text) => nomo.adapters.tui.runtime.mailbox.answer(workers.lookup(id), text);
        WorkbenchOperations::renamed(id, session, title) => publish(workers.lookup(id), Event::Renamed(session, title));
        WorkbenchOperations::submit(id, session, model, title, request) => {
            let channel = workers.lookup(id);
            std.io.eprintln(if request == Request::Quit { "NOMO_TUI_QUIT" } else { "NOMO_TUI_REQUEST" });
            match request {
                Request::Ask(text) => {
                    let control = nomo.application.conversation.ports.new_control(channel.turn_control().peers(), model, true);
                    channel.track(control);
                    launch(SessionStart::Turn(session, text, control), channel);
                    if title && channel.claim_title() { launch(SessionStart::Title(session, text, model), channel); }
                },
                _ => {
                    channel.turn_control().select_model(model);
                    channel.turn_control().set(false);
                    channel.turn_control().clear_activity();
                    submit_request(channel, request);
                    match channel.dispatch_pending() { Some(session) => launch(SessionStart::Existing(session), channel), None() => () }
                },
            }
        };
    };
}

public type SessionRuntime<R ~ ConversationCatalog + ConversationReader + ConversationWriter + TranscriptReader + nomo.application.conversation.ports.ConversationTitleStore + nomo.application.conversation.ports.ResultPublication, A ~ AttemptRepository, M ~ nomo.application.conversation.ports.ConversationTitleModel, B ~ SessionApplication, N ~ DiagnosticSink, E ~ ApplicationRunner> = {
    config: SessionLaunch,
    history: R,
    attempts: A,
    title_model: M,
    application: E,
    bridge: B,
    diagnostics: N
};

impl SessionRuntime<R ~ ConversationCatalog + ConversationReader + ConversationWriter + TranscriptReader + nomo.application.conversation.ports.ConversationTitleStore + nomo.application.conversation.ports.ResultPublication, A ~ AttemptRepository, M ~ nomo.application.conversation.ports.ConversationTitleModel, B ~ SessionApplication, N ~ DiagnosticSink, E ~ ApplicationRunner> ~ SessionWorker {
    public flow run(self, start: SessionStart, channel: Mailbox) -> i32 ![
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
] {
    let config = self.config;
    let history = self.history;
    let attempts = self.attempts;
    let title_model = self.title_model;
    let application_entry = self.application;
    let bridge = self.bridge;
    let diagnostics = self.diagnostics;

    let workspace = config.workspace;
    let arguments = config.arguments;
    let check = config.check;
    let trace_ui = config.trace_ui;

        match start {
            SessionStart::Title(id, request, model) => {
                let title = handle nomo.application.conversation.session.name_conversation(
                    title_model, history, id, request, model
                ) with {
                    Error<StorageError>::raise(_) => finish None();
                    Error<MemoryConflict>::raise(_) => finish None();
                };
                match title {
                    Some(value) => nomo.adapters.tui.runtime.mailbox.publish(channel, nomo.adapters.tui.core.ports.Event::Titled(id, value)),
                    None() => (),
                }
                return 0;
            },
            _ => (),
        }
        let base = ["--workspace", workspace];
        let argv = match start {
            SessionStart::Initial => arguments,
            SessionStart::Turn(id, text, _) => base.extend(["--id", id, "--once", text]),
            SessionStart::Existing(id) => base.extend(["--id", id]),
            SessionStart::New(title) => if title == "" { base.push("--new") } else { base.extend(["--new", "--title", title]) },
            SessionStart::Title(_, _, _) => base,
        };
        let options = match (start, check) {
            (SessionStart::Initial, _) => argv,
            (_, Some(command)) => argv.push("--check").extend(command),
            _ => argv,
        };
        let control = match start { SessionStart::Turn(_, _, turn) => turn, _ => channel.turn_control() };
        let application: ApplicationTask = () => application_entry.run(options, control,
            match start { SessionStart::Turn(_, _, _) => true, _ => false })
            with nomo.adapters.tui.runtime.mailbox.terminal_bindings(channel);
        let interrupted: (string) -> unit ![Memory, Error<StorageError>, Error<MemoryConflict>, Error<BudgetExceeded>] = (session: string) => {
            let id = control.current_attempt();
            if id != "" {
                let run = attempts.load(id);
                returned(attempts, history, id, "error", "operation", "You stopped this turn. Completed tool actions are recorded in Activity.", run.input_event);
                complete_attempt(attempts, history, history, id);
            }
        };
        match start {
            SessionStart::Turn(id, _, _) => {
                let stop = control.peers().listen(control.number());
                let done = handle std.task.race([
                    () => {
                        let ticket = if trace_ui { " turn=" + std.text.from_usize(control.number()) } else { "" };
                        if trace_ui { diagnostics.timing("turn.admission", id, ticket); }
                        acquire_turn(control);
                        if trace_ui { diagnostics.timing("turn.run", id, ticket); }
                        let lane = control.number();
                        let bindings: ApplicationHandlers = bridge.handlers(channel, interrupted, true);
                        handle ((((application() with bindings.output) with bindings.input) with bindings.console) with bindings.interaction) with {
                            std.effects.ModelText::delta(request, text) => if channel.stream(lane, request, text) {
                                channel.display_signal().notify();
                                perform std.task.Async::yield()
                            } else { () };
                        };
                        if trace_ui { diagnostics.timing("turn.return", id, ticket); }
                        return true;
                    },
                    () => {
                        while true {
                            if control.requested() && !control.owns_section() { break; }
                            stop.wait();
                        }
                        return false;
                    },
                ]) with {
                    Error<std.task.TaskError>::raise(_) => {
                        publish(channel, Event::Output("[ERROR  ] Could not schedule this turn."));
                        finish false;
                    };
                };
                if !done { acquire_turn(control); interrupted(id); }
                nomo.application.conversation.ports.release_turn(control);
                control.peers().unlisten(control.number());
                return 0;
            },
            _ => { let bindings: ApplicationHandlers = bridge.handlers(channel, interrupted, false); return (((application() with bindings.output) with bindings.input) with bindings.console) with bindings.interaction; },
        }

}
}

public flow start_pending(channel: Mailbox, launch: WorkerTask<unit>) -> unit ![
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
] {
    match channel.dispatch_pending() {
        Some(session) => launch(SessionStart::Existing(session), channel),
        None() => (),
    }
}

public flow stop_latest(state: Session) -> Session {
    let turn = endpoint(state).latest();
    turn.set(true);
    turn.peers().stop_requested(turn.number());
    return state { sendable = 0, progress = nomo.adapters.tui.core.ports.Progress::Stopping,
        desk = state.desk { queue_paused = true } };
}

public flow observe_delivery(channel: Mailbox, state: Session, incoming: Array<Event>) -> Session {
    let selected = incoming.iter().filter_map(event => match event {
        Event::Workspace(frame) => Some(frame.session),
        _ => None(),
    }).last().unwrap_or(state.desk.session);
    return state { execution = channel.snapshot(selected) };
}

public flow deliver_events(state: Session, incoming: Array<Event>, titles: Map<string, string>) -> Session {
    if incoming.is_empty() { return state; }
    let at = if incoming.iter().any(event => event == Event::Ready) { Some(std.runtime.time.monotonic()) } else { None() };
    let opening_stream = incoming.iter().any(event => match event {
        Event::StreamText(lane, request, _) => !state.receiving.iter().any(reply => reply.lane == lane && reply.stream == Some(request)),
        _ => false,
    });
    let wall_time = if opening_stream { std.runtime.time.now()?.ok().map(value => value.unix_millis) } else { None() };
    for event in incoming {
        match event { Event::ModelTiming(line) => std.io.eprintln(line), _ => () }
    }
    return with_titles(events(state, incoming, at, wall_time), titles);
}

public flow idle_session(session: Session) -> bool {
    return session.input == InputMode::Prompt && session.loading_before == None() && !session.loading_tools
        && endpoint(session).idle();
}

public type WorkerBatch = { deck: SessionDeck, titles: Map<string, string>, focus: Option<usize>, changed: bool, refresh_selection: bool };
public flow collect<S ~ MessageOutbox>(workers: SessionWorkers, deck: SessionDeck, titles: Map<string, string>, store: S, launch: WorkerTask<unit>) -> WorkerBatch ![nomo.adapters.tui.core.ports.WorkbenchOperations, nomo.adapters.tui.core.ports.CommandParsing,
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
] {
    let state = deck.current;
    var batch = WorkerBatch { deck, titles, focus = None(), changed = false, refresh_selection = false };
    var watching: Array<Session> = [];
    for other in deck.background {
        let channel = workers.lookup(other.endpoint);
        if other.sendable == 0 && other.input == InputMode::Prompt && other.loading_before == None() && !other.loading_tools && channel.idle() {
            let retained = batch.deck.retain(other);
            for old in batch.deck.recent {
                if !retained.recent.iter().any(item => item.endpoint == old.endpoint) { workers.release(old.endpoint); }
            }
            batch = batch { deck = retained };
            continue;
        }
        start_pending(channel, launch);
        let updates = channel.drain();
        let titles = updated_titles(batch.titles, updates);
        if batch.titles != titles { batch = batch { titles, deck = batch.deck { current = with_titles(batch.deck.current, titles) }, changed = true }; }
        let observed = observe_delivery(channel, other, updates);
        var updated = deliver_events(observed, updates, titles);
        if updated.sendable > 0 && updated.input == InputMode::Prompt && updated.desk.models.iter().any(model => model == updated.desk.model) && updated.desk.unresolved.is_empty() {
            let (sent, request) = dequeue(updated);
            updated = sent;
            store.save_queue(updated.desk.session, updated.desk.queued);
            match request { Some(value) => submit(updated, value), None() => () }
        }
        if state.desk.session != "" && updates.iter().any(event => match event { Event::Workspace(frame) => frame.reset, _ => false }) {
            batch = batch { refresh_selection = true };
        }
        if batch.focus == None() && (channel.needs_terminal() || updated.input == InputMode::Reply) { batch = batch { focus = Some(watching.len()) }; }
        watching = watching.push(updated);
    }
    return batch { deck = batch.deck { background = watching } };
}

public agent AgentScenes = { busy: bool, saved: Array<SavedScene> };

impl AgentScenes {
    public flow lookup(self, key: GraphKey) -> Option<Scene> {
        return self.saved.iter().find(item => item.key == key).map(item => item.scene);
    }

    public flow claim(var self, key: GraphKey) -> bool {
        if self.busy || self.saved.iter().any(item => item.key == key) { return false; }
        self.busy = true;
        return true;
    }

    public flow publish(var self, key: GraphKey, scene: Scene) -> unit {
        let others = self.saved.retain(item => item.key.session != key.session);
        self.saved = others.iter().take(1).collect().push(SavedScene { key, scene });
        self.busy = false;
    }
}

public agent ScopedPresentationJobs = {
    scenes: AgentScenes,
    ready: Signal,
    pending: Array<PresentationJob>
};

impl ScopedPresentationJobs {
    public flow signal(self) -> Signal = self.ready;
    public flow enqueue(var self, job: PresentationJob) -> unit {
        self.pending = self.pending.push(job);
    }
    public flow take(var self) -> Option<PresentationJob> {
        let job = self.pending.get(0);
        if job != None() { self.pending = self.pending.iter().skip(1).collect(); }
        return job;
    }
}

impl ScopedPresentationJobs ~ PresentationJobs {
    flow claim(self, key: GraphKey) -> bool = self.scenes.claim(key);
    flow lookup(self, key: GraphKey) -> Option<Scene> = self.scenes.lookup(key);
    flow layout(self, job: LayoutJob, session: string) -> unit {
        self.enqueue(PresentationJob::Layout(job, session));
        self.signal().notify();
    }
    flow graph(self, job: GraphRender) -> unit {
        self.enqueue(PresentationJob::Graph(job));
        self.signal().notify();
    }
}

public flow next_presentation(jobs: ScopedPresentationJobs) -> PresentationJob {
    while true {
        match jobs.take() {
            Some(job) => { return job; },
            None() => jobs.signal().wait(),
        }
    }
}

public flow render_graph(job: GraphRender, scenes: AgentScenes, ui: Signal) -> unit {
    let scene = nomo.adapters.tui.render.graph.compose(job.key.dashboard, job.desk, job.key.size,
        job.desk.graph_node, job.colors, nomo.adapters.tui.components.workspace.graph_shell(job.key.dashboard, job.desk, job.key.size, job.colors, Some(job.background)), true);
    scenes.publish(job.key, scene);
    ui.notify();
}

impl SessionWorkers {
    flow release(var self, id: usize) -> unit {
        self.endpoints = self.endpoints.remove(id);
    }
}
