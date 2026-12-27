module nomo.adapters.tui.core.ports;

import std.memory.{MemoryConflict, StorageError};
import std.runtime.time.Duration;
import std.runtime.time.Instant;
import nomo.application.conversation.ports.ToolProgress;
import nomo.application.conversation.ports.TranscriptPage;
import nomo.application.conversation.ports.WorkspaceSnapshot;

public type Choice = {
    id: string,
    title: string
};

public type Turn = {
    id: usize,
    reply_to: Option<usize>,
    role: string,
    text: string,
    sent_at: Option<i128>,
    elapsed: Option<std.runtime.time.Duration>
};

// Older command substeps recorded a synthetic process result for a denied launch.

public type Snapshot = {
    session: string,
    title: string,
    projects: Array<string>,
    sessions: Array<Choice>,
    unresolved: Array<Choice>,
    reset: bool,
    earlier: i64,
    messages: Array<Turn>
};

public enum Pane { Chat, Activity, Graph }

public enum Picker { Closed, Projects, Sessions, Folder, Recovery, Providers, Models, ModelName, Files, Rename, AgentHelp }

public enum Action { Pass, Handled, Open(string), Resume(string), Resolve(string), Model(string), ConfigureProvider(string), BrowseFiles(string), InsertFile(string), NewChat, Rename(string) }

public type Provider = { title: string, service: string, models: Array<string>, key_hint: string };

public type Desk = {
    earlier: i64,
    session: string,
    title: string,
    projects: Array<string>,
    sessions: Array<Choice>,
    running: Array<string>,
    unresolved: Array<Choice>,
    turns: Array<Turn>,
    queued: Array<string>,
    queue_paused: bool,
    pending: string,
    pending_at: Option<i128>,
    utc_offset: i128,
    pane: Pane,
    graph_node: string,
    tool_before: i64,
    picker: Picker,
    cursor: usize,
    path: string,
    model: string,
    service: string,
    directory: string,
    file_error: string,
    files: Array<Choice>,
    models: Array<string>,
    providers: Array<Provider>,
    browsing_service: string,
    bound_catalog: bool,
    manage_providers: bool
};

public enum Status {
    Waiting,
    Working,
    UsingTool(string),
    Complete,
    Blocked,
    Failed,
}

// The event index identifies a call across live updates and transcript pages.
public enum NodeKind { Agent, Team(usize), Member(usize), Tool(usize) }

public type Node = {
    kind: NodeKind,
    id: string,
    label: string,
    model: string,
    status: Status,
    task: string,
    branch: string,
    context_percent: Option<usize>,
    output: Array<string>,
};

public type Link = {
    source: string,
    target: string,
};

public type Activity = {
    time: string,
    text: string,
};

public type Dashboard = {
    project: string,
    title: string,
    nodes: Array<Node>,
    links: Array<Link>,
    activity: Array<Activity>,
    demo: bool,
};

public enum DashboardEvent {
    NodeChanged(Node),
    LinksChanged(Array<Link>),
    ActivityAdded(Activity),
}

// Updates come from the application, never from the animation clock.

public type Draft = {
    left: string,
    right: string,
};
// Store one checkpoint per typing/deletion group, and one for each paste or cut.

public spec DraftRepository {
    flow load(self, key: string) -> Option<Draft> ![Memory, Error<StorageError>];
    flow save(self, key: string, draft: Draft) -> unit ![Memory, Error<StorageError>, Error<MemoryConflict>];
}
public spec MessageOutbox {
    flow queued(self, session: string) -> Array<string> ![Memory, Error<StorageError>];
    flow save_queue(self, session: string, messages: Array<string>) -> unit ![Memory, Error<StorageError>, Error<MemoryConflict>];
}
public spec ModelPreferences {
    flow model(self, session: string, service: string) -> Option<string> ![Memory, Error<StorageError>];
    flow set_model(self, session: string, service: string, model: string) -> unit ![Memory, Error<StorageError>, Error<MemoryConflict>];
}

// Storage identity of a handoff written by an already-running older Host.

public type ModelSubmission = { session: string, service: string, model: string, text: string };

public type ScheduledQueue = { session: string, model: string, messages: Array<string> };

public type ModelTransfer = { session: string, service: string, model: string, pane: Pane, scroll: usize, queues: Array<ScheduledQueue> };

public enum Outcome {
    Exited(i32),
    Restart(ModelTransfer),
    Configure(string, string),
}

