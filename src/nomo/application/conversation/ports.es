module nomo.application.conversation.ports;

import nomo.application.signal.Signal;

import nomo.application.editing.ports.ChangeOperations;
import nomo.application.execution.ports.{CommandOperations, ProcessOperations, TerminalOperations};
import nomo.application.resources.ProjectRoot;
import nomo.application.workspace.ports.WorkspaceObservations;
import nomo.domain.archives.ConversationCopy;
import nomo.domain.attempts.ExecutionAttempt;
import nomo.domain.changes.{ChangeOutcome, FileJournal};
import nomo.domain.commands.{CheckOutcome, Command as commands_Command, CommandOutput};
import nomo.domain.conversation.{Answer, ChatMessage, ModelTurn, SavedSession, Summary};
import nomo.domain.processes.{
    ArchivedProcessJob as processes_ArchivedJob,
    ArchivedOutput as processes_ArchivedOutput,
    InputResult,
    ProcessJob as ProcessJobRecord,
    ProcessOutput
};
import nomo.domain.settings.{ConfigurationStatus, Settings};
import nomo.domain.workspace.FileContent;
import std.effects.Fs;
import std.fs.{IOError as fs_IOError, ReadLimitError};
import std.io.IOError;

public effect ConversationContext {
    action settings(session: string) -> Settings;
    action acquire(session: string, request: string, settings: Settings, request_event: Option<i64>) -> ModelTurn;
}

public spec ContextProjection {
    flow encode(self, input: ModelTurn) -> string ![];
}

public spec SavedJobsReader {
    flow read(self, session: string) -> Array<ProcessJobRecord> ![
        Memory,
        Error<StorageError>,
        Error<BudgetExceeded>
    ];
}

public effect ConversationModel {
    action code(input: ModelTurn, encoded: string) -> Result<Answer, string>;
    action summarize(input: ModelTurn) -> Result<Summary, string>;
}

public effect ConversationOutput {
    action answer(text: string) -> unit;
    action write(line: string) -> unit;
}

public spec CodingModel {
    flow code(self, input: ModelTurn, encoded: string) -> Result<Answer, string> ![
        std.effects.Clock, Error<std.runtime.time.TimeError>,
        CommandOperations,
        WorkspaceObservations,
        ChangeOperations,
        ProcessOperations,
        TerminalOperations.start,
        TerminalOperations.read,
        TerminalOperations.write,
        TerminalOperations.resize,
        TerminalOperations.stop,
        TerminalOperations.list,
        Memory,
        Command.run<DefaultCommandSandbox>,
        Command.start<DefaultCommandSandbox>,
        Command.reconnect<DefaultCommandSandbox>,
        Command.read<DefaultCommandSandbox>,
        Command.write<DefaultCommandSandbox>,
        Command.stop<DefaultCommandSandbox>,
        Console,
        Fs.read<ProjectRoot>,
        Fs.list<ProjectRoot>,
        Fs.stat<ProjectRoot>,
        Fs.atomic_replace<ProjectRoot>,
        Error<StorageError>,
        Error<MemoryConflict>,
        Error<fs_IOError>,
        Error<ReadLimitError>,
        Error<IOError>,
        Error<BudgetExceeded>
    ];
}

public spec SummaryModel {
    flow summarize(self, input: ModelTurn) -> Result<Summary, string> ![];
}

public spec ConversationTitleModel {
    flow summarize_title(self, request: string, model: string) -> Result<string, string> ![];
}

public spec ConversationTitleStore {
    flow name_automatically(self, id: string, title: string) -> bool ![Memory, Error<StorageError>, Error<MemoryConflict>];
}

public spec ConversationPicker {
    flow choose(self, sessions: Array<SavedSession>) -> Option<string> ![Console, Error<IOError>];
}

public spec ConversationReader {
    flow load(self, id: string) -> SavedSession ![Memory, Error<StorageError>];
    flow message(self, id: string, index: i64) -> ChatMessage ![
        Memory,
        Error<StorageError>,
        Error<BudgetExceeded>
    ];
    flow messages(self, id: string, after: i64, end: Option<i64> = None()) -> Array<ChatMessage> ![
        Memory,
        Error<StorageError>,
        Error<BudgetExceeded>
    ];
}

