module nomo.adapters.tui.controller;

import nomo.adapters.tui.selection.{ClipboardWriter, Selection};
import nomo.adapters.tui.file_preview.review as review_file;
import nomo.adapters.tui.terminal.timing;
import nomo.adapters.tui.state.{NodeKind, Node, Dashboard, Status};
import nomo.adapters.tui.workspace.{Desk, Turn, Pane, Picker, Action, navigate, receive, single_line, turn};
import nomo.adapters.tui.theme.{AutoTheme, Palette, palette};
import nomo.adapters.tui.view.{ComposerLayout, DraftSurface, Frame, Scene, Screen, Size, LayoutJob, TranscriptCache, animate, compose};
import nomo.application.conversation.ports.{ApplicationEvent, ApplicationEvents, ApplicationRequests, ToolProgress, ConversationCatalog, ConversationReader, TranscriptReader, TranscriptPage, TranscriptPageSize, WorkspaceSnapshot};
import nomo.domain.commands.Command as Request;
import nomo.adapters.cli.input.command as parse_command;
import nomo.application.scope.NativeInteraction;
import nomo.application.workspace.ports.ProjectFileSource;
import nomo.application.resources.{ProjectRoot, LaunchRoot};
import std.effects.{Command, Fs, Terminal};
import nomo.adapters.tui.mailbox.{Event, Mailbox, publish, submit_request, acknowledge, answer, signal_work};
import std.task.Async;
import std.effects.Clock;
import nomo.application.signal.Signal;
import nomo.adapters.tui.terminal.{InputReader, InputSlot};
import std.command.DefaultCommandSandbox;
import std.runtime.time.{Duration, Instant, elapsed, monotonic, sleep};
import std.task.{run as task_run, start as task_start};
import std.task.scheduler.SchedulerHandle;
import std.terminal.{KeyCode, KeyKind, KeyModifier, TerminalEvent, TerminalSession};
import std.text.{contains, get_byte_slice, replace, starts_with};
import std.text.unicode.grapheme_indices;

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
];
public enum SessionStart { Initial, Existing(string), New(string), Turn(string, string, nomo.application.conversation.ports.TurnControl), Title(string, string, string) }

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
];

public type Draft = {
    left: string,
    right: string,
};
// Store one checkpoint per typing/deletion group, and one for each paste or cut.
enum EditGroup { Separate, Typing, Erasing }
type DraftEdits = { past: Array<Draft>, future: Array<Draft>, group: EditGroup, selected: bool };

impl DraftEdits {
    flow empty() -> DraftEdits {
        return DraftEdits { past = [], future = [], group = EditGroup.Separate, selected = false };
    }

    flow record(self, draft: Draft, group: EditGroup) -> DraftEdits {
        if group != EditGroup.Separate && group == self.group && !self.selected { return self; }
        let past = if self.past.len() == 64 { self.past.iter().skip(1).collect() } else { self.past };
        return DraftEdits { past = past.push(draft), future = [], group, selected = false };
    }

    flow restore(self, draft: Draft, redo: bool) -> (DraftEdits, Draft) {
        let stack = if redo { self.future } else { self.past };
        if stack.is_empty() { return (self, draft); }
        let index = stack.len() - 1;
        let rest = stack.iter().take(index).collect();
        let edits = if redo { self { past = self.past.push(draft), future = rest } }
            else { self { past = rest, future = self.future.push(draft) } };
        return (edits { selected = false, group = EditGroup.Separate }, stack.get(index).unwrap());
    }
}

public spec WorkbenchStore {
    flow queued(self, session: string) -> Array<string> ![Memory, Error<StorageError>];
    flow save_queue(self, session: string, messages: Array<string>) -> unit ![Memory, Error<StorageError>, Error<MemoryConflict>];
    flow model(self, session: string, service: string) -> Option<string> ![Memory, Error<StorageError>];
    flow set_model(self, session: string, service: string, model: string) -> unit ![Memory, Error<StorageError>, Error<MemoryConflict>];
    flow load(self, key: string) -> Option<Draft> ![Memory, Error<StorageError>];
    flow save(self, key: string, draft: Draft) -> unit ![Memory, Error<StorageError>, Error<MemoryConflict>];
}

// Storage identity of a handoff written by an already-running older Host.
public type ModelSubmission = { session: string, service: string, model: string, text: string };
public type ScheduledQueue = { session: string, model: string, messages: Array<string> };
public type ModelTransfer = { session: string, service: string, model: string, pane: Pane, scroll: usize, queues: Array<ScheduledQueue> };

public enum Outcome {
    Exited(i32),
    Restart(ModelTransfer),
}

flow work(body: WorkerTask<i32>, destination: SessionStart, channel: Mailbox) -> i32 {
    let code = body(destination, channel);
    match destination {
        SessionStart.Turn(_, _, control) => channel.finish_turn(control.number()),
        SessionStart.Title(_, _, _) => channel.title_finished(),
        _ => channel.worker_returned(code),
    }
    signal_work(channel);
    return code;
}

enum InputMode {
    Starting,
    Prompt,
    Reply,
    Running,
    Ended
}
enum Progress { Idle, Thinking(Instant), Stopping, Working(Instant), Opening(string, Instant), Complete(Duration) }
// Cache the drawn frame and its hit-test geometry together. The terminal size
// and theme are shared by all pages and invalidate the cache on change.
type PageKey = { desk: Desk, lines: Array<string>, partial: string, draft: Draft,
    layout: ComposerLayout, scroll: usize, completion: usize, status: string };
type SavedPage = { key: PageKey, frame: Frame };
type GraphKey = { model: string, earlier: bool, dashboard: Dashboard, session: string, sessions: Array<nomo.adapters.tui.workspace.Choice>, size: Size, ink: string };
type GraphRender = { key: GraphKey, desk: Desk, colors: Palette, background: Frame };
type SavedScene = { key: GraphKey, scene: Scene };

// Prepare the agent page in idle time. One pending render bounds the work;
// a result can only be used with the exact session, data, size and palette.
agent AgentScenes = { busy: bool, saved: Array<SavedScene> };
impl AgentScenes {
    flow lookup(self, key: GraphKey) -> Option<Scene> {
        return self.saved.iter().find(item => item.key == key).map(item => item.scene);
    }

    flow claim(var self, key: GraphKey) -> bool {
        if self.busy || self.saved.iter().any(item => item.key == key) { return false; }
        self.busy = true;
        return true;
    }

    flow publish(var self, key: GraphKey, scene: Scene) -> unit {
        let others = self.saved.retain(item => item.key.session != key.session);
        self.saved = others.iter().take(1).collect().push(SavedScene { key, scene });
        self.busy = false;
    }
}

type Recall = { original: Draft, prompts: Array<string>, earlier: i64, position: usize };

alias ReadEarlier = (string, i64, Pane, Mailbox) -> unit ![Memory, Console, Clock, Error<std.io.IOError>, Error<StorageError>, Error<BudgetExceeded>];

type ReceivingReply = { lane: usize, stream: Option<u64>, turn: Turn };
type Session = {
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
    restart: Option<ModelTransfer>,
    sendable: usize,
    visit: Option<SessionStart>,
    channel: Mailbox,
    other_busy: bool,
    host_model: string,
    preview_start: usize,
    progress: Progress,
    tool_progress: ToolProgress,
    receiving: Array<ReceivingReply>, presented: Option<Array<Turn>>,
    prepared_history: Option<TranscriptCache>,
    loading_before: Option<i64>,
    loading_tools: bool,
    earlier_page: Option<TranscriptPage>,
};

flow option(args: Array<string>, name: string, fallback: string) -> string {
    return match args.iter().position(item => item == name) {
        Some(at) => args.get(at + 1).unwrap(),
        None() => fallback,
    };
}

// The launcher appends its own settings after the application argv.
public flow split_launch(args: Array<string>) -> (Array<string>, Array<string>) {
    let end = args.iter().enumerate().filter_map(pair => {
        let (index, value) = pair;
        return if value == "--gui-settings" && args.get(index + 1) == Some("--gui-model") { Some(index) } else { None() };
    }).last().unwrap_or(args.len());
    return (args.iter().take(end).collect(), args.iter().skip(end + 1).collect());
}

flow initial(project: string, args: Array<string>, draft: Draft, ui: Signal) -> Session {
    let desk = nomo.adapters.tui.workspace.empty();
    let model = option(args, "--gui-model", "MiniMax-M3.1-Flash");
    let service = option(args, "--gui-service", "https://api.minimax.cn/v1");
    return Session {
        saved_context = None(),
        dashboard = Dashboard {
            project,
            title = "Opening workspace",
            demo = false,
            nodes = [
                Node {
                    kind = NodeKind.Agent, id = "nomo",
                    label = "Nomo",
                    model,
                    status = Status.Working,
                    task = "Opening conversation",
                    branch = "",
                    context_percent = None(),
                    output = [],
                }
            ],
            links = [],
            activity = [],
        },
        lines = [],
        partial = "",
        draft, saved_draft = Draft { left = "", right = "" }, message_draft = None(), recall = None(), completion = 0,
        input = InputMode.Starting,
        exit = None(),
        scroll = 0,
        desk = desk {
            model, service, utc_offset = nomo.adapters.tui.workspace.zone_minutes(option(args, "--gui-utc-offset", "+0000")),
            models = std.collections.unique([model].extend(std.text.split(option(args, "--gui-models", ""), ",").retain(name => name != ""))),
        },
        restart = None(), sendable = 0, visit = None(), channel = nomo.adapters.tui.mailbox.open(ui), other_busy = false, host_model = model, preview_start = 0,
        progress = Progress.Idle, tool_progress = ToolProgress.Preparing, receiving = [], presented = None(), prepared_history = None(), loading_before = None(), loading_tools = false, earlier_page = None(),
    };
}

flow label(input: InputMode) -> string {
    return match input {
        InputMode.Starting => "OPENING SESSION",
        InputMode.Prompt => "READY",
        InputMode.Reply => "INPUT REQUESTED",
        InputMode.Running => "WORKING",
        InputMode.Ended => "SESSION ENDED",
    };
}

flow context_summary(state: Session, detail: bool) -> string {
    let current = state.channel.turn_control().peers().context_for(state.desk.session);
    let size = match current {
        Some(item) => item.bytes,
        None() => match state.saved_context {
            Some((id, bytes)) => if id == state.desk.session { bytes } else { 0 },
            None() => 0,
        },
    };
    if size == 0 { return if detail { "Send a message to see its context size." } else { "" }; }
    let estimate = std.text.from_usize((size + 2) / 3);
    var label = if detail { "Context JSON " + std.text.from_usize(size) + " bytes" }
        else { "Context " + std.text.from_usize((size + 1023) / 1024) + " KiB" };
    label = label + " · ~" + estimate + " tokens";
    match current {
        Some(item) => {
            if detail { label = label + " · " + std.text.from_usize(item.history) + " history messages"; }
            match item.usage {
                Some(usage) => {
                    if usage.input_tokens != None() || usage.output_tokens != None() {
                        label = label + " · Model call " + std.text.from_usize(item.step) + " (tokens)";
                        match usage.input_tokens { Some(count) => { label = label + " " + std.text.from_u64(count) + " in"; }, None() => () }
                        match usage.output_tokens { Some(count) => { label = label + " / " + std.text.from_u64(count) + " out"; }, None() => () }
                    }
                },
                None() => (),
            }
        },
        None() => (),
    }
    if detail { label = label + ". Estimate covers the initial context JSON only. Model counts appear when reported by the provider."; }
    return label;
}

flow input_cursor(state: Session, size: Size, layout: ComposerLayout) -> bytes {
    let editing = state.input != InputMode.Ended && state.input != InputMode.Starting;
    return nomo.adapters.tui.view.input_cursor(visible_desk(state), size, layout, editing);
}

flow turn_phase(state: Session) -> string {
    if state.input != InputMode.Running { return ""; }
    match state.progress {
        Progress.Stopping => { return "Stopping request…"; },
        Progress.Thinking(_) => (),
        _ => { return ""; },
    }
    let turns = state.channel.active();
    let prefix = if turns > 1 { "Latest of " + std.text.from_usize(turns) + " turns  ·  " } else { "" };
    return prefix + match state.tool_progress {
        ToolProgress.Preparing => "Preparing request…",
        ToolProgress.ReadingHistory => "Loading conversation context…",
        ToolProgress.EncodingContext => "Encoding conversation context…",
        ToolProgress.Reserving => "Recording model request…",
        ToolProgress.Compacting => "Summarizing conversation…",
        ToolProgress.AwaitingModel => "Waiting for model reply…",
        ToolProgress.Requested(label) => "Using tool  ·  " + label,
        ToolProgress.ProcessingReply => "Processing model reply…",
    };
}

