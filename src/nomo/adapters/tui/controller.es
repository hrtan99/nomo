module nomo.adapters.tui.controller;

import nomo.adapters.tui.selection.Selection;
import nomo.adapters.tui.state.{Agent, Dashboard, Status};
import nomo.adapters.tui.workspace.{Desk, Pane, Picker, Action, navigate, receive, single_line};
import nomo.adapters.tui.theme.{AutoTheme, Palette, palette};
import nomo.adapters.tui.view.{ComposerLayout, DraftSurface, Frame, Scene, Screen, Size, TranscriptCache, animate, compose};
import nomo.application.conversation.ports.{ApplicationEvent, ApplicationEvents, ApplicationRequests, ToolProgress, TurnControl, TranscriptReader, TranscriptPageSize, WorkspaceSnapshot};
import nomo.domain.commands.Command as Request;
import nomo.adapters.cli.input.command as parse_command;
import nomo.application.scope.NativeInteraction;
import nomo.application.workspace.ports.ProjectFileSource;
import nomo.application.resources.{ProjectRoot, LaunchRoot};
import std.effects.{Command, Fs, Terminal};
import std.collections.Set;
import std.task.Async;
import std.effects.Clock;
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
public alias WorkerTask = () -> i32 ![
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

public enum Outcome {
    Exited(i32),
    Restart(string, string, bool),
}

public enum Event {
    Workspace(WorkspaceSnapshot),
    Output(string),
    Ready,
    Reply,
    Completed(i32),
}

public effect WorkerInbox {
    action publish(event: Event) -> unit;
    action take() -> Option<Request>;
    action take_answer() -> Option<string>;
    action handoff(paused: bool) -> unit;
    action acknowledged_handoff() -> bool;
}

effect InterfaceInbox {
    action drain() -> Array<Event>;
    action submit(request: Request) -> unit;
    action answer(text: string) -> unit;
    action requested_handoff() -> bool;
    action acknowledge(paused: bool) -> unit;
}

// Only the UI owns the terminal. The worker waits until it has been handed
// back to the native Host before performing an operation requiring approval.
public flow handoff(paused: bool) -> unit ![WorkerInbox, Clock, Error<std.runtime.time.TimeError>] {
    perform WorkerInbox.handoff(paused);
    while perform WorkerInbox.acknowledged_handoff() != paused {
        sleep(Duration.from_millis(10));
    }
}

public flow next_request() -> Option<Request> {
    perform WorkerInbox.publish(Event.Ready);
    while true {
        match perform WorkerInbox.take() {
            Some(value) => { return Some(value); },
            None() => sleep(Duration.from_millis(80)),
        }
    }
    return None();
}

public flow next_answer() -> string {
    perform WorkerInbox.publish(Event.Reply);
    while true {
        match perform WorkerInbox.take_answer() {
            Some(value) => { return value + "\n"; },
            None() => sleep(Duration.from_millis(80)),
        }
    }
    return "";
}

enum InputMode {
    Starting,
    Prompt,
    Reply,
    Running,
    Ended
}
enum Progress { Idle, Thinking(Instant), Stopping, Working(Instant), Opening(string, Instant), Complete(Duration) }
type Recall = { original: Draft, prompts: Array<string>, earlier: i64, position: usize };

type Session = {
    dashboard: Dashboard,
    lines: Array<string>,
    partial: string,
    draft: Draft,
    message_draft: Option<Draft>,
    recall: Option<Recall>,
    completion: usize,
    input: InputMode,
    exit: Option<i32>,
    scroll: usize,
    desk: Desk,
    restart: Option<string>,
    remember_model: bool,
    progress: Progress,
    tool_progress: ToolProgress,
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

flow initial(project: string, args: Array<string>, draft: Draft) -> Session {
    let desk = nomo.adapters.tui.workspace.empty();
    let model = option(args, "--gui-model", "MiniMax-M3.1-Flash");
    let service = option(args, "--gui-service", "https://api.minimax.cn/v1");
    return Session {
        dashboard = Dashboard {
            project,
            title = "Opening workspace",
            demo = false,
            agents = [
                Agent {
                    id = "nomo",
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
        draft, message_draft = None(), recall = None(), completion = 0,
        input = InputMode.Starting,
        exit = None(),
        scroll = 0,
        desk = desk {
            model, service, utc_offset = nomo.adapters.tui.workspace.zone_minutes(option(args, "--gui-utc-offset", "+0000")),
            models = nomo.adapters.tui.workspace.model_list(model, service, option(args, "--gui-models", "")),
        },
        restart = None(), remember_model = false,
        progress = Progress.Idle, tool_progress = ToolProgress.Waiting,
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

flow status(state: Session, tick: usize) -> string {
    if state.input == InputMode.Running {
        if match state.progress { Progress.Opening(_, _) => true, _ => false } { return "Opening conversation…"; }
        let frames = ["◐", "◓", "◑", "◒"];
        let text = match state.progress {
            Progress.Thinking(start) => (match state.tool_progress {
                ToolProgress.Waiting => "Thinking…",
                ToolProgress.Requested(label) => "Running " + label,
                ToolProgress.Returned(label) => "Thinking… · returned from " + label,
            })
                + "  ·  " + nomo.adapters.tui.workspace.duration_text(elapsed(start)),
            Progress.Stopping => "Stopping…",
            Progress.Working(start) => "Working…  ·  " + nomo.adapters.tui.workspace.duration_text(elapsed(start)),
            _ => label(state.input),
        };
        return frames.get(tick / 3 % frames.len()).unwrap() + " " + text;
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
        Some(value) => {
            var turns = state.desk.turns;
            if match state.progress { Progress.Thinking(_) => true, _ => false } {
                match turns.iter().last() {
                    Some(item) => {
                        if item.role == "assistant" { turns = turns.set(turns.len() - 1, item { elapsed = Some(value) }); }
                    },
                    None() => (),
                }
            }
            state { progress = Progress.Complete(value), desk = state.desk { turns } }
        },
        None() => state,
    };
}

flow observed(state: Session, mode: InputMode) -> Session {
    let agent = state.dashboard.agents.get(0).unwrap();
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
        dashboard = nomo.adapters.tui.state.update(state.dashboard, nomo.adapters.tui.state.Event.AgentChanged(changed)),
    };
}

flow append_output(state: Session, text: string) -> Session {
    let parts = std.text.split(state.partial + replace(text, "\r", ""), "\n");
    let partial = parts.iter().last().unwrap();
    let lines = state.lines.extend(parts.iter().take(parts.len() - 1).collect());
    return state { lines, partial };
}

flow turn(entry: nomo.application.conversation.ports.TranscriptMessage) -> nomo.adapters.tui.workspace.Turn {
    let item = entry.message;
    return nomo.adapters.tui.workspace.Turn { sent_at = entry.sent_at, id = std.text.parse_usize(item.id).unwrap(),
        role = if item.role == "error" && item.name == "operation" { "operation_error" }
            else if item.role == "error" && item.name == "command" { "tool_error" } else { item.role },
        text = item.text, elapsed = None() };
}

flow events(state: Session, incoming: Array<Event>) -> Session {
    var next = state;
    for event in incoming {
        match event {
            Event.Workspace(frame) => {
                let desk = receive(next.desk, nomo.adapters.tui.workspace.Snapshot {
                    session = frame.session, title = frame.title, projects = frame.projects,
                    sessions = frame.sessions.iter().map(item => nomo.adapters.tui.workspace.Choice { id = item.id, title = item.title }).collect(),
                    unresolved = frame.unresolved.iter().map(item => nomo.adapters.tui.workspace.Choice { id = item.id, title = item.title }).collect(),
                    reset = frame.reset, earlier = frame.earlier,
                    messages = frame.messages.iter().map(turn).collect(),
                });
                let failed = !frame.reset && frame.messages.iter().last().map(item => item.message.role == "error").unwrap_or(false);
                next = next { desk = if failed { desk { pane = Pane.Chat, queue_paused = true } } else { desk },
                    scroll = if frame.reset || failed { 0 } else { next.scroll },
                    progress = if failed { Progress.Idle } else { next.progress },
                    dashboard = next.dashboard { title = frame.title } };
            },
            Event.Output(text) => { next = append_output(next, text); },
            Event.Ready => { next = observed(finished(next), InputMode.Prompt); },
            Event.Reply => {
                next = observed(next { message_draft = Some(next.draft), draft = Draft { left = "", right = "" },
                    recall = None(), completion = 0, scroll = 0 }, InputMode.Reply);
            },
            Event.Completed(code) => { next = observed(next { exit = Some(code) }, InputMode.Ended); },
        }
    }
    return next;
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

flow send(state: Session) -> (Session, Option<Request>) {
    let text = state.draft.left + state.draft.right;
    if text == "" && state.input == InputMode.Prompt {
        return (state, None());
    }
    if state.input == InputMode.Running && match state.progress { Progress.Thinking(_) => true, _ => false }
        && std.text.trim(text) != "" && !starts_with(text, "/") {
        return (state { desk = state.desk { queued = state.desk.queued.push(text), queue_paused = !state.desk.queued.is_empty() && state.desk.queue_paused },
            draft = Draft { left = "", right = "" } }, None());
    }
    if state.input == InputMode.Starting || state.input == InputMode.Running {
        return (state, None());
    }
    if state.input == InputMode.Reply && contains(text, "\n") {
        return (state {
            lines = state.lines.push("This prompt expects one line. Edit the draft, then press Enter.")
        }, None());
    }
    if state.input == InputMode.Prompt && std.text.trim(text) == "/model" {
        return (state { desk = state.desk { picker = Picker.Models, path = "", cursor = 0 }, draft = Draft { left = "", right = "" } }, None());
    }
    let prompt = state.input == InputMode.Prompt && (!starts_with(text, "/") || contains(text, "\n"));
    if prompt && !state.desk.unresolved.is_empty() {
        return (state { desk = state.desk { picker = Picker.Recovery, cursor = 0 } }, None());
    }
    let request = if state.input == InputMode.Reply {
        perform InterfaceInbox.answer(text);
        None()
    } else { Some(if prompt { Request.Ask(text) } else { parse_command(std.text.trim(text)) }) };
    let agent = state.dashboard.agents.get(0).unwrap();
    return (observed(
        state {
            draft = state.message_draft.unwrap_or(Draft { left = "", right = "" }),
            message_draft = None(), recall = None(), completion = 0,
            desk = if prompt { state.desk { pending = text, pending_at = Some(std.runtime.time.now().unix_millis), pane = Pane.Chat } }
                else if state.input == InputMode.Prompt { state.desk { pane = Pane.Activity } }
                else { state.desk },
            scroll = 0,
            tool_progress = ToolProgress.Waiting, progress = if prompt { Progress.Thinking(monotonic()) } else { Progress.Working(monotonic()) },
            lines = state.lines.push(
                "› "
                    + text
            ),
            dashboard = nomo.adapters.tui.state.update(state.dashboard, nomo.adapters.tui.state.Event.AgentChanged(agent {
                task = text
            })),
        },
        InputMode.Running
    ), request);
}

// Browsing only reads a directory listing. A reference inserts a relative
// path into the draft; the agent reads its contents through its usual tools.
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

flow dispatch<S ~ WorkbenchStore, F ~ ProjectFileSource>(state: Session, desk: Desk, action: Action, store: S, files: F) -> Session {
    match action {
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
    let request = match action {
        Action.Open(path) => Some(Request.Open(path)),
        Action.Resume(id) => if id == state.desk.session { None() } else { Some(Request.Resume(Some(id))) },
        Action.Resolve(id) => Some(Request.ResolveRun(id, "Closed the unfinished model turn from the recovery panel; retain its history and do not replay it.")),
        Action.NewChat => Some(Request.New("")),
        Action.Model(name) => if name != state.desk.model { Some(Request.Quit) } else { None() },
        _ => None(),
    };
    match action {
        Action.Model(name) => {
            if name == state.desk.model { store.set_model(desk.session, desk.service, name); }
        },
        _ => (),
    }
    let next = state { desk, scroll = if desk.pane != state.desk.pane { 0 } else { state.scroll } };
    return match request {
        Some(value) => {
            std.io.eprintln("NOMO_TUI_REQUEST");
            perform InterfaceInbox.submit(value);
            observed(next {
                desk = desk { pane = Pane.Chat },
                restart = match action { Action.Model(name) => Some(name), _ => state.restart },
                remember_model = match action { Action.Model(_) => true, _ => state.remember_model },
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

flow visible_desk(state: Session) -> Desk {
    return if state.input == InputMode.Reply || state.input == InputMode.Ended {
        state.desk { pane = Pane.Activity }
    } else { state.desk };
}

flow render(state: Session, size: Size, tick: usize, colors: Palette, cache: TranscriptCache, layout: ComposerLayout) -> Frame {
    return nomo.adapters.tui.view.conversation(
        state.dashboard,
        visible_desk(state),
        size,
        state.lines,
        state.partial,
        state.draft.left,
        state.draft.right,
        status(state, tick),
        state.scroll,
        colors,
        Some(cache),
        state.completion, layout
    );
}

effect InterfaceLifetime {
    action close(state: Session) -> Session;
}

flow review(terminal: TerminalSession, lines: Array<string>, size: Size, colors: Palette) -> bool {
    let rows = nomo.adapters.tui.view.approval_rows(lines, size);
    let capacity = if size.rows > 10 { size.rows - 9 } else { 1 };
    var first: usize = 0;
    while true {
        std.terminal.write(terminal, nomo.adapters.tui.view.approval_panel(rows, first, capacity, size, colors).utf8);
        std.terminal.flush(terminal);
        if first + capacity >= rows.len() { return true; }
        match std.terminal.read_event(terminal) {
            Some(TerminalEvent.Key(key)) => {
                if key.kind != KeyKind.Release {
                    if key.modifiers.contains(KeyModifier.Ctrl) && (key.code == KeyCode.Char('c') || key.code == KeyCode.Char('q')) { return false; }
                    if key.code == KeyCode.Escape { first = rows.len() - capacity; }
                    else if key.code == KeyCode.Enter || key.code == KeyCode.PageDown { first = if first + capacity < rows.len() - capacity { first + capacity } else { rows.len() - capacity }; }
                    else if key.code == KeyCode.PageUp { first = if first > capacity { first - capacity } else { 0 }; }
                }
            },
            _ => (),
        }
    }
    return false;
}

flow interact<R ~ TranscriptReader, S ~ WorkbenchStore, F ~ ProjectFileSource>(initial: Session, history: R, store: S, files: F, control: TurnControl, default_model: string, first_override: bool) -> Session {
    var terminal = nomo.adapters.tui.terminal.open(true);
    let dimensions = std.terminal.size(terminal);
    var opened = true;
    var selection = Selection.empty();
    var preview_start: usize = 0;
    var theme = AutoTheme.open(terminal);
    var colors = palette(theme.appearance);
    var state = initial;
    var active_session = "";
    var after_paint: Option<Request> = None();
    var size = Size {
        columns = dimensions.cols,
        rows = dimensions.rows
    };
    var tick: usize = 0;
    let terminal_defaults = std.terminal.DefaultTerminalOptions;
    let input_batch_limit = terminal_defaults.max_pending_events;
    var scrolling = false;
    var edits = DraftEdits.empty();
    var cut_text: Option<string> = None();
    var pressed_button: Option<char> = None();
    var measured = state.draft;
    var layout = ComposerLayout.measure(measured.left, measured.right, size);
    var measured_size = size;
    var transcript_cache = TranscriptCache.empty().project(visible_desk(state), size, state.scroll, state.lines, state.partial, colors, layout.height);
    var previous_session = "";
    var previous_layout = TranscriptCache.empty();
    let opening = render(state, size, tick, colors, transcript_cache, layout);
    var screen = Screen.new(opening);
    std.terminal.write(terminal, opening.ansi.utf8);
    var scene: Option<Scene> = None();
    var deferred_redraw = false;
    while true {
        let incoming = perform InterfaceInbox.drain();
        var redraw = deferred_redraw || !incoming.is_empty();
        deferred_redraw = false;
        let displayed_session = state.desk.session;
        let previous_input = state.input;
        state = events(state, incoming);
        if state.input != previous_input && (state.input == InputMode.Reply || previous_input == InputMode.Reply) {
            edits = DraftEdits.empty();
            cut_text = None();
            pressed_button = None();
        }
        if state.input == InputMode.Running {
            state = state { tool_progress = control.progress() };
        }
        for event in incoming {
            match event {
                Event.Workspace(frame) => {
                    if frame.reset && frame.session != active_session {
                        let first = active_session == "";
                        if !first { store.save(active_session, state.message_draft.unwrap_or(state.draft)); }
                        let draft = store.load(frame.session).unwrap_or(if first { initial.draft } else { Draft { left = "", right = "" } });
                        active_session = frame.session;
                        edits = DraftEdits.empty();
                        cut_text = None();
                        pressed_button = None();
                        std.io.eprintln("NOMO_TUI_SESSION " + active_session);
                        let model = if first && first_override { initial.desk.model }
                            else { store.model(active_session, state.desk.service).unwrap_or(default_model) };
                        let queued = store.queued(active_session);
                        state = state { draft, message_draft = None(), recall = None(), completion = 0,
                            desk = state.desk { queued, queue_paused = !queued.is_empty() } };
                        if model != initial.desk.model {
                            perform InterfaceInbox.submit(Request.Quit);
                            state = state { restart = Some(model), remember_model = false };
                        }
                    }
                },
                _ => (),
            }
        }
        if state.restart != None() && state.exit == None() {
            state = state { input = InputMode.Running };
        }
        if state.desk.session != displayed_session {
            let target = if state.desk.session == previous_session { previous_layout } else { TranscriptCache.empty() };
            previous_session = displayed_session;
            previous_layout = transcript_cache;
            transcript_cache = target;
        }
        if state.exit != None() { break; }
        if state.restart != None() {
            sleep(Duration.from_millis(10));
            continue;
        }
        let handoff = perform InterfaceInbox.requested_handoff();
        if handoff && opened {
            selection = Selection.empty();
            store.save(active_session, state.message_draft.unwrap_or(state.draft));
            var lines = state.lines.iter().skip(preview_start).collect();
            if state.partial != "" { lines = lines.push(state.partial); }
            if !review(terminal, lines, size, colors) { state = state { exit = Some(0) }; break; }
            nomo.adapters.tui.terminal.close(terminal);
            opened = false;
            preview_start = state.lines.len();
            perform InterfaceInbox.acknowledge(true);
        } else if !handoff && !opened {
            terminal = nomo.adapters.tui.terminal.open(true);
            opened = true;
            theme = AutoTheme.open(terminal);
            colors = palette(theme.appearance);
            redraw = true;
            perform InterfaceInbox.acknowledge(false);
        }
        if !opened { sleep(Duration.from_millis(10)); continue; }

        let before = state;
        if state.input == InputMode.Prompt && state.desk.picker == Picker.Closed && state.desk.unresolved.is_empty()
            && !state.desk.queue_paused && !state.desk.queued.is_empty() {
            let desk = state.desk;
            let queued = desk.queued.iter().skip(1).collect();
            let (sent, request) = send(state { desk = desk { queued },
                draft = Draft { left = desk.queued.get(0).unwrap(), right = "" } });
            state = sent { draft = before.draft };
            after_paint = request;
            preview_start = before.lines.len();
            redraw = true;
        }
        var event = std.terminal.read_event(terminal, Some(Duration {
            millis = if !incoming.is_empty() { 0 }
                else if state.input == InputMode.Prompt && state.desk.pane == Pane.Chat { 240 }
                else { 80 }
        }));
        tick = tick + 1;
        if event == None() {
            theme = theme.timeout(terminal);
        }
        var edit = false;
        var batch_limit = input_batch_limit;
        var input_count: usize = 0;
        while event != None() {
            var current = event.unwrap();
            input_count = input_count + 1;
            // Keep one next event, not a growing array. Stop fetching at the
            // frame boundary; the Host retains further input under backpressure.
            batch_limit = nomo.adapters.tui.terminal.frame_limit(current, scrolling, batch_limit);
            if batch_limit < input_batch_limit { scrolling = true; }
            let submit_key = match current {
                TerminalEvent.Key(key) => key.code == KeyCode.Enter && key.kind != KeyKind.Release,
                _ => false,
            };
            event = if !submit_key && input_count < batch_limit {
                std.terminal.read_event(terminal, Some(Duration { millis = 0 }))
            } else { None() };
            match current {
                TerminalEvent.Mouse(mouse) => {
                    let down = mouse.kind == std.terminal.MouseKind.Down && mouse.button == Some(std.terminal.MouseButton.Left);
                    let up = mouse.kind == std.terminal.MouseKind.Up && (mouse.button == Some(std.terminal.MouseButton.Left) || mouse.button == None());
                    if down || (up && pressed_button != None()) {
                        let hit = if state.desk.picker == Picker.Closed && state.desk.pane != Pane.Graph && state.desk.queued.is_empty() {
                            nomo.adapters.tui.view.draft_button_at(size, layout.height, mouse.column + 1, mouse.row + 1)
                        } else { None() };
                        let button = if hit != None() && starts_with(status(state, tick), "READY")
                            && !nomo.adapters.tui.workspace.completions(state.draft.left, state.draft.right).is_empty() { None() } else { hit };
                        if down {
                            pressed_button = button;
                            if button != None() { continue; }
                        } else {
                            let armed = pressed_button;
                            pressed_button = None();
                            if button != armed { continue; }
                            let modifiers: Set<KeyModifier> = Set.new();
                            current = TerminalEvent.Key(std.terminal.KeyEvent { code = KeyCode.Char(button.unwrap()),
                                modifiers = modifiers.insert(KeyModifier.Ctrl), kind = KeyKind.Press, text = None() });
                        }
                    } else if pressed_button != None() && mouse.kind == std.terminal.MouseKind.Drag { continue; }
                    else { pressed_button = None(); }
                },
                _ => { pressed_button = None(); },
            }
            match current {
                TerminalEvent.Key(key) => {
                    if key.kind != KeyKind.Release && key.code == KeyCode.Char('v') && key.modifiers.contains(KeyModifier.Ctrl)
                        && state.desk.picker == Picker.Closed && state.desk.pane != Pane.Graph && cut_text != None() {
                        current = TerminalEvent.Paste(cut_text.unwrap());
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
            let input = selection.input(terminal, current, event, size, screen, !edits.future.is_empty(), draft_surface);
            selection = input.state;
            redraw = redraw || input.redraw;
            match input.cut {
                Some(slice) => {
                    if slice.text != "" && state.draft.left + state.draft.right == slice.prefix + slice.text + slice.suffix {
                        cut_text = Some(slice.text);
                        std.terminal.write(terminal, nomo.adapters.tui.selection.clipboard(slice.text));
                        edits = edits.record(state.draft, EditGroup.Separate);
                        state = state { draft = Draft { left = slice.prefix, right = slice.suffix }, recall = None(), completion = 0 };
                        edit = true;
                    }
                },
                None() => (),
            }
            if input.consumed { continue; }
            match current {
                TerminalEvent.Unknown(data) => {
                    let next = theme.observe(data);
                    if next.appearance != theme.appearance {
                        theme = next;
                        colors = palette(theme.appearance);
                        redraw = true;
                    }
                },
                TerminalEvent.Resize(value) => {
                    redraw = true;
                    size = Size {
                        columns = value.cols,
                        rows = value.rows
                    };

                },
                TerminalEvent.Paste(value) => {
                    let text = replace(replace(value, "\r\n", "\n"), "\r", "\n");
                    if (state.desk.picker == Picker.Folder || state.desk.picker == Picker.ModelName || state.desk.picker == Picker.Models || state.desk.picker == Picker.Files) && single_line(text) {
                        state = state { desk = state.desk { path = state.desk.path + text, cursor = 0 } };
                    } else if state.desk.picker == Picker.Closed {
                        let base = if edits.selected { Draft { left = "", right = "" } } else { state.draft };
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
                                state = dispatch(state, desk, action, store, files);
                            } else if visible_desk(state).pane != Pane.Graph && layout.contains(size, x, y) {
                                if rows != 0 { layout = layout.scroll(rows < 0); edit = true; }
                            } else if rows < 0 { state = state { scroll = state.scroll + 3 }; }
                            else if rows > 0 { state = state { scroll = if state.scroll > 3 { state.scroll - 3 } else { 0 } }; }
                            continue;
                        },
                        None() => {
                            if !input.click { continue; }
                            let (desk, action) = nomo.adapters.tui.view.point(state.desk, size, x, y, state.input == InputMode.Prompt, layout.height);
                            state = dispatch(state, desk, action, store, files);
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
                            std.terminal.write(terminal, nomo.adapters.tui.selection.clipboard(state.draft.left + state.draft.right));
                            if key.code == KeyCode.Char('x') {
                                cut_text = Some(state.draft.left + state.draft.right);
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
                        state = state { draft = Draft { left = state.desk.queued.get(0).unwrap(), right = "" },
                            desk = state.desk { queued = state.desk.queued.iter().skip(1).collect() } };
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
                        control.set(true);
                        state = state { progress = Progress.Stopping, desk = state.desk { queue_paused = true } };
                        redraw = true;
                    } else if ctrl && key.code == KeyCode.Char('c') && state.input == InputMode.Prompt
                        && (state.draft.left != "" || state.draft.right != "") {
                        state = state { draft = Draft { left = "", right = "" } };
                    } else if ctrl && (key.code == KeyCode.Char('q') || key.code == KeyCode.Char('c')) {
                        if state.input == InputMode.Prompt {
                            perform InterfaceInbox.submit(Request.Quit);
                            state = observed(state, InputMode.Running);
                        } else {
                            state = state { exit = Some(0) };
                        }
                    } else {
                        let (desk, action) = navigate(state.desk, key.code, ctrl, state.input == InputMode.Prompt);
                        state = dispatch(state, desk, action, store, files);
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
                                    } else {
                                        preview_start = state.lines.len();
                                        let (sent, request) = send(state);
                                        if sent.draft != state.draft || request != None() { edits = DraftEdits.empty(); }
                                        state = sent;
                                        if request != None() { after_paint = request; }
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
            edit = true;
        }
        if state.desk.queued != before.desk.queued {
            store.save_queue(active_session, state.desk.queued);
            redraw = true;
        }
        if input_count < batch_limit { scrolling = false; }
        let (after_input, held) = selection.finish_input(terminal);
        selection = after_input;
        if held {
            deferred_redraw = redraw || edit || state.scroll != before.scroll;
            continue;
        }
        match state.progress {
            Progress.Opening(id, _) => {
                if id != state.desk.session && state.input == InputMode.Running && state.desk.session == before.desk.session {
                    let target = if id == previous_session { previous_layout } else { TranscriptCache.empty() };
                    previous_session = state.desk.session;
                    previous_layout = transcript_cache;
                    transcript_cache = target;
                    state = state { desk = target.opening(state.desk, id), scroll = 0 };
                    redraw = true;
                }
            },
            _ => (),
        }
        if measured != state.draft || measured_size != size {
            let updated = ComposerLayout.measure(state.draft.left, state.draft.right, size);
            redraw = redraw || layout.height != updated.height;
            layout = updated;
            measured = state.draft;
            measured_size = size;
        }
        layout = layout { selected = edits.selected };
        let echo = !redraw && !before.desk.turns.is_empty() && before.desk.pane == Pane.Chat && before.desk.picker == Picker.Closed
            && size.columns >= 64 && size.rows >= 18 && match after_paint { Some(Request.Ask(_)) => true, _ => false };
        redraw = redraw || state.input != before.input
            || state.desk.pane != before.desk.pane || state.desk.picker != before.desk.picker
            || state.desk.cursor != before.desk.cursor
            || ((state.desk.picker == Picker.Models || state.desk.picker == Picker.Files) && (state.desk.path != before.desk.path || state.desk.directory != before.desk.directory));
        let moved = state.scroll != before.scroll;
        if moved || redraw {
            transcript_cache = transcript_cache.project(visible_desk(state), size, state.scroll, state.lines, state.partial, colors, layout.height);
            if state.desk.picker == Picker.Closed && visible_desk(state).pane != Pane.Graph {
                while visible_desk(state).pane == Pane.Chat && state.desk.earlier > 0
                    && transcript_cache.needs_earlier(size, state.scroll, layout.height) {
                    let page = history.transcript(state.desk.session, 0, state.desk.earlier, Some(TranscriptPageSize));
                    let desk = state.desk;
                    state = state { desk = desk { earlier = page.earlier, turns = page.messages.iter().map(turn).collect().extend(desk.turns) } };
                    transcript_cache = transcript_cache.prepend(state.desk.turns, page.messages.len())
                        .project(state.desk, size, state.scroll, state.lines, state.partial, colors, layout.height);
                }
                state = state { scroll = transcript_cache.limit(size, state.scroll, layout.height) };
            }
        }
        let graph = state.desk.pane == Pane.Graph && state.desk.picker == Picker.Closed
            && state.input != InputMode.Reply && state.input != InputMode.Ended;
        if echo {
            let (body, next) = transcript_cache.viewport(size, state.scroll, colors, screen.base, layout.height);
            let label = status(state, tick);
            let editor = nomo.adapters.tui.view.editor(state.desk, size, state.draft.left, state.draft.right, label, colors, state.completion, starts_with(before.draft.left, "/"), layout);
            let progress = nomo.adapters.tui.view.progress(visible_desk(state), size, label, colors, layout.height);
            screen = Screen { base = next, editor, status = progress };
            selection.present(terminal, body + editor.ansi.utf8 + progress.ansi.utf8, screen);
        } else if redraw {
            let next = if graph {
                let current = compose(state.dashboard, state.desk, size, "nomo", colors, true);
                scene = Some(current);
                current.background.over(animate(current, tick))
            } else { render(state, size, tick, colors, transcript_cache, layout) };
            screen = Screen.new(next);
            selection.present(terminal, next.ansi.utf8, screen);
        } else if graph {
            let current = scene.unwrap();
            let movement = animate(current, tick);
            screen = screen { base = current.background, status = movement };
            selection.present(terminal, movement.ansi.utf8, screen);
        } else if state.scroll != before.scroll && state.desk.picker == Picker.Closed && size.columns >= 64 && size.rows >= 18 {
            let (output, next) = transcript_cache.viewport(size, state.scroll, colors, screen.base, layout.height);
            screen = screen { base = next };
            selection.present(terminal, output, screen);
            if edit && state.draft != before.draft {
                let editor = nomo.adapters.tui.view.editor(state.desk, size, state.draft.left, state.draft.right, status(state, tick), colors, state.completion, starts_with(before.draft.left, "/"), layout);
                screen = screen { editor };
                selection.present(terminal, editor.ansi.utf8, screen);
            }
        } else if edit {
            let editor = nomo.adapters.tui.view.editor(state.desk, size, state.draft.left, state.draft.right, status(state, tick), colors, state.completion, starts_with(before.draft.left, "/"), layout);
            screen = screen { editor };
            selection.present(terminal, editor.ansi.utf8, screen);
        } else if state.input == InputMode.Running || state.input == InputMode.Starting {
            let status = nomo.adapters.tui.view.progress(visible_desk(state), size, status(state, tick), colors, layout.height);
            screen = screen { status };
            selection.present(terminal, status.ansi.utf8, screen);
        }
        if input_count > 0 || echo || redraw || graph || moved || edit || state.input == InputMode.Running || state.input == InputMode.Starting {
            std.terminal.flush(terminal);
        }
        match after_paint {
            Some(request) => {
                control.set(false);
                control.clear_activity();
                std.io.eprintln("NOMO_TUI_REQUEST");
                perform InterfaceInbox.submit(request);
                after_paint = None();
            },
            None() => (),
        }
    }
    if opened {
        match state.restart {
            Some(model) => {
                if !review(terminal, ["Switch this conversation to " + model], size, colors) {
                    state = state { restart = None() };
                }
            },
            None() => (),
        }
        nomo.adapters.tui.terminal.close(terminal);
    }
    return state;
}

public flow run<S ~ WorkbenchStore, R ~ TranscriptReader, F ~ ProjectFileSource>(project: string, args: Array<string>, body: WorkerTask, drafts: S, history: R, files: F, control: TurnControl, keep_model: bool = false) -> Outcome ![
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
    Terminal.open, Terminal.close, Terminal.size, Terminal.read_event, Terminal.write, Terminal.flush,
    Error<std.terminal.TerminalError>
] {
    let draft = drafts.load(project).unwrap_or(Draft { left = "", right = "" });
    drafts.save(project, Draft { left = "", right = "" });
    return std.resource.scope(() => {
        var queue: Array<Event> = [];
        var requests: Array<Request> = [];
        var answers: Array<string> = [];
        var handoff = false;
        var acknowledged = false;
        // The root stays parked in task_run while serving worker publications.
        // The synchronous UI owner accesses the same queues in its own handler.
        let from_worker: ![WorkerInbox => []] = handler {
            WorkerInbox.publish(event) => {
                queue = queue.push(event);
                ()
            };
            WorkerInbox.take() => {
                let value = requests.get(0);
                requests = requests.iter().skip(1).collect();
                value
            };
            WorkerInbox.take_answer() => {
                let value = answers.get(0);
                answers = answers.iter().skip(1).collect();
                value
            };
            WorkerInbox.handoff(value) => {
                handoff = value;
                ()
            };
            WorkerInbox.acknowledged_handoff() => acknowledged;
        };
        let from_ui: ![InterfaceInbox => []] = handler {
            InterfaceInbox.drain() => {
                let events = queue;
                queue = [];
                events
            };
            InterfaceInbox.submit(request) => {
                requests = requests.push(request);
                ()
            };
            InterfaceInbox.answer(text) => {
                answers = answers.push(text);
                ()
            };
            InterfaceInbox.requested_handoff() => handoff;
            InterfaceInbox.acknowledge(value) => {
                acknowledged = value;
                ()
            };
        };
        let state = handle {
            task_run((scheduler: SchedulerHandle) => {
                let work: WorkerTask = () => {
                    let status = body();
                    perform WorkerInbox.publish(Event.Completed(status));
                    return status;
                };
                let worker = task_start(work);
                let state = interact(initial(project, args, draft), history, drafts, files, control,
                    option(args, "--gui-default-model", option(args, "--gui-model", "MiniMax-M3.1-Flash")),
                    keep_model || option(args, "--gui-override", "false") == "true") with from_ui;
                perform InterfaceLifetime.close(state)
            })
        } with {
            InterfaceLifetime.close(state) => finish state;
        } with from_worker;
        drafts.save(if state.desk.session == "" { project } else { state.desk.session }, state.message_draft.unwrap_or(state.draft));
        match state.restart {
            Some(model) => {
                return Outcome.Restart(model, state.desk.session, state.remember_model);
            },
            None() => {
                return Outcome.Exited(state.exit.unwrap_or(0));
            },
        }
    });
}