// Half-open archive cursors. Messages are delivered in conversation order.
public type TranscriptMessage = { elapsed: Option<std.runtime.time.Duration>, reply_to: Option<usize>, message: ChatMessage, sent_at: Option<i128> };
public type TranscriptPage = { earlier: i64, messages: Array<TranscriptMessage> };
public let TranscriptPageSize: usize = 24;
public spec TranscriptReader {
    flow tool_history(self, id: string, end: i64) -> TranscriptPage
        ![Memory, Error<StorageError>, Error<BudgetExceeded>];
    flow transcript(self, id: string, first: i64, end: i64, count: Option<usize>) -> TranscriptPage
        ![Memory, Error<StorageError>, Error<BudgetExceeded>];
}

public spec ConversationWriter {
    flow append(self, id: string, role: string, name: string, text: string, call: i64) -> i64 ![
        Memory,
        Error<StorageError>,
        Error<MemoryConflict>,
        Error<BudgetExceeded>
    ];
}

public spec ConversationCatalog {
    flow rename(self, id: string, title: string) -> unit ![Memory, Error<StorageError>, Error<MemoryConflict>];
    flow create(self, workspace: string, title: string) -> SavedSession ![
        Memory,
        Error<StorageError>,
        Error<MemoryConflict>
    ];
    flow selected(self, workspace: string) -> Option<string> ![Memory, Error<StorageError>];
    flow select(self, workspace: string, id: string) -> SavedSession ![Memory, Error<StorageError>];
    flow sessions(self, workspace: string) -> Array<SavedSession> ![
        Memory,
        Error<StorageError>,
        Error<BudgetExceeded>
    ];
    flow all_sessions(self) -> Array<SavedSession> ![Memory, Error<StorageError>, Error<BudgetExceeded>];
}

public spec GenerationReservation {
    flow reserve(self, id: string, compact: bool, context_bytes: usize) -> i64 ![
        Memory,
        Error<StorageError>,
        Error<MemoryConflict>
    ];
}

public spec ResultPublication {
    flow prepare_result(self, id: string, role: string, name: string, call: i64) -> i64 ![
        Memory,
        Error<StorageError>,
        Error<MemoryConflict>
    ];
    flow publish_result(self, id: string, index: i64, text: string) -> unit ![
        Memory,
        Error<StorageError>,
        Error<MemoryConflict>,
        Error<BudgetExceeded>
    ];
    flow completed_role(self, id: string, index: i64) -> Option<string> ![Memory, Error<StorageError>];
    flow select_summary(self, id: string, index: i64, through: i64) -> unit ![
        Memory,
        Error<StorageError>,
        Error<MemoryConflict>
    ];
    flow finish_command(self, id: string, call: i64) -> unit ![
        Memory,
        Error<StorageError>,
        Error<MemoryConflict>,
        Error<BudgetExceeded>
    ];
    flow acknowledge(self, id: string, call: i64, note: string) -> i64 ![
        Memory,
        Error<StorageError>,
        Error<MemoryConflict>,
        Error<BudgetExceeded>
    ];
}