flow status(state: Session, tick: usize, frame_time: Instant) -> string {
    if state.restart != None() { return "Starting " + state.restart.unwrap().model + "…"; }
    if state.input == InputMode.Prompt && state.sendable > 0 && !state.desk.models.iter().any(model => model == state.desk.model) {
        return "Queued for " + state.desk.model + (if state.other_busy { " · waiting for " + state.host_model } else { "" });
    }
    if state.input == InputMode.Running {
        if match state.progress { Progress.Opening(_, _) => true, _ => false } { return "Opening conversation…"; }
        let frames = ["◐", "◓", "◑", "◒"];
        let text = match state.progress {
            Progress.Thinking(start) => (if state.channel.active() > 1 { std.text.from_usize(state.channel.active()) + " turns · " } else { "" }) + (match state.tool_progress {
                ToolProgress.Requested(_) => "Working…",
                ToolProgress.ProcessingReply => "Working…",
                _ => "Thinking…",
            })
                + "  ·  " + nomo.adapters.tui.workspace.duration_text(frame_time.since(start).unwrap_or(Duration.from_millis(0))),
            Progress.Stopping => "Stopping…",
            Progress.Working(start) => "Working…  ·  " + nomo.adapters.tui.workspace.duration_text(frame_time.since(start).unwrap_or(Duration.from_millis(0))),
            _ => label(state.input),
        };
        return frames.get(tick % frames.len()).unwrap() + " " + text;
    }
    if state.input == InputMode.Reply {
        let question = std.text.trim(state.partial);
        return if question == "" { "INPUT REQUESTED" } else { "INPUT REQUESTED  ·  " + question };
    }
    return label(state.input) + match state.progress {
        Progress.Complete(value) => "  ·  Completed in " + nomo.adapters.tui.workspace.duration_text(value),
        _ => "",
    };
}

flow finished(state: Session) -> Session {
    let duration = match state.progress {
        Progress.Thinking(start) => Some(elapsed(start)),
        Progress.Working(start) => Some(elapsed(start)),
        Progress.Opening(_, start) => Some(elapsed(start)),
        _ => None(),
    };
    return match duration {
        Some(value) => state { progress = Progress.Complete(value) },
        None() => state,
    };
}

flow observed(state: Session, mode: InputMode) -> Session {
    let agent = state.dashboard.nodes.get(0).unwrap();
    let status = match mode {
        InputMode.Starting => Status.Working,
        InputMode.Running => Status.Working,
        InputMode.Reply => Status.Waiting,
        InputMode.Prompt => Status.Waiting,
        InputMode.Ended => if state.exit == Some(0) {
            Status.Complete
        } else {
            Status.Failed
        },
    };
    let changed = agent {
        status
    };
    return state {
        input = mode,
        dashboard = nomo.adapters.tui.state.update(state.dashboard, nomo.adapters.tui.state.Event.NodeChanged(changed)),
    };
}

flow append_output(state: Session, text: string) -> Session {
    let parts = std.text.split(state.partial + replace(text, "\r", ""), "\n");
    let partial = parts.iter().last().unwrap();
    let lines = state.lines.extend(parts.iter().take(parts.len() - 1).collect());
    return state { lines, partial };
}


// Only the view sees a returned reply while its immutable event is being saved.
flow present_replies(state: Session, receiving: Array<ReceivingReply>) -> Session {
    if receiving.is_empty() { return state { receiving, presented = None() }; }
    var turns = state.desk.turns;
    for item in receiving {
        if !turns.is_empty() && turns[turns.length - 1]?.unwrap().id > item.turn.id {
            let all = state.desk.turns.extend(receiving.iter().map(reply => reply.turn).collect());
            return state { receiving, presented = Some(std.collections.sort_by_key(all, turn => turn.id)) };
        }
        turns = turns.push(item.turn);
    }
    return state { receiving, presented = Some(turns) };
}

flow events(state: Session, incoming: Array<Event>) -> Session {
    var next = state;
    for event in incoming {
        match event {
            Event.StreamText(lane, request, chunk) => {
                let previous = next.receiving.iter().find(item => item.lane == lane && item.stream == Some(request));
                let partial = match previous {
                    Some(item) => item.turn { text = item.turn.text + chunk },
                    None() => Turn { id = usize.maximum() / 2 + lane, role = "streaming", text = chunk,
                        reply_to = None(), sent_at = std.runtime.time.now()?.ok().map(value => value.unix_millis), elapsed = None() },
                };
                let others = next.receiving.retain(item => item.lane != lane);
                next = present_replies(next, others.push(ReceivingReply { lane, stream = Some(request), turn = partial }));
            },
            Event.StreamClosed(lane) => {
                let remaining = next.receiving.retain(item => item.lane != lane || item.stream == None());
                if remaining.length != next.receiving.length { next = present_replies(next, remaining); }
            },
            Event.Receiving(session, lane, message) => {
                let item = turn(message);
                if next.desk.session == session {
                    let others = next.receiving.retain(reply => reply.lane != lane);
                    let replies = if next.desk.turns.iter().any(saved => saved.id == item.id) { others }
                        else { others.push(ReceivingReply { lane, stream = None(), turn = item }) };
                    next = present_replies(next, replies);
                }
            },
            Event.Workspace(frame, prepared) => {
                let desk = receive(next.desk, nomo.adapters.tui.workspace.Snapshot {
                    session = frame.session, title = frame.title, projects = frame.projects,
                    sessions = frame.sessions.iter().map(item => nomo.adapters.tui.workspace.Choice { id = item.id, title = item.title }).collect(),
                    unresolved = frame.unresolved.iter().map(item => nomo.adapters.tui.workspace.Choice { id = item.id, title = item.title }).collect(),
                    reset = frame.reset, earlier = frame.earlier,
                    messages = frame.messages.iter().map(turn).collect(),
                });
                let changed_session = frame.reset && (next.desk.session != frame.session || next.desk.tool_before < 0);
                let graph = if changed_session {
                    next.dashboard { nodes = [next.dashboard.nodes.get(0).unwrap()], links = [] }
                } else { next.dashboard };
                let failed = !frame.reset && frame.messages.iter().last().map(item => item.message.role == "error").unwrap_or(false);
                next = next { saved_context = Some((frame.session, frame.context_bytes)), earlier_page = if frame.reset { None() } else { next.earlier_page },
                    loading_tools = if changed_session { false } else { next.loading_tools },
                    loading_before = if frame.reset { None() } else { next.loading_before },
                    prepared_history = if frame.reset { prepared } else { next.prepared_history }, sendable = if failed { 0 } else { next.sendable }, desk = if failed { desk { pane = Pane.Chat, queue_paused = true } } else if changed_session { desk { graph_node = "nomo" } } else { desk },
                    scroll = if frame.reset || failed { 0 } else { next.scroll },
                    progress = if failed { Progress.Idle } else { next.progress },
                    dashboard = nomo.adapters.tui.state.tool_nodes(graph { title = frame.title }, frame.messages, frame.reset) };
                if !next.receiving.is_empty() {
                    let remaining = next.receiving.retain(item => next.channel.running(item.lane) && !changed_session
                        && !desk.turns.iter().any(saved => saved.id == item.turn.id));
                    next = present_replies(next, remaining);
                }
            },
            Event.ToolHistory(session, end, result) => {
                if next.desk.session == session { next = next { loading_tools = false }; }
                if next.desk.session == session && next.desk.tool_before == end {
                    match result {
                        Some(page) => { next = next { desk = next.desk { tool_before = page.earlier },
                            dashboard = nomo.adapters.tui.state.tool_nodes(next.dashboard, page.messages, true) }; },
                        None() => {
                            next = notice(next { desk = next.desk { tool_before = -1 } }, "Could not load earlier tool calls.");
                        },
                    }
                }
            },
            Event.Earlier(session, end, page) => {
                if next.desk.session == session && next.loading_before == Some(end) && next.desk.earlier == end {
                    next = next { earlier_page = page, loading_before = None(), dashboard = match page {
                        Some(older) => if next.desk.tool_before > older.earlier {
                            nomo.adapters.tui.state.tool_nodes(next.dashboard, older.messages, true)
                        } else { next.dashboard },
                        None() => next.dashboard,
                    } };
                    match page {
                        Some(older) => {
                            if next.desk.tool_before <= end && next.desk.tool_before > older.earlier {
                                next = next { desk = next.desk { tool_before = older.earlier } };
                            }
                        },
                        _ => (),
                    }
                    if page == None() { next = notice(next, "Could not load earlier messages. Return to the conversation to try again."); }
                }
            },
            Event.Output(text) => { next = append_output(next, text); },
            Event.ModelTiming(line) => std.io.eprintln(line),
            Event.Renamed(id, title) => {
                next = next { desk = nomo.adapters.tui.workspace.renamed(next.desk, id, title),
                    dashboard = if next.desk.session == id { next.dashboard { title } } else { next.dashboard } };
            },
            Event.Titled(id, title) => {
                next = next { desk = nomo.adapters.tui.workspace.renamed(next.desk, id, title),
                    dashboard = if next.desk.session == id { next.dashboard { title } } else { next.dashboard } };
            },
            Event.Ready => {
                if next.channel.active() == 0 {
                    next = observed(finished(next { desk = next.desk { pending = "", pending_at = None() } }), InputMode.Prompt);
                }
                else {
                    let progress = match next.progress { Progress.Thinking(start) => Progress.Thinking(start), _ => Progress.Thinking(monotonic()) };
                    next = observed(next { progress }, InputMode.Running);
                }
            },
            Event.Reply => {
                next = observed(next { message_draft = Some(next.draft), draft = Draft { left = "", right = "" },
                    recall = None(), completion = 0, scroll = 0 }, InputMode.Reply);
            },
            Event.Completed(code) => { next = observed(next { exit = Some(code) }, InputMode.Ended); },
        }
    }
    return next;
}

// The foreground occupies one slot. Only fully settled sessions enter the
// other slots, so the idle TUI never has to poll these mailboxes.
let RecentSessionLimit: usize = 16;

flow leaving_session(state: Session, chat: TranscriptCache) -> Session {
    if state.prepared_history != None() { return state; }
    return state { prepared_history = Some(chat) };
}

// Blocking on terminal input is safe only after every UI-producing job has settled.
flow idle_session(session: Session) -> bool {
    return session.input == InputMode.Prompt && session.loading_before == None() && !session.loading_tools
        && session.channel.idle();
}

flow receive_updates(previous: Session, incoming: Array<Event>, titles: Map<string, string>, size: Size) -> (Session, bool, bool) {
    if incoming.is_empty() { return (previous, false, false); }
    let old_desk = previous.desk;
    let state = with_titles(events(previous, incoming), titles);
    // A persisted transcript delta can follow the exact provisional reply
    // already on screen. Keep the header, composer and sidebar when their
    // inputs agree, just as for the provisional publication.
    let transcript_event = incoming.iter().any(event => match event {
        Event.StreamText(_, _, _) => true, Event.StreamClosed(_) => true, Event.Receiving(_, _, _) => true, Event.Workspace(frame, _) => !frame.reset, _ => false,
    });
    let update_body = transcript_event && old_desk.pane == Pane.Chat && state.desk.pane == Pane.Chat
        && old_desk.picker == Picker.Closed && (!old_desk.turns.is_empty() || old_desk.pending != "")
        && size.columns >= 64 && size.rows >= 18 && previous.input == state.input && previous.progress == state.progress
        && old_desk.session == state.desk.session && old_desk.title == state.desk.title
        && old_desk.sessions == state.desk.sessions && old_desk.projects == state.desk.projects
        && old_desk.unresolved == state.desk.unresolved && old_desk.queue_paused == state.desk.queue_paused;
    let redraw = incoming.iter().any(event => match event {
        Event.StreamText(_, _, _) => !update_body,
        Event.StreamClosed(_) => !update_body,
        Event.Receiving(_, _, _) => !update_body,
        Event.Workspace(frame, _) => frame.reset || !update_body,
        Event.Renamed(_, _) => old_desk.title != state.desk.title || old_desk.sessions != state.desk.sessions,
        Event.Titled(_, _) => old_desk.title != state.desk.title || old_desk.sessions != state.desk.sessions,
        Event.Output(_) => visible_desk(state).pane == Pane.Activity,
        Event.ModelTiming(_) => false,
        Event.ToolHistory(_, _, _) => visible_desk(state).pane == Pane.Graph,
        _ => true,
    });
    return (state, update_body, redraw);
}

flow updated_titles(titles: Map<string, string>, incoming: Array<Event>) -> Map<string, string> {
    var result = titles;
    for event in incoming {
        match event {
            Event.Renamed(id, title) => { result = result.insert(id, title); },
            Event.Titled(id, title) => { if !result.contains_key(id) { result = result.insert(id, title); } },
            _ => (),
        }
    }
    return result;
}

flow with_titles(state: Session, titles: Map<string, string>) -> Session {
    let desk = state.desk;
    let title = titles.get(desk.session).unwrap_or(desk.title);
    return state { desk = desk { title, sessions = desk.sessions.iter().map(item => item { title = titles.get(item.id).unwrap_or(item.title) }).collect() },
        dashboard = state.dashboard { title } };
}

flow previous(text: string) -> (string, string) {
    return match grapheme_indices(text).last() {
        Some((index, part)) => (get_byte_slice(text, [0, index)).unwrap(), part),
        None() => ("", ""),
    };
}