public enum Event {
    Agents(Dashboard),
    Workspace(WorkspaceSnapshot),
    Receiving(string, usize, nomo.application.conversation.ports.TranscriptMessage),
    StreamText(usize, u64, string),
    StreamClosed(usize),
    Earlier(string, i64, Option<TranscriptPage>),
    ToolHistory(string, i64, Option<TranscriptPage>),
    Output(string),
    ModelTiming(string),
    Renamed(string, string),
    Titled(string, string),
    Ready,
    Reply,
    Completed(i32),
}

public effect WorkbenchOperations {
    action answer(endpoint: usize, text: string) -> unit;
    action renamed(endpoint: usize, session: string, title: string) -> unit;
    action submit(endpoint: usize, session: string, model: string, title: bool, request: nomo.domain.commands.Command) -> unit;
}
public spec CommandParser { flow parse(self, text: string) -> nomo.domain.commands.Command; }

public enum SessionStart { Initial, Existing(string), New(string), Turn(string, string, nomo.application.conversation.ports.TurnControl), Title(string, string, string) }

public effect CommandParsing { action parse(text: string) -> nomo.domain.commands.Command; }

public type WorkbenchDefaults = {
    initial_draft: Draft,
    initial_model: string,
    default_model: string,
    override_model: bool,
    transfer: Option<ModelTransfer>
};

public enum DraftIntent { Handled, Send(nomo.domain.commands.Command), Copy(string) }
public type DraftResult = { state: Session, intent: DraftIntent, redraw: bool };

public spec WorkbenchActions {
    flow enter(self, state: Session) -> DraftResult
        ![WorkbenchOperations, CommandParsing, std.effects.Clock, Error<std.runtime.time.TimeError>];
    flow mention(self, state: Session) -> Session
        ![std.effects.Fs::list<nomo.application.resources.ProjectRoot>, std.effects.Fs::stat<nomo.application.resources.ProjectRoot>, Error<BudgetExceeded>];
    flow restore(self, state: Session, first: bool, defaults: WorkbenchDefaults) -> Session
        ![std.task.Async, Memory, Error<StorageError>, Error<std.task.TaskError>, Error<BudgetExceeded>];
    flow dispatch(self, state: Session, desk: Desk, action: Action) -> Session ![WorkbenchOperations, std.effects.Clock, Console, Error<std.io.IOError>, Error<std.runtime.time.TimeError>, Memory, Error<StorageError>, Error<MemoryConflict>, std.effects.Fs::list<nomo.application.resources.ProjectRoot>, std.effects.Fs::stat<nomo.application.resources.ProjectRoot>, Error<std.fs.IOError>, Error<BudgetExceeded>];
    flow save(self, state: Session) -> Session ![Memory, Error<StorageError>, Error<MemoryConflict>];
}

public enum InputMode {
    Starting,
    Prompt,
    Reply,
    Running,
    Ended
}

public enum Progress { Idle, Thinking(Instant), Stopping, Working(Instant), Opening(string, Instant), Complete(Duration) }

public type Recall = { original: Draft, prompts: Array<string>, earlier: i64, position: usize };

public type ReceivingReply = { lane: usize, stream: Option<u64>, turn: Turn };

public type ExecutionSnapshot = {
    lanes: std.collections.Set<usize>,
    tools: Option<string>,
    context: Option<nomo.application.conversation.ports.RequestContext>
};

public type Session = {
    execution: ExecutionSnapshot,
    saved_context: Option<(string, usize)>,
    dashboard: Dashboard,
    lines: Array<string>,
    partial: string,
    draft: Draft,
    saved_draft: Draft,
    message_draft: Option<Draft>,
    recall: Option<Recall>,
    completion: usize,
    input: InputMode,
    exit: Option<i32>,
    scroll: usize,
    desk: Desk,
    restart: Option<Outcome>,
    sendable: usize,
    visit: Option<SessionStart>,
    endpoint: usize,
    other_busy: bool,
    host_model: string,
    preview_start: usize,
    progress: Progress,
    tool_progress: ToolProgress,
    receiving: Array<ReceivingReply>, presented: Option<Array<Turn>>,
    loading_before: Option<i64>,
    loading_tools: bool,
    earlier_page: Option<TranscriptPage>,
};

public alias InterruptedLookup = (string, bool) -> Option<nomo.domain.attempts.ExecutionAttempt> ![Memory, Error<StorageError>, Error<BudgetExceeded>];