public spec ConversationService {
    flow settings(self, session: string, check: Option<Array<string>>) -> Settings
    ![
        CommandOperations,
        Memory,
        Console,
        Command.run<DefaultCommandSandbox>,
        Fs.read<ProjectRoot>,
        Fs.list<ProjectRoot>,
        Error<StorageError>,
        Error<MemoryConflict>,
        Error<IOError>,
        Error<fs_IOError>,
        Error<ReadLimitError>,
        Error<BudgetExceeded>
    ];
    flow ask(self, session: string, request: string, check: Option<Array<string>>) -> bool
    ![
        std.effects.Clock, Error<std.runtime.time.TimeError>,
        Agentic,
        CommandOperations,
        WorkspaceObservations,
        ChangeOperations,
        ProcessOperations,
        TerminalOperations.start,
        TerminalOperations.read,
        TerminalOperations.write,
        TerminalOperations.resize,
        TerminalOperations.stop,
        TerminalOperations.list,
        Memory,
        Console,
        Command.run<DefaultCommandSandbox>,
        Command.start<DefaultCommandSandbox>,
        Command.reconnect<DefaultCommandSandbox>,
        Command.read<DefaultCommandSandbox>,
        Command.write<DefaultCommandSandbox>,
        Command.stop<DefaultCommandSandbox>,
        Fs.read<ProjectRoot>,
        Fs.list<ProjectRoot>,
        Fs.stat<ProjectRoot>,
        Fs.atomic_replace<ProjectRoot>,
        Error<StorageError>,
        Error<MemoryConflict>,
        Error<fs_IOError>,
        Error<ReadLimitError>,
        Error<IOError>,
        Error<BudgetExceeded>
    ];
    flow compact(self, session: string, settings: Settings) -> bool
    ![
        Agentic,
        Console,
        Error<IOError>,
        Memory,
        Fs.read<ProjectRoot>,
        Fs.list<ProjectRoot>,
        Error<StorageError>,
        Error<MemoryConflict>,
        Error<fs_IOError>,
        Error<ReadLimitError>,
        Error<BudgetExceeded>
    ];
}

// These roles belong to the conversation consumer, independently of configuration IO and CLI rendering.
public spec ConversationConfiguration {
    flow load(self, session: string) -> Settings
    ![
        CommandOperations,
        Memory,
        Console,
        Command.run<DefaultCommandSandbox>,
        Fs.read<ProjectRoot>,
        Fs.list<ProjectRoot>,
        Error<StorageError>,
        Error<MemoryConflict>,
        Error<IOError>,
        Error<fs_IOError>,
        Error<ReadLimitError>,
        Error<BudgetExceeded>
    ];
}

public spec ConversationOutputSink {
    flow answer(self, text: string) -> unit ![Console, Error<IOError>];
    flow write(self, line: string) -> unit ![Console, Error<IOError>];
}

public type SessionChoice = {
    id: string,
    title: string
};

public type WorkspaceSnapshot = {
    context_bytes: usize,
    session: string,
    title: string,
    projects: Array<string>,
    sessions: Array<SessionChoice>,
    unresolved: Array<SessionChoice>,
    reset: bool,
    earlier: i64,
    messages: Array<TranscriptMessage>
};

public enum ApplicationEvent {
    Workbench(WorkspaceSnapshot),
    TurnInterrupted(string),
    Message(string),
    Help,
    Welcome,
    Project(string),
    SessionHeader(SavedSession),
    CopyState(ConversationCopy),
    Pending(string),
    UnresolvedAttempt(ExecutionAttempt),
    History(ChatMessage),
    MoreHistory(i64),
    Status(SavedSession),
    Git(CommandOutput),
    CommandResult(CommandOutput),
    ProcessJob(ProcessJobRecord),
    ManagedTerminal(nomo.domain.processes.TerminalView),
    TerminalOutputPage(nomo.domain.processes.TerminalPage),
    JobRead(ProcessOutput),
    JobInput(InputResult),
    JobOutput(Array<ProcessOutput>),
    ArchivedProcessJob(processes_ArchivedJob),
    ArchivedOutput(processes_ArchivedOutput),
    Discovery(CommandOutput),
    File(FileContent),
    Edit(FileJournal),
    EditResult(ChangeOutcome),
    Copy(ConversationCopy),
    UnfinishedCopy(ConversationCopy),
    Run(ExecutionAttempt, string),
    Resolved(ExecutionAttempt, string),
    Config(ConfigurationStatus),
    Check(CheckOutcome)
}

// The UI and the active generation share this agent by identity within one Host.
public enum ToolProgress { Preparing, ReadingHistory, EncodingContext, Reserving, Compacting, AwaitingModel, Requested(string), ProcessingReply }