flow following(text: string) -> (string, string) {
    return match grapheme_indices(text).nth(0) {
        Some((_, part)) => (part, get_byte_slice(text, [part.length, text.length)).unwrap()),
        None() => ("", ""),
    };
}

// Read older pages only when the user navigates past the loaded transcript.
flow recall<R ~ TranscriptReader>(state: Session, history: R, older: bool) -> Session {
    if !older && state.recall == None() { return state; }
    var cursor = match state.recall {
        Some(current) => current,
        None() => Recall { original = state.draft, earlier = state.desk.earlier, position = 0,
            prompts = state.desk.turns.iter().filter(turn => turn.role == "user").map(turn => turn.text).collect().reverse() },
    };
    if older {
        while cursor.position == cursor.prompts.len() && cursor.earlier > 0 {
            let page = history.transcript(state.desk.session, 0, cursor.earlier, Some(TranscriptPageSize));
            let prompts = page.messages.iter().filter(item => item.message.role == "user").map(item => item.message.text).collect();
            cursor = cursor { earlier = page.earlier, prompts = cursor.prompts.extend(prompts.reverse()) };
        }
        if cursor.position == cursor.prompts.len() { return state { recall = Some(cursor) }; }
        cursor = cursor { position = cursor.position + 1 };
    } else {
        if cursor.position <= 1 { return state { recall = None(), draft = cursor.original }; }
        cursor = cursor { position = cursor.position - 1 };
    }
    return state { recall = Some(cursor), draft = Draft { left = cursor.prompts.get(cursor.position - 1).unwrap(), right = "" } };
}

flow browsing_allowed(state: Session) -> bool {
    return state.input == InputMode.Running && match state.progress {
        Progress.Thinking(_) => true, _ => false,
    };
}

// Only the leading sendable messages may run automatically. The suffix stays held after recovery.
flow enqueue(state: Session, text: string) -> Session {
    let queued = state.desk.queued;
    let prefix: Array<string> = queued.iter().take(state.sendable).collect();
    let messages = prefix.push(text).extend(queued.iter().skip(state.sendable).collect());
    return state { sendable = state.sendable + 1, draft = Draft { left = "", right = "" },
        desk = state.desk { queued = messages, queue_paused = false, pane = Pane.Chat } };
}

flow scheduled(state: Session) -> Option<ScheduledQueue> {
    if state.sendable == 0 { return None(); }
    return Some(ScheduledQueue { session = state.desk.session, model = state.desk.model,
        messages = state.desk.queued.iter().take(state.sendable).collect() });
}

flow restore_queue(queued: Array<string>, session: string, model: string, queues: Array<ScheduledQueue>) -> usize {
    match queues.iter().find(item => item.session == session && item.model == model) {
        Some(item) => {
            if queued.iter().take(item.messages.len()).collect() == item.messages { return item.messages.len(); }
        },
        None() => (),
    }
    return 0;
}

flow copy_command(draft: Draft) -> bool {
    let size = draft.left.length + draft.right.length;
    if size < 5 || size > 6 { return false; }
    let text = draft.left + draft.right;
    return text == "/copy" || text == "/copy ";
}

flow latest_reply(desk: Desk) -> Option<string> {
    var index = desk.turns.len();
    while index > 0 {
        index = index - 1;
        let turn = desk.turns.get(index).unwrap();
        if turn.role == "assistant" { return Some(turn.text); }
    }
    return None();
}

flow send(state: Session, dequeuing: bool = false) -> (Session, Option<Request>) {
    let text = state.draft.left + state.draft.right;
    if (state.input == InputMode.Prompt || browsing_allowed(state)) && std.text.trim(text) == "/rename" {
        return (state { desk = state.desk { picker = Picker.Rename, path = state.desk.title }, draft = Draft { left = "", right = "" } }, None());
    }
    if text == "" && state.input == InputMode.Prompt {
        return (state, None());
    }
    if (state.input == InputMode.Prompt || browsing_allowed(state)) && starts_with(text, "/") && single_line(text) {
        let command = parse_command(std.text.trim(text));
        let cleared = state { draft = Draft { left = "", right = "" } };
        match command {
            Request.New(title) => { return (cleared { visit = Some(SessionStart.New(title)) }, None()); },
            Request.Resume(Some(id)) => {
                if state.desk.sessions.iter().any(item => item.id == id) {
                    return (cleared { visit = if id == state.desk.session { None() } else { Some(SessionStart.Existing(id)) } }, None());
                }
                if state.other_busy || browsing_allowed(state) { return (notice(state, "Choose a conversation in this project while a turn is running."), None()); }
            },
            Request.Resume(None()) => { return (cleared { desk = state.desk { picker = Picker.Sessions, cursor = 0 } }, None()); },
            Request.Open(_) => { if state.other_busy { return (notice(state, "Open a different project after the other turn finishes."), None()); } },
            _ => (),
        }
    }
    if (state.input == InputMode.Prompt || browsing_allowed(state)) && std.text.trim(text) == "/model" {
        return (state { desk = state.desk { picker = Picker.Models, path = "", cursor = 0 }, draft = Draft { left = "", right = "" } }, None());
    }
    let parallel = browsing_allowed(state) && std.text.trim(text) != "" && !starts_with(text, "/");
    if state.input == InputMode.Starting || (state.input == InputMode.Running && !parallel) {
        return (state, None());
    }
    if state.input == InputMode.Reply && contains(text, "\n") {
        return (state {
            lines = state.lines.push("This prompt expects one line. Edit the draft, then press Enter.")
        }, None());
    }
    let prompt = parallel || state.input == InputMode.Prompt && (!starts_with(text, "/") || contains(text, "\n"));
    if prompt && !state.desk.unresolved.is_empty() {
        return (state { desk = state.desk { picker = Picker.Recovery, cursor = 0 } }, None());
    }
    let request = if state.input == InputMode.Reply {
        answer(state.channel, text);
        None()
    } else { Some(if prompt { Request.Ask(text) } else { parse_command(std.text.trim(text)) }) };
    let uses_model = match request { Some(Request.Ask(_)) => true, Some(Request.Compact) => true, _ => false };
    if uses_model && !dequeuing && (!state.desk.models.iter().any(model => model == state.desk.model) || state.sendable > 0) {
        return (enqueue(state, text), None());
    }
    let agent = state.dashboard.nodes.get(0).unwrap();
    return (observed(
        state {
            draft = state.message_draft.unwrap_or(Draft { left = "", right = "" }),
            message_draft = None(), recall = None(), completion = 0,
            desk = if prompt { state.desk { pending = text, pending_at = Some(std.runtime.time.now().unix_millis), pane = Pane.Chat } }
                else if state.input == InputMode.Prompt { state.desk { pane = Pane.Activity } }
                else { state.desk },
            scroll = 0,
            tool_progress = ToolProgress.Preparing, progress = if prompt { Progress.Thinking(monotonic()) } else { Progress.Working(monotonic()) },
            lines = state.lines.push(
                "› "
                    + text
            ),
            dashboard = nomo.adapters.tui.state.update(state.dashboard, nomo.adapters.tui.state.Event.NodeChanged(agent {
                task = text
            })),
        },
        InputMode.Running
    ), request);
}

flow notice(state: Session, message: string) -> Session {
    return state { lines = state.lines.push(message), desk = state.desk { pane = Pane.Activity, picker = Picker.Closed } };
}

flow submit(state: Session, request: Request, launch: WorkerTask<unit>) -> unit {
    std.io.eprintln(if request == Request.Quit { "NOMO_TUI_QUIT" } else { "NOMO_TUI_REQUEST" });
    match request {
        Request.Ask(text) => {
            let channel = state.channel;
            let control = nomo.application.conversation.ports.new_control(channel.turn_control().peers(), state.desk.model, true);
            state.channel.track(control);
            launch(SessionStart.Turn(state.desk.session, text, control), state.channel);
            if state.desk.earlier == 0 && state.desk.turns.iter().all(item => item.role != "user")
                && (state.desk.title == "New conversation" || state.desk.title == "") && state.channel.claim_title() {
                launch(SessionStart.Title(state.desk.session, text, state.desk.model), state.channel);
            }
            return;
        },
        _ => (),
    }
    state.channel.turn_control().select_model(state.desk.model);
    state.channel.turn_control().set(false);
    state.channel.turn_control().clear_activity();
    submit_request(state.channel, request);
    start_pending(state.channel, launch);
}

flow start_pending(channel: Mailbox, launch: WorkerTask<unit>) -> unit {
    match channel.dispatch_pending() {
        Some(session) => launch(SessionStart.Existing(session), channel),
        None() => (),
    }
}

flow dequeue(state: Session) -> (Session, Option<Request>) {
    let queued = state.desk.queued;
    let (sent, request) = send(state { sendable = state.sendable - 1,
        desk = state.desk { queued = queued.iter().skip(1).collect(), queue_paused = state.sendable == 1 && queued.len() > 1 },
        draft = Draft { left = queued.get(0).unwrap(), right = "" } }, true);
    return (sent { draft = state.draft, preview_start = state.lines.len() }, request);
}

// A file reference inserts a path; the agent reads it through the usual tools.
flow browse_files<F ~ ProjectFileSource>(desk: Desk, source: F, directory: string, query: string) -> Desk {
    let folders = if directory == "." { [] } else {
        [nomo.adapters.tui.workspace.Choice { id = nomo.domain.changes.parent(directory) + "/", title = "../" }]
    };
    let next = desk { picker = Picker.Files, directory, path = query, cursor = 0, file_error = "" };
    let listing: Option<Array<nomo.domain.workspace.PathInfo>> = handle Some(source.entries(directory)) with {
        Error<std.fs.IOError>.raise(_) => finish None();
    };
    return match listing {
        Some(entries) => next { files = folders.extend(entries.iter().filter(item => item.is_file || item.is_dir).map(item => {
            let suffix = if item.is_dir { "/" } else { "" };
            let name = std.text.rsplit_once(item.path, "/").map(pair => { let (_, last) = pair; return last; }).unwrap_or(item.path);
            return nomo.adapters.tui.workspace.Choice { id = item.path + suffix, title = name + suffix };
        }).collect()) },
        None() => next { files = folders, file_error = "Could not list this directory." },
    };
}

flow mention_fragment(left: string) -> Option<string> {
    let line = std.text.replace(left, "\n", " ");
    let (_, token) = std.text.rsplit_once(line, " ").unwrap_or(("", line));
    return std.text.strip_prefix(token, "@");
}

flow dispatch<S ~ WorkbenchStore, F ~ ProjectFileSource, R ~ ConversationCatalog>(state: Session, desk: Desk, action: Action, store: S, files: F, history: R) -> Session {
    match action {
        Action.Rename(title) => {
            let saved = handle {
                history.rename(desk.session, title);
                true
            } with {
                Error<StorageError>.raise(_) => finish false;
                Error<MemoryConflict>.raise(_) => finish false;
            };
            if !saved { return notice(state, "Could not save the conversation title. Please try again."); }
            publish(state.channel, Event.Renamed(desk.session, title));
            return state { desk = nomo.adapters.tui.workspace.renamed(desk, desk.session, title) };
        },
        Action.Model(name) => {
            if state.sendable > 0 && name != desk.model {
                return notice(state, "Queued messages use " + desk.model + ". Recall them with ↑ before changing model.");
            }
            store.set_model(desk.session, desk.service, name);
            return state { desk = desk { model = name, picker = Picker.Closed } };
        },
        Action.Open(_) => {
            if state.other_busy { return notice(state, "Another conversation is running. Open a different project after it finishes."); }
        },
        Action.BrowseFiles(directory) => { return state { desk = browse_files(desk, files, directory, "") }; },
        Action.InsertFile(path) => {
            let left = state.draft.left;
            let prefix = match mention_fragment(left) {
                Some(fragment) => std.text.strip_suffix(left, "@" + fragment).unwrap_or(left),
                None() => if left == "" || std.text.ends_with(left, " ") || std.text.ends_with(left, "\n") { left } else { left + " " },
            };
            let name = if std.text.contains(path, " ") || std.text.contains(path, "\"") || !single_line(path) {
                nomo.domain.wire.encode(path, "invalid file reference", "invalid file reference").unwrap()
            } else { path };
            return state { desk, draft = state.draft { left = prefix + "@" + name + " " }, recall = None() };
        },
        _ => (),
    }
    match action {
        Action.Resume(id) => { return state { desk, visit = if id == desk.session { None() } else { Some(SessionStart.Existing(id)) } }; },
        Action.NewChat => { return state { desk, visit = Some(SessionStart.New("")) }; },
        _ => (),
    }
    let request = match action {
        Action.Open(path) => Some(Request.Open(path)),
        Action.Resolve(id) => Some(Request.ResolveRun(id, "Closed the unfinished request from the recovery panel; retain its history and do not replay it.")),
        _ => None(),
    };
    let next = state { desk, scroll = if desk.pane != state.desk.pane { 0 } else { state.scroll } };
    return match request {
        Some(value) => {
            std.io.eprintln("NOMO_TUI_REQUEST");
            submit_request(state.channel, value);
            observed(next {
                desk = desk { pane = Pane.Chat },
                scroll = 0,
                progress = match action {
                    Action.Resume(id) => Progress.Opening(id, monotonic()),
                    _ => Progress.Working(monotonic()),
                },
            }, InputMode.Running)
        },
        None() => next,
    };
}