// One workbench conversation shares its commit section across model turns.
public type ReceivingReply = { session: string, lane: usize, message: TranscriptMessage };
public type RequestContext = {
    session: string, input_event: i64, lane: usize, bytes: usize, history: usize,
    step: usize, usage: Option<std.agent.Usage>
};
public type ConversationUpdates = { history: Signal, display: Signal };
type TurnWait = { lane: usize, stop: Signal, admission: Signal };
public agent TurnGroup = { spare: Array<TurnWait>, waits: Array<TurnWait>, updates: Option<ConversationUpdates>, context: Option<RequestContext>, next: usize, owner: Option<usize>, live: Array<string>, history_pending: bool, replies: Array<ReceivingReply> };
public flow new_turn_group(updates: Option<ConversationUpdates> = None()) -> TurnGroup { return TurnGroup { spare = [], waits = [], updates, context = None(), next = 0, owner = None(), live = [], history_pending = false, replies = [] }; }
impl TurnGroup {
    public flow updated(self) -> unit { match self.updates { Some(events) => events.display.notify(), None() => () } }
    public flow context_for(self, session: string) -> Option<RequestContext> {
        return self.context.filter(item => item.session == session);
    }
    public flow prepared(var self, snapshot: RequestContext) -> unit {
        if self.context_for(snapshot.session).map(item => item.input_event > snapshot.input_event).unwrap_or(false) { return; }
        self.context = Some(snapshot);
    }
    public flow begin_step(var self, lane: usize) -> unit {
        match self.context {
            Some(item) => { if item.lane == lane { self.context = Some(item { step = item.step + 1, usage = None() }); } },
            None() => (),
        }
    }
    public flow measured(var self, lane: usize, usage: Option<std.agent.Usage>) -> unit {
        match self.context {
            Some(item) => { if item.lane == lane { self.context = Some(item { usage }); } },
            None() => (),
        }
    }
    flow mark_changed(var self) -> Option<ConversationUpdates> {
        self.history_pending = true;
        return self.updates;
    }
    public flow changes(self) -> bool { return self.history_pending; }
    public flow acknowledge_changes(var self) -> unit { self.history_pending = false; }
    public flow publish_reply(var self, reply: ReceivingReply) -> unit { self.replies = self.replies.push(reply); }
    public flow take_replies(var self) -> Array<ReceivingReply> {
        let replies = self.replies;
        self.replies = [];
        return replies;
    }

    public flow allocate(var self) -> usize {
        self.next = self.next + 1;
        return self.next;
    }
    public flow listen(var self, lane: usize) -> Signal {
        // Sibling turns and the foreground can both signal this lane. Its
        // endpoints belong to their common workbench scope.
        let slot = match self.spare.get(0) {
            Some(item) => { self.spare = self.spare.iter().skip(1).collect(); item { lane } },
            None() => {
                let display = self.updates.unwrap().display;
                TurnWait { lane, stop = display.another(), admission = display.another() }
            },
        };
        self.waits = self.waits.push(slot);
        return slot.stop;
    }
    public flow unlisten(var self, lane: usize) -> unit {
        let slot = self.waits.iter().find(item => item.lane == lane).unwrap();
        self.waits = self.waits.retain(item => item.lane != lane);
        self.spare = self.spare.push(slot);
    }
    public flow stop_requested(self, lane: usize) -> unit {
        match self.waits.iter().find(item => item.lane == lane) {
            Some(item) => item.stop.notify(),
            None() => (),
        }
    }
    public flow admission(self, lane: usize) -> Signal {
        return self.waits.iter().find(item => item.lane == lane).unwrap().admission;
    }
    public flow enter(var self, lane: usize) -> bool {
        if self.owner != None() && self.owner != Some(lane) { return false; }
        self.owner = Some(lane);
        return true;
    }
    public flow held(self, lane: usize) -> bool { return self.owner == Some(lane); }
    flow release(var self, lane: usize) -> Array<TurnWait> {
        if self.owner != Some(lane) { return []; }
        self.owner = None();
        return self.waits;
    }
    public flow add(var self, id: string) -> unit {
        self.live = self.live.push(id);
    }
    public flow remove(var self, id: string) -> unit { self.live = self.live.retain(item => item != id); }
    public flow owns(self, id: string) -> bool { return self.live.iter().any(item => item == id); }
}

public agent TurnControl = { terminal_collectors: usize, workbench: Option<(string, i64)>, group: TurnGroup, lane: usize, scheduled: bool, attempt: string, model: string, stopped: bool, permission_error: Option<string>, activity: ToolProgress };