flow save_draft<S ~ WorkbenchStore>(state: Session, store: S, session: string) -> Session {
    let draft = state.message_draft.unwrap_or(state.draft);
    if draft == state.saved_draft { return state; }
    store.save(session, draft);
    return state { saved_draft = draft };
}

flow graph_scroll(state: Session, step: i32) -> Session {
    let limit = state.dashboard.nodes.len() - 1;
    let current = state.dashboard.nodes.iter().position(node => node.id == state.desk.graph_node).unwrap_or(0);
    let next = if step < 0 {
        let distance = usize { bits = (-step).bits };
        if distance < current { current - distance } else { 0 }
    } else { std.math.min(limit, current + usize { bits = step.bits }) };
    return state { desk = state.desk { graph_node = state.dashboard.nodes.get(next).unwrap().id } };
}

flow visible_desk(state: Session) -> Desk {
    return if state.input == InputMode.Reply || state.input == InputMode.Ended {
        state.desk { pane = Pane.Activity }
    } else {
        match state.presented { Some(turns) => state.desk { turns }, None() => state.desk }
    };
}

flow render(state: Session, size: Size, label: string, colors: Palette, cache: TranscriptCache, layout: ComposerLayout, background: Frame, prepared: Option<Frame> = None(), mounted: Option<Frame> = None()) -> Frame {
    return nomo.adapters.tui.view.conversation(
        state.dashboard,
        visible_desk(state),
        size,
        state.lines,
        state.partial,
        state.draft.left,
        state.draft.right,
        label,
        state.scroll,
        colors,
        Some(cache),
        state.completion, layout, Some(background),
        state.input == InputMode.Starting || match state.progress { Progress.Opening(_, _) => true, _ => false }, prepared, mounted
    );
}

effect InterfaceLifetime {
    action close(state: Session) -> Session;
}

// Keep wheel reports aimed at the growing composer in its own input path.
flow transcript_wheel(event: TerminalEvent, size: Size, layout: ComposerLayout) -> Option<i32> {
    return match event {
        TerminalEvent.Mouse(mouse) => if layout.contains(size, mouse.column + 1, mouse.row + 1) { None() }
            else { nomo.adapters.tui.terminal.wheel(mouse.kind) },
        _ => None(),
    };
}

flow wheel_offset(offset: usize, rows: i32) -> usize {
    if rows < 0 { return offset + 3; }
    if rows > 0 { return if offset > 3 { offset - 3 } else { 0 }; }
    return offset;
}

flow review(terminal: TerminalSession, lines: Array<string>, size: Size, colors: Palette) -> bool {
    var dimensions = size;
    var rows = nomo.adapters.tui.view.approval_rows(lines, size);
    var first: usize = 0;
    var redraw = true;
    while true {
        let capacity = if dimensions.rows > 10 { dimensions.rows - 9 } else { 1 };
        if redraw {
            std.terminal.write(terminal, nomo.adapters.tui.view.approval_panel(rows, first, capacity, dimensions, colors));
            std.terminal.flush(terminal);
            if first + capacity >= rows.len() { return true; }
            redraw = false;
        }
        match std.terminal.read_event(terminal) {
            Some(TerminalEvent.Key(key)) => {
                if key.kind == KeyKind.Release { continue; }
                if key.modifiers.contains(KeyModifier.Ctrl) && (key.code == KeyCode.Char('c') || key.code == KeyCode.Char('q')) { return false; }
                let next = match key.code {
                    KeyCode.Escape => rows.len() - capacity,
                    KeyCode.Enter => std.math.min(first + capacity, rows.len() - capacity),
                    KeyCode.PageDown => std.math.min(first + capacity, rows.len() - capacity),
                    KeyCode.PageUp => if first > capacity { first - capacity } else { 0 },
                    _ => first,
                };
                redraw = next != first;
                first = next;
            },
            Some(TerminalEvent.Resize(value)) => {
                let resized = Size { columns = value.cols, rows = value.rows };
                if dimensions != resized {
                    dimensions = resized;
                    rows = nomo.adapters.tui.view.approval_rows(lines, dimensions);
                    first = 0;
                    redraw = true;
                }
            },
            _ => (),
        }
    }
    return false;
}

// Only one writer owns the selected-session key. Rapid navigation replaces
// the pending value while the previous durable write is in flight.
agent SessionSelectionWriter = { pending: Option<string>, busy: bool };
impl SessionSelectionWriter {
    flow offer(var self, id: string) -> bool {
        self.pending = Some(id);
        if self.busy { return false; }
        self.busy = true;
        return true;
    }

    flow take(var self) -> Option<string> {
        let next = self.pending;
        self.pending = None();
        if next == None() { self.busy = false; }
        return next;
    }

}

alias SelectionTask = std.task.Task<unit, ![Memory, Error<StorageError>]>;
flow settle(task: Option<SelectionTask>) -> unit {
    match task { Some(writer) => std.task.await(writer), None() => () }
}

flow persist_selection<R ~ ConversationCatalog>(writer: SessionSelectionWriter, history: R, project: string) -> unit {
    while true {
        match writer.take() {
            Some(id) => { history.select(project, id); },
            None() => { return; },
        }
    }
}

flow interact<R ~ ConversationReader + TranscriptReader + ConversationCatalog, S ~ WorkbenchStore, F ~ ProjectFileSource>(initial: Session, ui: Signal, read_input: (InputReader, TerminalSession) -> unit ![Terminal.read_event, Error<std.terminal.TerminalError>, Error<BudgetExceeded>], history: R, store: S, files: F, launch: WorkerTask<unit>, read_earlier: ReadEarlier, selection_write: (Option<string>) -> unit ![Async, Memory, Error<StorageError>], scenes: AgentScenes, prepare_scene: (GraphRender) -> unit ![Clock, Console, Error<std.io.IOError>], prepare_layout: (LayoutJob, string) -> unit ![Async, Clock, Console, Error<std.io.IOError>], default_model: string, first_override: bool, launcher_screen: bool, trace_ui: bool, transfer: Option<ModelTransfer>) -> Session {
    var terminal = nomo.adapters.tui.terminal.open(launcher_screen);
    var reader = nomo.adapters.tui.terminal.input_reader(ui);
    read_input(reader, terminal);
    let dimensions = std.terminal.size(terminal);
    var opened = true;
    var selection = Selection.empty();
    var theme = AutoTheme.open(terminal);
    var colors = palette(theme.appearance);
    var state = initial;
    var parked: Array<Session> = [];
    var recent: Array<Session> = [];
    var first_frame = true;
    let queues: Array<ScheduledQueue> = match transfer { Some(route) => route.queues, None() => [] };
    var restore_background = !queues.is_empty();
    let project = initial.dashboard.project;
    var active_session = "";
    var after_paint: Option<Request> = None();
    var size = Size {
        columns = dimensions.cols,
        rows = dimensions.rows
    };
    if trace_ui {
        timing("ui.open", "", " cols=" + std.text.from_usize(size.columns) + " rows=" + std.text.from_usize(size.rows));
    }
    initial.channel.set_view(nomo.adapters.tui.view.HistoryView { size, colors, utc_offset = initial.desk.utc_offset });
    var tick: usize = 0;
    var last_motion = monotonic();
    let terminal_defaults = std.terminal.DefaultTerminalOptions;
    let input_batch_limit = terminal_defaults.max_pending_events;
    var scrolling = false;
    var continue_scroll = false;
    var continue_layout = false;
    var edits = DraftEdits.empty();
    var clipboard_text: Option<string> = None();
    var clipboard = ClipboardWriter.new();
    var measured = state.draft;
    var layout = ComposerLayout.measure(measured.left, measured.right, size);
    var measured_size = size;
    var transcript_cache = TranscriptCache.empty().project(visible_desk(state), size, state.scroll, state.lines, state.partial, colors, layout.height);
    var display_cache = transcript_cache;
    var display_session = "";
    var activity_cache = TranscriptCache.empty();
    var background = nomo.adapters.tui.view.shell_background(initial.dashboard, size, colors);
    var background_size = size;
    var background_ink = colors.ink;
    let opening = render(state, size, status(state, tick, last_motion), colors, transcript_cache, layout, background);
    var screen = Screen.new(opening);
    if transfer == None() {
        std.terminal.write(terminal, opening.ansi);
        std.terminal.flush(terminal);
    }
    launch(SessionStart.Initial, initial.channel);
    var scene: Option<Scene> = None();
    var graph_key: Option<GraphKey> = None();
    var warmed: Option<GraphKey> = None();
    var chrome: Option<nomo.adapters.tui.view.ConversationChrome> = None();
    var pages: Array<SavedPage> = [];
    var deferred_redraw = false;
    var idle_input = true;
    var painted_phase = "";
    var context_key: Option<(string, Option<nomo.application.conversation.ports.RequestContext>, Option<(string, usize)>)> = None();
    var context_label = "";
    var after_open: Option<SessionStart> = None();
    var titles: Map<string, string> = Map.new();
    while true {
        if trace_ui { timing("ui.dispatch", state.desk.session); }
        let displayed_session = state.desk.session;
        let previous_input = state.input;
        var redraw = deferred_redraw;
        var remember_selection = false;
        deferred_redraw = false;
        // Only the terminal owner can acknowledge an approval. If a background
        // worker needs input, restore its conversation before lending the TTY.
        var focus: Option<usize> = None();
        var watching: Array<Session> = [];
        for other in parked {
            if other.sendable == 0 && idle_session(other) {
                if recent.length >= RecentSessionLimit - 1 { recent = recent.iter().skip(1).collect(); }
                recent = recent.push(other);
                continue;
            }
            start_pending(other.channel, launch);
            let updates = other.channel.drain();
            let next_titles = updated_titles(titles, updates);
            if titles != next_titles {
                titles = next_titles;
                state = with_titles(state, titles);
                redraw = true;
            }
            var updated = if updates.is_empty() { other } else { with_titles(events(other, updates), titles) };
            if updated.sendable > 0 && updated.input == InputMode.Prompt && updated.desk.models.iter().any(model => model == updated.desk.model) && updated.desk.unresolved.is_empty() {
                let (sent, request) = dequeue(updated);
                updated = sent;
                store.save_queue(updated.desk.session, updated.desk.queued);
                match request { Some(value) => submit(updated, value, launch), None() => () }
            }
            if state.desk.session != "" && updates.iter().any(event => match event { Event.Workspace(frame, _) => frame.reset, _ => false }) {
                selection_write(None());
                history.select(project, state.desk.session);
            }
            if focus == None() && (updated.channel.needs_terminal() || updated.input == InputMode.Reply) { focus = Some(watching.length); }
            watching = watching.push(updated);
        }
        parked = watching;
        if opened && state.input != InputMode.Starting && state.desk.session != ""
            && !state.channel.needs_terminal() && state.input != InputMode.Reply
            && !match state.progress { Progress.Opening(_, _) => true, _ => false } {
            match focus {
                Some(index) => {
                    let other = parked.get(index).unwrap();
                    state = save_draft(state, store, state.desk.session);
                    parked = parked.set(index, leaving_session(state, transcript_cache));
                    state = other { desk = other.desk { sessions = state.desk.sessions } };
                    active_session = state.desk.session;
                    selection_write(None());
                    history.select(project, active_session);
                    std.io.eprintln("NOMO_TUI_SESSION " + active_session);
                    selection = Selection.empty();
                    edits = DraftEdits.empty();
                    clipboard_text = None();
                    redraw = true;
                },
                None() => (),
            }
        }
        // A worker queues its exact preview before requesting the terminal.
        // Observe the request first so the following drain includes that preview.
        start_pending(state.channel, launch);
        let handoff = state.channel.needs_terminal();
        let incoming = state.channel.drain();
        if trace_ui && incoming.iter().any(event => match event { Event.Receiving(_, _, _) => true, _ => false }) {
            timing("ui.reply.received", state.desk.session);
        }
        titles = updated_titles(titles, incoming);
        let (updated, transcript_update, repaint) = receive_updates(state, incoming, titles, size);
        var update_body = transcript_update;
        state = updated;
        redraw = redraw || repaint;
        state = state { other_busy = parked.iter().any(item => item.input != InputMode.Prompt && item.input != InputMode.Ended) };
        if state.input != previous_input && (state.input == InputMode.Reply || previous_input == InputMode.Reply) {
            edits = DraftEdits.empty();
            clipboard_text = None();
        }
        if state.input == InputMode.Running {
            state = state { tool_progress = state.channel.latest().progress() };
        }
        for event in incoming {
            match event {
                Event.Workspace(frame, _) => {
                    if frame.reset && frame.session != active_session {
                        let first = first_frame;
                        first_frame = false;
                        if active_session != "" { state = save_draft(state, store, active_session); }
                        let id = frame.session;
                        let service = state.desk.service;
                        let (saved, model, queued) = std.task.join((
                            () => store.load(id),
                            () => if first && first_override { initial.desk.model } else { store.model(id, service).unwrap_or(default_model) },
                            () => store.queued(id)
                        ));
                        let empty = Draft { left = "", right = "" };
                        let draft = saved.unwrap_or(if first { initial.draft } else { empty });
                        active_session = frame.session;
                        edits = DraftEdits.empty();
                        clipboard_text = None();
                        std.io.eprintln("NOMO_TUI_SESSION " + active_session);
                        let pane = if first { transfer.map(route => route.pane).unwrap_or(state.desk.pane) } else { state.desk.pane };
                        let scroll = if first { transfer.map(route => route.scroll).unwrap_or(state.scroll) } else { state.scroll };
                        let count = if first { restore_queue(queued, active_session, model, queues) } else { 0 };
                        state = state { draft, saved_draft = saved.unwrap_or(empty), scroll, sendable = count, message_draft = None(), recall = None(), completion = 0,
                            desk = state.desk { model, pane, queued, queue_paused = count == 0 && !queued.is_empty() } };
                    }
                },
                _ => (),
            }
        }
        if transfer != None() && (first_frame || state.input == InputMode.Starting) && state.exit == None() {
            ui.wait();
            continue;
        }
        if restore_background && !first_frame {
            restore_background = false;
            for queue in queues {
                if queue.session != state.desk.session && state.desk.sessions.iter().any(item => item.id == queue.session) {
                    let queued = store.queued(queue.session);
                    let count = restore_queue(queued, queue.session, queue.model, queues);
                    if count > 0 {
                        let channel = nomo.adapters.tui.mailbox.open(ui, Some(nomo.adapters.tui.view.HistoryView { size, colors, utc_offset = initial.desk.utc_offset }));
                        let desk = TranscriptCache.empty().opening(initial.desk { sessions = state.desk.sessions }, queue.session);
                        let draft = store.load(queue.session).unwrap_or(Draft { left = "", right = "" });
                        parked = parked.push(initial { channel, draft, saved_draft = draft, sendable = count, desk = desk { model = queue.model, queued } });
                        launch(SessionStart.Existing(queue.session), channel);
                    }
                }
            }
        }
        if state.restart != None() && state.exit == None() {
            state = state { input = InputMode.Running };
        }
        if state.desk.session != displayed_session {
            transcript_cache = state.prepared_history.unwrap_or(TranscriptCache.empty());
        }
        if state.exit != None() { break; }
        if state.restart != None() {
            ui.wait();
            continue;
        }
        if handoff && opened {
            nomo.adapters.tui.terminal.stop_reader(reader, ui);
            if redraw || displayed_session != state.desk.session {
                if visible_desk(state).pane == Pane.Graph && state.desk.picker == Picker.Closed {
                    let current = compose(state.dashboard, state.desk, size, state.desk.graph_node, colors, true, Some(background));
                    screen = Screen.new(current.background.over(animate(current, tick)));
                } else {
                    layout = ComposerLayout.measure(state.draft.left, state.draft.right, size);
                    transcript_cache = transcript_cache.project(visible_desk(state), size, state.scroll, state.lines, state.partial, colors, layout.height, true);
                    screen = Screen.new(render(state, size, status(state, tick, last_motion), colors, transcript_cache, layout, background));
                }
                std.terminal.write(terminal, screen.base.ansi);
            }
            selection = Selection.empty();
            state = save_draft(state, store, active_session);
            let proceed = match state.channel.file_preview() {
                Some(file) => review_file(terminal, file, size, colors),
                None() => {
                    var lines = state.lines.iter().skip(state.preview_start).collect();
                    if state.partial != "" { lines = lines.push(state.partial); }
                    review(terminal, lines, size, colors)
                },
            };
            if !proceed || !nomo.adapters.tui.terminal.release_for_approval(terminal) {
                std.io.eprintln("NOMO_TUI_QUIT");
                state = state { exit = Some(0) };
                break;
            }
            opened = false;
            state = state { preview_start = state.lines.len() };
            acknowledge(state.channel, true);
        } else if !handoff && !opened {
            terminal = nomo.adapters.tui.terminal.open(launcher_screen);
            reader = nomo.adapters.tui.terminal.input_reader(ui);
            read_input(reader, terminal);
            opened = true;
            // Same display. A fresh color query could answer on the next Host approval line.
            redraw = true;
            chrome = None();
            acknowledge(state.channel, false);
        }
        if !opened {
            // The Host owns stdin. Leave the idle workbench asleep, but keep
            // servicing worker events and conversations with outstanding work.
            ui.wait();
            continue;
        }

        let before = state;
        if state.sendable > 0 && state.input == InputMode.Prompt && state.desk.picker == Picker.Closed
            && state.desk.unresolved.is_empty() && state.desk.models.iter().any(model => model == state.desk.model) {
            let (sent, request) = dequeue(state);
            state = sent;
            after_paint = request;
            redraw = true;
        }
        // Move the model only after the old Host's turns and terminal approvals have settled.
        if state.input == InputMode.Prompt && state.desk.picker == Picker.Closed
            && (state.sendable > 0 || parked.iter().any(other => other.sendable > 0))
            && parked.iter().all(other => other.input == InputMode.Prompt || other.input == InputMode.Ended) {
            let queues = parked.push(state).iter().filter(item => item.input == InputMode.Prompt && item.desk.unresolved.is_empty()).filter_map(scheduled).collect();
            match queues.iter().find(queue => !initial.desk.models.iter().any(model => model == queue.model)) {
                Some(next) => {
                    let route = ModelTransfer { session = state.desk.session, service = state.desk.service, model = next.model, pane = state.desk.pane, scroll = state.scroll, queues };
                    state = observed(state { restart = Some(route) }, InputMode.Running);
                    submit_request(state.channel, Request.Quit);
                    redraw = true;
                },
                None() => (),
            }
        }
        if trace_ui && after_paint == None() && state.restart == None() { timing("ui.poll", state.desk.session); }
        let graph_motion = state.desk.pane == Pane.Graph && state.desk.picker == Picker.Closed
            && scene.map(value => value.animated()).unwrap_or(false);
        // A worker can publish while the preceding frame is being prepared.
        let animating = state.desk.picker == Picker.Closed
            && (graph_motion || state.input == InputMode.Running || state.input == InputMode.Starting || state.other_busy);
        let immediate = redraw || continue_scroll || clipboard.busy() || !incoming.is_empty()
            || (continue_layout && !transcript_cache.waiting()) || state.channel.updates_ready()
            || parked.iter().any(other => other.channel.updates_ready());
        var event: Option<TerminalEvent> = None();
        if after_paint == None() && state.restart == None() {
            match reader.next(!immediate) {
                InputSlot.Ready(key) => { event = Some(key); },
                InputSlot.Idle => { event = std.terminal.read_event(terminal, Some(Duration.from_millis(0))); },
                InputSlot.Pending => if !immediate {
                    if animating {
                        let interval = if state.desk.pane == Pane.Graph { 80 } else { 160 };
                        let elapsed_ms = monotonic().since(last_motion).unwrap().millis;
                        if elapsed_ms < interval {
                            let delay = Duration.from_millis(interval - elapsed_ms);
                            std.task.race<unit, std.runtime.time.TimeError>([() => ui.wait(), () => sleep(delay)]);
                        }
                    } else { ui.wait(); }
                    event = reader.take();
                } else { () },
            }
        }
        if state.input == InputMode.Running && state.desk.pane == Pane.Chat && state.desk.picker == Picker.Closed {
            let chunks = state.channel.frame_text();
            if !chunks.is_empty() {
                let (streamed, body, full) = receive_updates(state, chunks, titles, size);
                state = streamed;
                update_body = update_body || body;
                redraw = redraw || full;
            }
        }
        // Use the same instant for the spinner and elapsed-time labels. An
        // available input event can be painted with the last animation frame.
        let idle_animation = event == None() && animating;
        let frame_time = if idle_animation { monotonic() } else { last_motion };
        let motion = idle_animation && frame_time.since(last_motion).unwrap().millis >= (if state.desk.pane == Pane.Graph { 80 } else { 160 });
        if motion { last_motion = frame_time; tick = tick + 1; }
        if event == None() && state.input == InputMode.Prompt && !state.other_busy && after_paint == None() {
            theme = theme.timeout(terminal);
        }
        var edit = false;
        var batch_limit = input_batch_limit;
        var input_count: usize = 0;
        while event != None() {
            var current = event.unwrap();
            if trace_ui {
                let stage = match current {
                    TerminalEvent.Mouse(mouse) => match nomo.adapters.tui.terminal.wheel(mouse.kind) {
                        Some(rows) => if rows < 0 { "input.scroll-up" } else if rows > 0 { "input.scroll-down" } else { "" },
                        None() => if mouse.kind == std.terminal.MouseKind.Down { "input.press" } else { "" },
                    },
                    TerminalEvent.Key(key) => if key.kind == KeyKind.Release { "" }
                        else if key.code == KeyCode.Enter { "input.enter" }
                        else if key.modifiers.contains(KeyModifier.Ctrl) && key.code == KeyCode.Char('q') { "input.quit" }
                        else if key.modifiers.contains(KeyModifier.Ctrl) && key.code == KeyCode.Char('c') { "input.interrupt" }
                        else { "input.key" },
                    TerminalEvent.Resize(_) => "input.resize",
                    _ => "",
                };
                if stage != "" { timing(stage, state.desk.session); }
            }
            input_count = input_count + 1;
            // Keep one next event, not a growing array. Stop fetching at the
            // frame boundary; the Host retains further input under backpressure.
            batch_limit = nomo.adapters.tui.terminal.frame_limit(current, scrolling, batch_limit);
            if batch_limit < input_batch_limit { scrolling = true; }
            // A zero-timeout Host read can still yield to a busy model worker.
            // Echo a fresh keystroke before looking ahead for a typing burst.
            let paint_key = match current {
                TerminalEvent.Key(key) => key.kind != KeyKind.Release && (key.code == KeyCode.Enter
                    || (idle_input && state.input == InputMode.Running && match key.code {
                        KeyCode.Char(_) => key.modifiers.is_empty(),
                        KeyCode.Backspace => true,
                        _ => false,
                    })),
                _ => false,
            };
            event = if !paint_key && input_count < batch_limit {
                std.terminal.read_event(terminal, Some(Duration { millis = 0 }))
            } else { None() };
            if state.desk.picker == Picker.Closed && state.desk.pane != Pane.Graph && selection.accepts_scroll() {
                match transcript_wheel(current, size, layout) {
                    Some(rows) => {
                        var offset = wheel_offset(state.scroll, rows);
                        // Fold adjacent body scrolls in input order, including a reversal at the bottom.
                        // Leave the first click, key or composer event for its own handler.
                        while event != None() {
                            match transcript_wheel(event.unwrap(), size, layout) {
                                Some(delta) => { offset = wheel_offset(offset, delta); },
                                None() => { break; },
                            }
                            input_count = input_count + 1;
                            event = if input_count < batch_limit {
                                std.terminal.read_event(terminal, Some(Duration { millis = 0 }))
                            } else { None() };
                        }
                        state = state { scroll = offset };
                        continue;
                    },
                    None() => (),
                }
            }
            match current {
                TerminalEvent.Key(key) => {
                    if key.kind != KeyKind.Release && key.code == KeyCode.Char('v') && key.modifiers.contains(KeyModifier.Ctrl)
                        && state.desk.picker == Picker.Closed && state.desk.pane != Pane.Graph && clipboard_text != None() {
                        current = TerminalEvent.Paste(clipboard_text.unwrap());
                    }
                },
                _ => (),
            }
            let draft_surface = match current {
                TerminalEvent.Mouse(mouse) => if (mouse.kind == std.terminal.MouseKind.Down || mouse.kind == std.terminal.MouseKind.Up) && state.desk.picker == Picker.Closed
                    && state.desk.pane != Pane.Graph && measured == state.draft && measured_size == size {
                        Some(DraftSurface { left = measured.left, right = measured.right, layout })
                    }
                    else { None() },
                _ => None(),
            };
            let input = selection.input(terminal, current, event, size, screen, draft_surface);
            selection = input.state;
            redraw = redraw || input.redraw;
            if input.copied != None() {
                clipboard_text = input.copied;
                clipboard = clipboard.request(input.copied.unwrap());
            }
            match input.cut {
                Some(slice) => {
                    if slice.text != "" && state.draft.left + state.draft.right == slice.prefix + slice.text + slice.suffix {
                        clipboard_text = Some(slice.text);
                        clipboard = clipboard.request(slice.text);
                        edits = edits.record(state.draft, EditGroup.Separate);
                        state = state { draft = Draft { left = slice.prefix, right = slice.suffix }, recall = None(), completion = 0 };
                        edit = true;
                    }
                },
                None() => (),
            }
            if input.consumed { continue; }
            match current {
                TerminalEvent.Focus(active) => {
                    if active && !animating { theme.refresh(terminal); }
                },
                TerminalEvent.Unknown(data) => {
                    let next = theme.observe(data);
                    if next.appearance != theme.appearance {
                        theme = next;
                        colors = palette(theme.appearance);
                        redraw = true;
                    }
                },
                TerminalEvent.Resize(value) => {
                    if trace_ui { timing("ui.resize", state.desk.session, " cols=" + std.text.from_usize(value.cols) + " rows=" + std.text.from_usize(value.rows)); }
                    redraw = true;
                    size = Size {
                        columns = value.cols,
                        rows = value.rows
                    };

                },
                TerminalEvent.Paste(value) => {
                    let text = replace(replace(value, "\r\n", "\n"), "\r", "\n");
                    if (state.desk.picker == Picker.Folder || state.desk.picker == Picker.ModelName || state.desk.picker == Picker.Models || state.desk.picker == Picker.Files || state.desk.picker == Picker.Rename) && single_line(text) {
                        state = state { desk = state.desk { path = state.desk.path + text, cursor = 0 } };
                    } else if state.desk.picker == Picker.Closed {
                        let base = if edits.selected { Draft { left = "", right = "" } } else {
                            match input.paste_over {
                                Some(slice) => if state.draft.left + state.draft.right == slice.prefix + slice.text + slice.suffix {
                                    Draft { left = slice.prefix, right = slice.suffix }
                                } else { state.draft },
                                None() => state.draft,
                            }
                        };
                        edits = edits.record(state.draft, EditGroup.Separate);
                        state = state {
                            desk = state.desk { pane = if state.desk.pane == Pane.Graph { Pane.Chat } else { state.desk.pane } },
                            draft = base { left = base.left + text }, recall = None(), completion = 0
                        };
                    }
                },
                TerminalEvent.Mouse(mouse) => {
                    let x = mouse.column + 1;
                    let y = mouse.row + 1;
                    match nomo.adapters.tui.terminal.wheel(mouse.kind) {
                        Some(rows) => {
                            if state.desk.picker != Picker.Closed {
                                let (desk, action) = navigate(state.desk, if rows < 0 { KeyCode.Up } else { KeyCode.Down }, false, state.input == InputMode.Prompt);
                                state = dispatch(state, desk, action, store, files, history);
                            } else if visible_desk(state).pane == Pane.Graph {
                                state = graph_scroll(state, rows);
                                redraw = true;
                            } else if layout.contains(size, x, y) {
                                if rows != 0 { layout = layout.scroll(rows < 0); edit = true; }
                            } else { state = state { scroll = wheel_offset(state.scroll, rows) }; }
                            continue;
                        },
                        None() => {
                            if !input.click { continue; }
                            if visible_desk(state).pane == Pane.Graph && state.desk.picker == Picker.Closed {
                                match scene.and_then(current => nomo.adapters.tui.view.agent_at(current, state.dashboard, size, x, y)) {
                                    Some(id) => { state = state { desk = state.desk { graph_node = id } }; redraw = true; continue; },
                                    None() => (),
                                }
                            }
                            let (desk, action) = nomo.adapters.tui.view.point(state.desk, size, x, y, state.input == InputMode.Prompt, layout.height, browsing_allowed(state));
                            state = dispatch(state, desk, action, store, files, history);
                        },
                    }
                },
                TerminalEvent.Key(key) => {
                    if key.kind == KeyKind.Release {
                        continue;
                    }
                    let ctrl = key.modifiers.contains(KeyModifier.Ctrl);
                    let command = ctrl || key.modifiers.contains(KeyModifier.Super);
                    if state.desk.picker == Picker.Closed && state.desk.pane != Pane.Graph {
                        if command && key.code == KeyCode.Char('a') {
                            edits = edits { selected = state.draft.left != "" || state.draft.right != "", group = EditGroup.Separate };
                            edit = true;
                            continue;
                        }
                        if command && edits.selected && (key.code == KeyCode.Char('c') || key.code == KeyCode.Char('x')) {
                            let text = state.draft.left + state.draft.right;
                            clipboard_text = Some(text);
                            clipboard = clipboard.request(text);
                            if key.code == KeyCode.Char('x') {
                                edits = edits.record(state.draft, EditGroup.Separate);
                                state = state { draft = Draft { left = "", right = "" }, recall = None(), completion = 0 };
                            }
                            edit = true;
                            continue;
                        }
                        if command && (key.code == KeyCode.Char('z') || key.code == KeyCode.Char('Z') || key.code == KeyCode.Char('y')) {
                            let redo = key.code != KeyCode.Char('z') || key.modifiers.contains(KeyModifier.Shift);
                            let (next, draft) = edits.restore(state.draft, redo);
                            edits = next;
                            state = state { draft, recall = None(), completion = 0 };
                            edit = true;
                            continue;
                        }
                        if edits.selected && key.code == KeyCode.Escape {
                            edits = edits { selected = false };
                            edit = true;
                            continue;
                        }
                    }
                    if !ctrl && state.desk.picker == Picker.Closed && visible_desk(state).pane == Pane.Graph {
                        let step: i32 = match key.code {
                            KeyCode.Down => 1, KeyCode.Up => -1,
                            KeyCode.PageDown => 5, KeyCode.PageUp => -5, _ => 0,
                        };
                        if step != 0 { state = graph_scroll(state, step); redraw = true; continue; }
                    }
                    let draft_before_key = state.draft;
                    if state.desk.picker == Picker.Closed && state.desk.pane != Pane.Graph && state.input == InputMode.Prompt
                        && ((ctrl && key.code == KeyCode.Char('f')) || (key.code == KeyCode.Tab && mention_fragment(state.draft.left) != None())) {
                        let query = mention_fragment(state.draft.left).unwrap_or("");
                        let (dir, name) = std.text.rsplit_once(query, "/").unwrap_or((".", query));
                        if match std.fs.path<ProjectRoot>(dir) { Ok(_) => true, Err(_) => false } {
                            state = state { desk = browse_files(state.desk, files, dir, name) };
                        }
                        edit = true;
                        continue;
                    }
                    if !ctrl && (key.code == KeyCode.PageUp || key.code == KeyCode.PageDown)
                        && state.desk.picker == Picker.Closed && visible_desk(state).pane != Pane.Graph && layout.rows.len() > layout.height {
                        layout = layout.scroll(key.code == KeyCode.PageUp, layout.height - 1);
                        edit = true;
                        continue;
                    }
                    if !ctrl && key.code == KeyCode.Up && state.desk.picker == Picker.Closed && state.desk.pane != Pane.Graph
                        && (state.input == InputMode.Prompt || state.input == InputMode.Running)
                        && state.draft.left == "" && state.draft.right == "" && !state.desk.queued.is_empty() {
                        edits = edits.record(state.draft, EditGroup.Separate);
                        let count = if state.sendable == 0 { 0 } else { state.sendable - 1 };
                        state = state { sendable = count, draft = Draft { left = state.desk.queued.get(0).unwrap(), right = "" },
                            desk = state.desk { queued = state.desk.queued.iter().skip(1).collect(), queue_paused = count == 0 } };
                        edit = true;
                        continue;
                    }
                    if state.input == InputMode.Prompt && state.desk.picker == Picker.Closed && state.desk.pane != Pane.Graph && !ctrl {
                        if key.code == KeyCode.Up || key.code == KeyCode.Down || key.code == KeyCode.Tab || key.code == KeyCode.Enter {
                            let matches = nomo.adapters.tui.workspace.completions(state.draft.left, state.draft.right);
                            if !matches.is_empty() {
                                let index = state.completion % matches.len();
                                let name = matches.get(index).unwrap();
                                if key.code == KeyCode.Up || key.code == KeyCode.Down {
                                    let step = if key.code == KeyCode.Up { matches.len() - 1 } else { 1 };
                                    state = state { completion = (index + step) % matches.len() };
                                    edit = true;
                                    continue;
                                }
                                if key.code == KeyCode.Tab || (key.code == KeyCode.Enter && state.draft.left != name && !key.modifiers.contains(KeyModifier.Shift)) {
                                    edits = edits.record(state.draft, EditGroup.Separate);
                                    state = state { draft = Draft { left = name + " ", right = "" }, completion = 0, recall = None() };
                                    edit = true;
                                    continue;
                                }
                            }
                            if key.code == KeyCode.Up || key.code == KeyCode.Down {
                                let recalled = recall(state, history, key.code == KeyCode.Up);
                                if recalled.draft != state.draft { edits = edits.record(state.draft, EditGroup.Separate); }
                                state = recalled;
                                edit = true;
                                continue;
                            }
                        }
                    }
                    if state.recall != None() { state = state { recall = None() }; }
                    if state.completion != 0 { state = state { completion = 0 }; }
                    if (key.code == KeyCode.Escape || (ctrl && key.code == KeyCode.Char('c')))
                        && state.desk.picker == Picker.Closed && state.input == InputMode.Running
                        && match state.progress { Progress.Thinking(_) => true, _ => false } {
                        let turn = state.channel.latest();
                        turn.set(true);
                        turn.peers().stop_requested(turn.number());
                        state = state { sendable = 0, progress = Progress.Stopping, desk = state.desk { queue_paused = true } };
                        redraw = true;
                    } else if ctrl && key.code == KeyCode.Char('c') && (state.input == InputMode.Prompt)
                        && (state.draft.left != "" || state.draft.right != "") {
                        state = state { draft = Draft { left = "", right = "" } };
                    } else if ctrl && (key.code == KeyCode.Char('q') || (key.code == KeyCode.Char('c'))) {
                        std.io.eprintln("NOMO_TUI_QUIT");
                        if state.input == InputMode.Prompt {
                            submit_request(state.channel, Request.Quit);
                            state = observed(state, InputMode.Running);
                        } else {
                            state = state { exit = Some(0) };
                        }
                    } else {
                        let (desk, action) = navigate(state.desk, key.code, ctrl, state.input == InputMode.Prompt, browsing_allowed(state));
                        state = dispatch(state, desk, action, store, files, history);
                        if action != Action.Pass {
                            edit = true;
                        } else if ctrl && key.code == KeyCode.Char('u') {
                            state = state {
                                draft = Draft {
                                    left = "",
                                    right = ""
                                }
                            };
                        } else {
                            let replaces = match key.code {
                                KeyCode.Char(_) => !command, KeyCode.Delete => true, KeyCode.Backspace => true,
                                KeyCode.Enter => key.modifiers.contains(KeyModifier.Shift), _ => false,
                            };
                            if edits.selected && replaces { state = state { draft = Draft { left = "", right = "" } }; }
                            match key.code {
                                KeyCode.Enter => {
                                    if state.exit != None() {
                                        break;
                                    }
                                    if key.modifiers.contains(KeyModifier.Shift) {
                                        state = state {
                                            draft = state.draft {
                                                left = state.draft.left + "\n"
                                            }
                                        };
                                    } else if (state.input == InputMode.Prompt || browsing_allowed(state)) && std.text.trim(state.draft.left + state.draft.right) == "/context" {
                                        let summary = context_summary(state, true);
                                        state = notice(state { draft = Draft { left = "", right = "" }, recall = None(), completion = 0 }, summary);
                                        edits = DraftEdits.empty();
                                        redraw = true;
                                    } else if (state.input == InputMode.Prompt || browsing_allowed(state)) && copy_command(state.draft) {
                                        let reply = latest_reply(visible_desk(state));
                                        state = state { draft = Draft { left = "", right = "" }, completion = 0, recall = None() };
                                        edits = DraftEdits.empty();
                                        match reply {
                                            Some(source) => {
                                                clipboard_text = Some(source);
                                                clipboard = clipboard.request(source);
                                                state = state { lines = state.lines.push("Copied the last reply as Markdown.") };
                                            },
                                            None() => { state = notice(state, "There is no assistant reply to copy."); },
                                        }
                                        edit = true;
                                    } else {
                                        let (sent, request) = send(state);

                                        if sent.draft != state.draft || request != None() { edits = DraftEdits.empty(); }
                                        state = sent { preview_start = if request != None() || state.input == InputMode.Reply { state.lines.len() } else { state.preview_start } };
                                        if request != None() {
                                            after_paint = request;
                                            if match request { Some(Request.Ask(_)) => true, _ => false } {
                                                // Acknowledge on the current composer before laying out the transcript.
                                                let progress = nomo.adapters.tui.view.progress(state.desk, size, status(state, tick, last_motion), colors, layout.height);
                                                screen = screen { status = progress };
                                                selection.present(terminal, progress.ansi, screen, input_cursor(state, size, layout));
                                                std.terminal.flush(terminal);
                                            }
                                        }
                                    }
                                },
                                KeyCode.PageUp => {
                                    state = state {
                                        scroll = state.scroll + 10
                                    };
                                },
                                KeyCode.PageDown => {
                                    state = state {
                                        scroll = if state.scroll > 10 {
                                            state.scroll - 10
                                        } else {
                                            0
                                        }
                                    };
                                },
                                KeyCode.Backspace => {
                                    let (left, _) = previous(state.draft.left);
                                    state = state {
                                        draft = state.draft {
                                            left
                                        }
                                    };
                                },
                                KeyCode.Delete => {
                                    let (_, right) = following(state.draft.right);
                                    state = state {
                                        draft = state.draft {
                                            right
                                        }
                                    };
                                },
                                KeyCode.Left => {
                                    let (left, part) = previous(state.draft.left);
                                    state = state {
                                        draft = Draft {
                                            left,
                                            right = part + state.draft.right
                                        }
                                    };
                                },
                                KeyCode.Right => {
                                    let (part, right) = following(state.draft.right);
                                    state = state {
                                        draft = Draft {
                                            left = state.draft.left + part,
                                            right
                                        }
                                    };
                                },
                                KeyCode.Home => {
                                    state = state {
                                        draft = Draft {
                                            left = "",
                                            right = state.draft.left + state.draft.right
                                        }
                                    };
                                },
                                KeyCode.End => {
                                    state = state {
                                        draft = Draft {
                                            left = state.draft.left + state.draft.right,
                                            right = ""
                                        }
                                    };
                                },
                                KeyCode.Char(value) => {
                                    if !command {
                                        state = state {
                                            desk = state.desk { pane = if state.desk.pane == Pane.Graph { Pane.Chat } else { state.desk.pane } },
                                            draft = state.draft {
                                                left = state.draft.left + string {
                                                    scalars = [value]
                                                }
                                            }
                                        };
                                    }
                                },
                                _ => (),
                            }
                        }
                    }
                    let movement = key.code == KeyCode.Left || key.code == KeyCode.Right || key.code == KeyCode.Home || key.code == KeyCode.End;
                    if movement || state.desk.picker != Picker.Closed {
                        edits = edits { group = EditGroup.Separate, selected = false };
                    } else if state.draft != draft_before_key && (key.code != KeyCode.Enter || key.modifiers.contains(KeyModifier.Shift)) {
                        let group = match key.code {
                            KeyCode.Char(_) => if command { EditGroup.Separate } else { EditGroup.Typing },
                            KeyCode.Backspace => EditGroup.Erasing,
                            KeyCode.Delete => EditGroup.Erasing,
                            _ => EditGroup.Separate,
                        };
                        edits = edits.record(draft_before_key, group);
                    }
                },
                _ => (),
            }
            match state.visit {
                Some(destination) => {
                    let leaving = state.desk.session;
                    state = state { visit = None() };
                    let id = match destination { SessionStart.Existing(value) => value, _ => "" };
                    if trace_ui { timing("session.switch", id); }
                    state = save_draft(state, store, state.desk.session);
                    if before.desk.session != leaving || before.desk.queued != state.desk.queued {
                        store.save_queue(leaving, state.desk.queued);
                    }
                    var cached = recent.iter().find(item => id != "" && item.desk.session == id);
                    if cached != None() {
                        recent = recent.retain(item => item.desk.session != id);
                    } else if id != "" {
                        cached = parked.iter().find(item => item.desk.session == id);
                        if cached != None() { parked = parked.retain(item => item.desk.session != id); }
                    }
                    parked = parked.push(leaving_session(state, transcript_cache));
                    match cached {
                        Some(target) => {
                            state = target { desk = target.desk { sessions = state.desk.sessions, picker = Picker.Closed } };
                            active_session = id;
                            remember_selection = true;
                        },
                        None() => {
                            let channel = nomo.adapters.tui.mailbox.open(ui, Some(nomo.adapters.tui.view.HistoryView { size, colors, utc_offset = initial.desk.utc_offset }));
                            let catalog = initial.desk { sessions = state.desk.sessions, projects = state.desk.projects };
                            let desk = if id == "" { catalog } else { TranscriptCache.empty().opening(catalog, id) };
                            state = initial { channel, desk, draft = Draft { left = "", right = "" },
                                progress = Progress.Opening(id, monotonic()) };
                            active_session = "";
                            after_open = Some(destination);
                        },
                    }
                    selection = Selection.empty();
                    edits = DraftEdits.empty();
                    clipboard_text = None();
                    if state.desk.session != leaving {
                        transcript_cache = state.prepared_history.unwrap_or(TranscriptCache.empty());
                    }
                    redraw = true;
                },
                None() => (),
            }
            edit = true;
        }
        if state.desk.session == before.desk.session && state.desk.queued != before.desk.queued {
            store.save_queue(state.desk.session, state.desk.queued);
            redraw = true;
        }
        idle_input = input_count == 0;
        if input_count < batch_limit { scrolling = false; }
        let (after_input, held) = selection.finish_input(terminal);
        selection = after_input;
        if held && !remember_selection && after_open == None() && after_paint == None() && state.restart == None() {
            deferred_redraw = redraw || update_body || edit || state.scroll != before.scroll;
            continue;
        }
        match state.progress {
            Progress.Opening(id, _) => {
                if id != state.desk.session && state.input == InputMode.Running && state.desk.session == before.desk.session {
                    transcript_cache = TranscriptCache.empty();
                    state = state { desk = transcript_cache.opening(state.desk, id), scroll = 0 };
                }
            },
            _ => (),
        }
        if state.desk.session != before.desk.session { state = with_titles(state, titles); }
        if measured != state.draft || measured_size != size {
            let updated = ComposerLayout.measure(state.draft.left, state.draft.right, size);
            redraw = redraw || layout.height != updated.height;
            layout = updated;
            measured = state.draft;
            measured_size = size;
        }
        layout = layout { selected = edits.selected };
        let sending = match after_paint {
            Some(Request.Ask(text)) => {
                if trace_ui { timing("turn.submit", state.desk.session); }
                submit(state, Request.Ask(text), launch);
                after_paint = None();
                true
            },
            _ => false,
        };
        let echo = sending && !redraw && !before.desk.turns.is_empty() && before.desk.pane == Pane.Chat && before.desk.picker == Picker.Closed
            && size.columns >= 64 && size.rows >= 18;
        redraw = redraw || state.input != before.input
            || state.desk.pane != before.desk.pane || state.desk.picker != before.desk.picker
            || state.desk.cursor != before.desk.cursor
            || (state.desk.picker != Picker.Closed && (state.desk.path != before.desk.path || state.desk.directory != before.desk.directory));
        let running = parked.push(state).iter().filter(item => item.desk.session != "" && (item.input == InputMode.Running || item.input == InputMode.Reply)).map(item => item.desk.session).collect();
        redraw = redraw || state.desk.running != running;
        state = state { desk = state.desk { running } };
        let moved = state.scroll != before.scroll;
        let chat_cache = transcript_cache;
        let activity = visible_desk(state).pane == Pane.Activity;
        if activity { transcript_cache = activity_cache; }
        if !activity {
            match state.prepared_history {
                Some(prepared) => { transcript_cache = prepared; state = state { prepared_history = None() }; },
                None() => (),
            }
        }
        // A key or a cached scroll has its own immediately paintable frame.
        // Resume parsing and overscan on the following input poll.
        // An incoming reply can replace just the transcript in the same poll
        // as a keystroke. Echo the draft before starting either kind of layout.
        let editor_first = edit && !sending && state.draft != before.draft && state.desk.picker == Picker.Closed
            && visible_desk(state).pane == Pane.Chat && size == background_size
            && screen.base.surface.map(surface => surface.session == state.desk.session && surface.project == state.dashboard.project
                && surface.pane == Pane.Chat && surface.picker == Picker.Closed).unwrap_or(false);
        if editor_first {
            let editor = nomo.adapters.tui.view.editor(state.desk, size, state.draft.left, state.draft.right, status(state, tick, last_motion), colors,
                state.completion, starts_with(before.draft.left, "/"), layout);
            screen = screen { editor };
            selection.present(terminal, editor.ansi, screen, input_cursor(state, size, layout));
            std.terminal.flush(terminal);
        }
        let layout_frame = continue_layout && !edit && !moved && !transcript_cache.waiting();
        continue_layout = continue_layout && !layout_frame;
        let scroll_frame = moved || continue_scroll || layout_frame || update_body;
        continue_scroll = false;
        let covered = transcript_cache.limit(size, state.scroll, layout.height);
        if redraw || echo || update_body || layout_frame || (scroll_frame && covered < state.scroll) {
            if trace_ui {
                timing("ui.layout", state.desk.session, " turns=" + std.text.from_usize(state.desk.turns.len())
                    + " scroll=" + std.text.from_usize(state.scroll) + " covered=" + std.text.from_usize(covered));
            }
            // Return to input between uncached portions of a large scroll. Keep its destination
            // so reversing direction or switching sessions takes effect on the next frame.
            let target = if state.scroll - covered > 24 { covered + 24 } else { state.scroll };
            let chat = !activity && visible_desk(state).pane == Pane.Chat && state.desk.picker == Picker.Closed;
            let ahead = if chat { 6 } else { 0 };
            // Fill the visible viewport before spending a background slice on scroll-ahead rows.
            let requested = if layout_frame && !transcript_cache.needs_rows(size, target, layout.height) {
                target + ahead
            } else { target };
            if trace_ui { timing("ui.project.start", state.desk.session); }
            transcript_cache = transcript_cache.project(visible_desk(state), size, requested, state.lines, state.partial, colors, layout.height, chat);
            if trace_ui { timing("ui.project.end", state.desk.session); }
            continue_layout = chat && transcript_cache.needs_rows(size, target + ahead, layout.height);
            if state.desk.picker == Picker.Closed && visible_desk(state).pane != Pane.Graph {
                let desk = state.desk;
                if !activity {
                    match state.earlier_page {
                        Some(page) => {
                            let turns = page.messages.iter().map(turn).collect().extend(desk.turns);
                            state = state { earlier_page = None(), desk = desk { turns, earlier = page.earlier } };
                            transcript_cache = transcript_cache.prepend(turns, page.messages.len())
                                .project(state.desk, size, target, state.lines, state.partial, colors, layout.height, chat);
                            continue_layout = chat && transcript_cache.needs_rows(size, target + ahead, layout.height);
                        },
                        None() => (),
                    }
                }
                if !activity && state.desk.earlier > 0 && transcript_cache.needs_earlier(size, state.scroll, layout.height) {
                    if state.loading_before == None() {
                        state = state { loading_before = Some(state.desk.earlier) };
                        read_earlier(state.desk.session, state.desk.earlier, Pane.Chat, state.channel);
                    }
                } else if target < state.scroll && !transcript_cache.needs_earlier(size, state.scroll, layout.height) {
                    continue_scroll = transcript_cache.limit(size, state.scroll, layout.height) < state.scroll;
                } else if !continue_layout {
                    state = state { scroll = transcript_cache.limit(size, state.scroll, layout.height) };
                }
            }
        }
        let graph = state.desk.pane == Pane.Graph && state.desk.picker == Picker.Closed
            && state.input != InputMode.Reply && state.input != InputMode.Ended;
        if graph && state.input == InputMode.Running {
            let agent = state.dashboard.nodes.get(0).unwrap();
            let status = match state.channel.active_tools() {
                Some(label) => Status.UsingTool(label),
                None() => Status.Working,
            };
            if status != agent.status {
                state = state { dashboard = nomo.adapters.tui.state.update(state.dashboard,
                    nomo.adapters.tui.state.Event.NodeChanged(agent { status })) };
                redraw = true;
            }
        }
        if trace_ui && (redraw || echo || motion || scroll_frame || edit) {
            timing("ui.paint", state.desk.session, " events=" + std.text.from_usize(input_count) + " scroll=" + std.text.from_usize(state.scroll));
        }
        if redraw || echo || scroll_frame {
            let desk = visible_desk(state);
            display_cache = if desk.pane == Pane.Chat && desk.picker == Picker.Closed && desk.session == display_session {
                transcript_cache.display(display_cache, size, state.scroll, layout.height)
            } else { transcript_cache };
            display_session = desk.session;
        }
        // Commit the frame once, with the hit-test geometry of all its layers.
        var paint = "".utf8;
        if echo {
            let (body, next) = display_cache.viewport(size, state.scroll, colors, screen.base, layout.height);
            let label = status(state, tick, last_motion);
            let editor = nomo.adapters.tui.view.editor(state.desk, size, state.draft.left, state.draft.right, label, colors, state.completion, starts_with(before.draft.left, "/"), layout);
            let progress = nomo.adapters.tui.view.progress(visible_desk(state), size, label, colors, layout.height);
            screen = screen { base = next, editor, status = progress };
            paint = body + editor.ansi + progress.ansi;
        } else if redraw {
            if background_size != size || background_ink != colors.ink {
                background = nomo.adapters.tui.view.shell_background(initial.dashboard, size, colors);
                background_size = size;
                background_ink = colors.ink;
                pages = [];
                graph_key = None();
            }
            var mounted: Option<Frame> = None();
            let next = if graph {
                let key = GraphKey { model = state.desk.model, earlier = state.desk.tool_before > 0, dashboard = state.dashboard, session = state.desk.session, sessions = state.desk.sessions, size, ink = colors.ink };
                if graph_key != Some(key) {
                    scene = match scenes.lookup(key) {
                        Some(prepared) => Some(prepared),
                        None() => Some(compose(state.dashboard, state.desk, size, state.desk.graph_node, colors, true, Some(background))),
                    };
                    graph_key = Some(key);
                }
                let current = nomo.adapters.tui.view.select(scene.unwrap(), state.dashboard, state.desk, size, state.desk.graph_node);
                scene = Some(current);
                current.background.over(animate(current, tick))
            } else {
                let label = status(state, tick, last_motion);
                let desk = visible_desk(state);
                let prepared = if desk.picker == Picker.Closed && size.columns >= 64 && size.rows >= 18 {
                    let prepared = nomo.adapters.tui.view.conversation_chrome(state.dashboard, desk, size, colors, label, Some(background), chrome);
                    let patch = if desk.pane == Pane.Chat && input_count == 0 && !incoming.is_empty()
                        && !desk.turns.is_empty() {
                        match chrome {
                            Some(old) => prepared.mounted(old, screen.base, layout.height),
                            None() => None(),
                        }
                    } else { None() };
                    chrome = Some(prepared);
                    match patch {
                        Some(frame) => { mounted = Some(screen.base); Some(frame) },
                        None() => Some(prepared.frame),
                    }
                } else { None() };
                if mounted != None() || state.desk.picker != Picker.Closed || continue_layout {
                    render(state, size, label, colors, display_cache, layout, background, prepared, mounted)
                } else {
                    let thinking = state.input == InputMode.Running && std.text.contains(label, "Thinking…");
                    let key = PageKey { desk = desk { tool_before = 0, graph_node = "nomo" }, lines = if activity { state.lines } else { [] },
                        partial = if activity { state.partial } else { "" }, draft = state.draft, layout,
                        scroll = transcript_cache.limit(size, state.scroll, layout.height), completion = state.completion, status = if thinking { "Thinking…" } else { label } };
                    match pages.iter().find(page => page.key == key) {
                        Some(page) => if thinking {
                            page.frame.over(nomo.adapters.tui.view.progress(desk, size, label, colors, layout.height))
                        } else { page.frame },
                        None() => {
                            let frame = render(state, size, label, colors, display_cache, layout, background, prepared);
                            // Keep at most two conversations' worth of chat and activity frames.
                            pages = pages.retain(page => page.key.desk.session != desk.session || page.key.desk.pane != desk.pane);
                            if pages.len() >= 4 { pages = pages.iter().skip(1).collect(); }
                            pages = pages.push(SavedPage { key, frame });
                            frame
                        },
                    }
                }
            };
            screen = Screen.new(next);
            paint = next.ansi;
        } else if graph && motion {
            let current = scene.unwrap();
            let movement = animate(current, tick);
            screen = screen { base = current.background, status = movement };
            paint = movement.ansi;
        } else if scroll_frame && state.desk.picker == Picker.Closed && size.columns >= 64 && size.rows >= 18 {
            let (output, next) = display_cache.viewport(size, state.scroll, colors, screen.base, layout.height, layout_frame && !update_body && !moved && !scrolling && !continue_scroll && state.scroll == 0, update_body);
            screen = screen { base = next };
            paint = output;
            if edit && !editor_first && state.draft != before.draft {
                let editor = nomo.adapters.tui.view.editor(state.desk, size, state.draft.left, state.draft.right, status(state, tick, last_motion), colors, state.completion, starts_with(before.draft.left, "/"), layout);
                screen = screen { editor };
                paint = paint + editor.ansi;
            }
        } else if edit && !editor_first {
            let editor = nomo.adapters.tui.view.editor(state.desk, size, state.draft.left, state.draft.right, status(state, tick, last_motion), colors, state.completion, starts_with(before.draft.left, "/"), layout);
            screen = screen { editor };
            paint = paint + editor.ansi;
        } else if motion && !graph {
            let status = nomo.adapters.tui.view.progress(visible_desk(state), size, status(state, tick, last_motion), colors, layout.height);
            screen = screen { status };
            paint = status.ansi;
        }
        let phase = if state.desk.picker == Picker.Closed && visible_desk(state).pane == Pane.Chat {
            let progress = turn_phase(state);
            let turn = if progress == "" && transcript_cache.waiting() { "Formatting reply…" } else { progress };
            let history = if state.loading_before != None() { "Loading earlier messages…" }
                else if state.desk.earlier > 0 && state.scroll > 0 { "↑ Scroll up for earlier messages" }
                else { "" };
            let key = Some((state.desk.session, state.channel.turn_control().peers().context_for(state.desk.session), state.saved_context));
            if key != context_key {
                context_key = key;
                context_label = context_summary(state, false);
            }
            std.text.join([history, turn, context_label].retain(part => part != ""), "  ·  ")
        } else { "" };
        let phase_changed = phase != painted_phase;
        if (phase_changed || ((echo || redraw) && phase != "")) && !graph && state.desk.picker == Picker.Closed && visible_desk(state).pane == Pane.Chat {
            let overlay = nomo.adapters.tui.view.turn_phase(size, phase, colors);
            screen = screen { phase = overlay };
            paint = paint + overlay.ansi;
        }
        painted_phase = phase;
        if redraw || motion {
            let sidebar = nomo.adapters.tui.view.sidebar_progress(state.desk, size, tick, colors);
            screen = screen { sidebar };
            paint = paint + sidebar.ansi;
        }
        if paint.length > 0 {
            selection.present(terminal, paint, screen, input_cursor(state, size, layout));
            std.terminal.flush(terminal);
            if trace_ui { timing("ui.flushed", state.desk.session); }
        }
        if clipboard.busy() {
            let (next, error) = clipboard.advance(terminal);
            clipboard = next;
            match error {
                Some(reason) => {
                    state = notice(state, reason + " Use Ctrl+V to paste the selection in Nomo.");
                    deferred_redraw = true;
                },
                None() => (),
            }
        }
        // Flush the current viewport before scheduling its next layout slice.
        if continue_layout {
            match transcript_cache.layout_job() {
                Some(job) => if job.claim() { prepare_layout(job, state.desk.session); } else { () },
                None() => (),
            }
        }
        match after_open {
            Some(destination) => {
                selection_write(None());
                launch(destination, state.channel);
                after_open = None();
            },
            None() => (),
        }
        if remember_selection {
            let id = state.desk.session;
            std.io.eprintln("NOMO_TUI_SESSION " + id);
            selection_write(Some(id));
        }
        // Fetch graph headers after painting. Its own cursor keeps the chat viewport and page cache intact.
        if (graph || state.input == InputMode.Prompt)
            && state.desk.tool_before > 0 && !state.loading_tools && state.loading_before != Some(state.desk.tool_before)
            && (state.dashboard.nodes.len() <= nomo.adapters.tui.view.tool_capacity(size)
                || (graph && state.desk.graph_node == state.dashboard.nodes.get(state.dashboard.nodes.len()-1).unwrap().id)) {
            state = state { loading_tools = true };
            read_earlier(state.desk.session, state.desk.tool_before, Pane.Graph, state.channel);
        }
        if input_count == 0 && !continue_layout && !sending && after_paint == None() && !graph && !redraw && state.desk.picker == Picker.Closed
            && active_session != "" && state.input == InputMode.Prompt && !state.other_busy {
            let key = GraphKey { model = state.desk.model, earlier = state.desk.tool_before > 0, dashboard = state.dashboard, session = state.desk.session, sessions = state.desk.sessions, size, ink = colors.ink };
            if warmed != Some(key) && scenes.claim(key) {
                warmed = Some(key);
                prepare_scene(GraphRender { key, desk = state.desk, colors, background });
            }
        }
        if activity { activity_cache = transcript_cache; transcript_cache = chat_cache; }
        match after_paint {
            Some(Request.Rename(title)) => {
                state = dispatch(state, state.desk, Action.Rename(title), store, files, history);
                state = observed(state { progress = Progress.Idle }, InputMode.Prompt);
                deferred_redraw = true;
                after_paint = None();
            },
            Some(request) => {
                submit(state, request, launch);
                after_paint = None();
            },
            None() => (),
        }
    }
    if opened {
        nomo.adapters.tui.terminal.stop_reader(reader, ui);
        nomo.adapters.tui.terminal.close(terminal);
    }
    selection_write(None());
    return state;
}