public flow new_control(group: TurnGroup, model: string, scheduled: bool = false) -> TurnControl {
    return TurnControl { terminal_collectors = 0, workbench = None(), group, lane = group.allocate(), scheduled, attempt = "", model,
        stopped = false, permission_error = None(), activity = ToolProgress.Preparing };
}

impl TurnControl {
    public flow opened_terminal(var self) -> unit { self.terminal_collectors = self.terminal_collectors + 1; }
    public flow collected_terminal(var self) -> unit { self.terminal_collectors = self.terminal_collectors - 1; }
    public flow has_live_terminal(self) -> bool { return self.terminal_collectors > 0; }
    public flow workbench_cursor(self) -> Option<(string, i64)> { return self.workbench; }
    public flow displayed(var self, session: string, through: i64) -> unit { self.workbench = Some((session, through)); }

    public flow receiving(self, session: string, message: TranscriptMessage) -> unit {
        self.group.publish_reply(ReceivingReply { session, lane = self.lane, message });
        self.group.updated();
    }
    public flow owns_section(self) -> bool { return self.group.held(self.lane); }
    public flow scheduling(self) -> bool { return self.scheduled; }
    public flow peers(self) -> TurnGroup { return self.group; }
    public flow number(self) -> usize { return self.lane; }
    public flow current_attempt(self) -> string { return self.attempt; }
    public flow dispatched(var self, id: string) -> unit { self.attempt = id; self.group.add(id); mark_history_changed(self.group); }
    public flow history_changed(var self) -> unit { mark_history_changed(self.group); }
    public flow settled(var self, id: string) -> unit {
        self.group.remove(id);
        if self.attempt == id { self.attempt = ""; }
    }
    public flow select_model(var self, model: string) -> unit { self.model = model; }
    public flow selected_model(self) -> string { return self.model; }
    public flow tools_requested(var self, label: string) -> unit {
        self.activity = ToolProgress.Requested(label);
        mark_history_changed(self.group);
    }

    public flow waiting_for_model(var self) -> unit {
        if match self.activity { ToolProgress.Requested(_) => true, _ => false } {
            mark_history_changed(self.group);
        }
        self.group.begin_step(self.lane);
        self.activity = ToolProgress.AwaitingModel;
        self.group.updated();
    }

    public flow model_returned(var self, usage: Option<std.agent.Usage> = None()) -> unit {
        self.group.measured(self.lane, usage);
        self.activity = ToolProgress.ProcessingReply;
        self.group.updated();
    }

    public flow clear_activity(var self) -> unit { self.activity = ToolProgress.Preparing; }
    public flow prepare(var self, stage: ToolProgress) -> unit { self.activity = stage; self.group.updated(); }
    public flow progress(self) -> ToolProgress { return self.activity; }
    public flow deny(var self, reason: string) -> unit { self.permission_error = Some(reason); }
    public flow reset_permission(var self) -> unit { self.permission_error = None(); }
    public flow denial(self) -> Option<string> { return self.permission_error; }
    public flow set(var self, stopped: bool) -> unit {
        self.stopped = stopped;
    }
    public flow requested(self) -> bool { return self.stopped; }
}

public flow mark_history_changed(group: TurnGroup) -> unit {
    match group.mark_changed() {
        Some(events) => { events.history.notify(); events.display.notify(); },
        None() => (),
    }
}

public flow release_turn(control: TurnControl) -> unit {
    let lane = control.number();
    let waits = control.peers().release(lane);
    for item in waits {
        if item.lane == lane { item.stop.notify(); } else { item.admission.notify(); }
    }
}

public flow acquire_turn(control: TurnControl) -> unit {
    if control.scheduling() {
        let group = control.peers();
        let lane = control.number();
        if group.enter(lane) { return; }
        let available = group.admission(lane);
        while !group.enter(lane) { available.wait(); }
    }
}

public effect ApplicationRequests {
    action next() -> Option<commands_Command>;
}

public effect ApplicationEvents {
    action show(event: ApplicationEvent) -> unit;
}