public flow run<S ~ WorkbenchStore, R ~ ConversationReader + TranscriptReader + ConversationCatalog, F ~ ProjectFileSource>(project: string, args: Array<string>, body: WorkerTask<i32>, drafts: S, history: R, files: F, transfer: Option<ModelTransfer>, trace_ui: bool = false) -> Outcome ![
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
    std.effects.Clipboard.write_text, Terminal.open, Terminal.close, Terminal.size, Terminal.read_event, Terminal.write, Terminal.flush,
    Error<std.terminal.TerminalError>
] {
    let draft = drafts.load(project).unwrap_or(Draft { left = "", right = "" });
    drafts.save(project, Draft { left = "", right = "" });
    return std.resource.scope(() => {
        let state = handle {
            task_run((scheduler: SchedulerHandle) => {
                let launch: WorkerTask<unit> = (destination: SessionStart, channel: Mailbox) => {
                    let running = task_start(() => work(body, destination, channel));
                };
                let read_earlier: ReadEarlier = (id: string, end: i64, pane: Pane, channel: Mailbox) => {
                    let running = task_start(() => {
                        if trace_ui { timing(if pane == Pane.Graph { "tools.read" } else { "history.read" }, id, " before=" + std.text.from_i64(end)); }
                        let page = handle (if pane == Pane.Graph { Some(history.tool_history(id, end)) }
                            else { Some(history.transcript(id, 0, end, Some(TranscriptPageSize))) }) with {
                            Error<StorageError>.raise(_) => finish None();
                            Error<BudgetExceeded>.raise(_) => finish None();
                        };
                        if trace_ui { timing(if pane == Pane.Graph { "tools.return" } else { "history.return" }, id, " before=" + std.text.from_i64(end)); }
                        publish(channel, if pane == Pane.Graph { Event.ToolHistory(id, end, page) } else { Event.Earlier(id, end, page) });
                    });
                };
                let writer = SessionSelectionWriter { pending = None(), busy = false };
                var selection_task: Option<SelectionTask> = None();
                let selection_write: (Option<string>) -> unit ![Async, Memory, Error<StorageError>] = (next: Option<string>) => {
                    match next {
                        Some(id) => if writer.offer(id) {
                            let task: SelectionTask = task_start(() => persist_selection(writer, history, project));
                            selection_task = Some(task);
                        } else { () },
                        None() => settle(selection_task),
                    }
                };
                let ui = Signal.new(scheduler);
                let read_input: (InputReader, TerminalSession) -> unit ![Terminal.read_event, Error<std.terminal.TerminalError>, Error<BudgetExceeded>] = (reader: InputReader, terminal: TerminalSession) => {
                    let pending = task_start(() => nomo.adapters.tui.terminal.read_input(reader, terminal, ui));
                };
                let scenes = AgentScenes { busy = false, saved = [] };
                let prepare_scene: (GraphRender) -> unit ![Clock, Console, Error<std.io.IOError>] = (job: GraphRender) => {
                    let running = task_start(() => {
                        if trace_ui { timing("agents.layout.start", job.key.session); }
                        let scene = compose(job.key.dashboard, job.desk, job.key.size, job.desk.graph_node, job.colors, true, Some(job.background));
                        scenes.publish(job.key, scene);
                        ui.notify();
                        if trace_ui { timing("agents.layout.end", job.key.session); }
                    });
                };
                let opening = initial(project, args, draft, ui);
                let sessions = history.sessions(project).iter().map(item => nomo.adapters.tui.workspace.Choice { id = item.id, title = item.title }).collect();
                let prepare_layout: (LayoutJob, string) -> unit ![Async, Clock, Console, Error<std.io.IOError>] = (job: LayoutJob, session: string) => {
                    let running = task_start(() => { job.run(trace_ui, session, () => ui.notify()); });
                };
                let state = interact(opening { desk = opening.desk { sessions } }, ui, read_input, history, drafts, files, launch, read_earlier, selection_write, scenes, prepare_scene, prepare_layout,
                    option(args, "--gui-default-model", option(args, "--gui-model", "MiniMax-M3.1-Flash")),
                    option(args, "--gui-override", "false") == "true",
                    args.iter().any(item => item == "--gui-screen-held"), trace_ui, transfer);
                perform InterfaceLifetime.close(state)
            })
        } with {
            InterfaceLifetime.close(state) => finish state;
        };
        drafts.save(if state.desk.session == "" { project } else { state.desk.session }, state.message_draft.unwrap_or(state.draft));
        match state.restart {
            Some(submission) => { return Outcome.Restart(submission); },
            None() => {
                return Outcome.Exited(state.exit.unwrap_or(0));
            },
        }
    });
}
