module nomo.adapters.tui.controller;

import nomo.adapters.tui.selection.Pointer;
import nomo.adapters.tui.state.{Agent, Dashboard, Status};
import nomo.adapters.tui.workspace.{Desk, Pane, Picker, Action, navigate, receive, single_line};
import nomo.adapters.tui.theme.{AutoTheme, Palette, palette};
import nomo.adapters.tui.view.{Frame, Scene, Size, TranscriptCache, animate, compose};
import nomo.application.conversation.ports.{ApplicationEvent, ApplicationEvents, ApplicationRequests, WorkspaceSnapshot};
import nomo.domain.commands.Command as Request;
import nomo.adapters.cli.input.command as parse_command;
import nomo.application.scope.NativeInteraction;
import nomo.application.resources.{ProjectRoot, LaunchRoot};
import std.effects.{Command, Fs, Terminal};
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
public spec DraftStore {
    flow load(self, workspace: string) -> Draft ![Memory, Error<StorageError>];
    flow save(self, workspace: string, draft: Draft) -> unit ![Memory, Error<StorageError>, Error<MemoryConflict>];
}

public enum Outcome {
    Exited(i32),
    Restart(string, string),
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
            None() => sleep(Duration.from_millis(10)),
        }
    }
    return None();
}

public flow next_answer() -> string {
    perform WorkerInbox.publish(Event.Reply);
    while true {
        match perform WorkerInbox.take_answer() {
            Some(value) => { return value + "\n"; },
            None() => sleep(Duration.from_millis(10)),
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
enum Progress { Idle, Thinking(Instant), Working(Instant), Complete(Duration) }
type Session = {
    dashboard: Dashboard,
    lines: Array<string>,
    partial: string,
    draft: Draft,
    input: InputMode,
    exit: Option<i32>,
    scroll: usize,
    desk: Desk,
    restart: Option<string>,
    progress: Progress,
};

flow option(args: Array<string>, name: string, fallback: string) -> string {
    return match args.iter().position(item => item == name) {
        Some(at) => args.get(at + 1).unwrap(),
        None() => fallback,
    };
}

// These public display settings belong to the GUI, not the native application.
public flow application_args(args: Array<string>) -> Array<string> {
    var result: Array<string> = [];
    var at: usize = 0;
    while at < args.len() {
        let value = args.get(at).unwrap();
        if value == "--gui-model" || value == "--gui-service" || value == "--gui-models" {
            at = at + 2;
        } else {
            result = result.push(value);
            at = at + 1;
        }
    }
    return result;
}

flow initial(args: Array<string>, draft: Draft) -> Session {
    let index = args.iter().position(item => item == "--workspace").unwrap();
    let project = args.get(index + 1).unwrap();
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
        draft,
        input = InputMode.Starting,
        exit = None(),
        scroll = 0,
        desk = desk {
            model, service,
            models = nomo.adapters.tui.workspace.model_list(model, service, option(args, "--gui-models", "")),
        },
        restart = None(),
        progress = Progress.Idle,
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
        let frames = ["◐", "◓", "◑", "◒"];
        let text = match state.progress {
            Progress.Thinking(start) => "Thinking…  ·  " + nomo.adapters.tui.workspace.duration_text(elapsed(start)),
            Progress.Working(start) => "Working…  ·  " + nomo.adapters.tui.workspace.duration_text(elapsed(start)),
            _ => label(state.input),
        };
        return frames.get(tick / 3 % frames.len()).unwrap() + " " + text;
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
        _ => None(),
    };
    return match duration {
        Some(value) => {
            let assistant = if match state.progress { Progress.Thinking(_) => true, _ => false } {
                match state.desk.turns.iter().last() {
                    Some(item) => if item.role == "assistant" { Some(state.desk.turns.len() - 1) } else { None() },
                    None() => None(),
                }
            } else { None() };
            let turns = state.desk.turns.iter().enumerate().map(pair => {
                let (index, item) = pair;
                return if Some(index) == assistant { item { elapsed = Some(value) } } else { item };
            }).collect();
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

flow events(state: Session, incoming: Array<Event>) -> Session {
    var next = state;
    for event in incoming {
        match event {
            Event.Workspace(frame) => {
                let desk = receive(next.desk, nomo.adapters.tui.workspace.Snapshot {
                    session = frame.session, title = frame.title, projects = frame.projects,
                    sessions = frame.sessions.iter().map(item => nomo.adapters.tui.workspace.Choice { id = item.id, title = item.title }).collect(),
                    unresolved = frame.unresolved.iter().map(item => nomo.adapters.tui.workspace.Choice { id = item.id, title = item.title }).collect(),
                    reset = frame.reset,
                    messages = frame.messages.iter().map(item => nomo.adapters.tui.workspace.Turn { role = item.role, text = item.text, elapsed = None() }).collect(),
                });
                let failed = !frame.reset && frame.messages.iter().last().map(item => item.role == "error").unwrap_or(false);
                next = next { desk = if failed { desk { pane = Pane.Chat } } else { desk },
                    scroll = if frame.reset || failed { 0 } else { next.scroll },
                    progress = if failed { Progress.Idle } else { next.progress },
                    dashboard = next.dashboard { title = frame.title } };
            },
            Event.Output(text) => { next = append_output(next, text); },
            Event.Ready => { next = observed(finished(next), InputMode.Prompt); },
            Event.Reply => { next = observed(next, InputMode.Reply); },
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

flow send(state: Session) -> Session {
    let text = state.draft.left + state.draft.right;
    if text == "" && state.input == InputMode.Prompt {
        return state;
    }
    if state.input == InputMode.Starting || state.input == InputMode.Running {
        return state;
    }
    if state.input == InputMode.Reply && contains(text, "\n") {
        return state {
            lines = state.lines.push("This prompt expects one line. Edit the draft, then press Enter.")
        };
    }
    if state.input == InputMode.Prompt && std.text.trim(text) == "/model" {
        return state { desk = state.desk { picker = Picker.Models, path = "", cursor = 0 }, draft = Draft { left = "", right = "" } };
    }
    let prompt = state.input == InputMode.Prompt && (!starts_with(text, "/") || contains(text, "\n"));
    if prompt && !state.desk.unresolved.is_empty() {
        return state { desk = state.desk { picker = Picker.Recovery, cursor = 0 } };
    }
    if state.input == InputMode.Reply {
        perform InterfaceInbox.answer(text);
    } else {
        perform InterfaceInbox.submit(if prompt { Request.Ask(text) } else { parse_command(text) });
    }
    let agent = state.dashboard.agents.get(0).unwrap();
    return observed(
        state {
            draft = Draft {
                left = "",
                right = ""
            },
            desk = if prompt { state.desk { pending = text, pane = Pane.Chat } }
                else if state.input == InputMode.Prompt { state.desk { pane = Pane.Activity } }
                else { state.desk },
            scroll = 0,
            progress = if prompt { Progress.Thinking(monotonic()) } else { Progress.Working(monotonic()) },
            lines = state.lines.push(
                "› "
                    + text
            ),
            dashboard = nomo.adapters.tui.state.update(state.dashboard, nomo.adapters.tui.state.Event.AgentChanged(agent {
                task = text
            })),
        },
        InputMode.Running
    );
}

flow dispatch(state: Session, desk: Desk, action: Action) -> Session {
    let request = match action {
        Action.Open(path) => Some(Request.Open(path)),
        Action.Resume(id) => Some(Request.Resume(Some(id))),
        Action.Resolve(id) => Some(Request.ResolveRun(id, "Closed the unfinished model turn from the recovery panel; retain its history and do not replay it.")),
        Action.NewChat => Some(Request.New("")),
        Action.Model(name) => if name != state.desk.model { Some(Request.Quit) } else { None() },
        _ => None(),
    };
    let next = state { desk, scroll = if desk.pane != state.desk.pane { 0 } else { state.scroll } };
    return match request {
        Some(value) => {
            perform InterfaceInbox.submit(value);
            observed(next {
                desk = desk { pane = Pane.Chat },
                restart = match action { Action.Model(name) => Some(name), _ => state.restart },
                draft = match action {
                    Action.Resolve(_) => state.draft,
                    Action.Model(_) => state.draft,
                    Action.Open(_) => state.draft,
                    _ => Draft { left = "", right = "" },
                },
                scroll = 0,
                progress = Progress.Working(monotonic()),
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

flow render(state: Session, size: Size, tick: usize, colors: Palette, cache: TranscriptCache) -> Frame {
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
        tick,
        colors,
        Some(cache)
    );
}

effect InterfaceLifetime {
    action close(state: Session) -> Session;
}

flow interact(initial: Session) -> Session {
    var terminal = nomo.adapters.tui.terminal.open();
    let dimensions = std.terminal.size(terminal);
    var opened = true;
    var selecting = false;
    var pointer = Pointer.idle();
    var preview_start: usize = 0;
    var theme = AutoTheme.open(terminal);
    var colors = palette(theme.appearance);
    var state = initial;
    var size = Size {
        columns = dimensions.cols,
        rows = dimensions.rows
    };
    var tick: usize = 0;
    let terminal_defaults = std.terminal.DefaultTerminalOptions;
    let input_batch_limit = terminal_defaults.max_pending_events;
    var scrolling = false;
    var transcript_cache = TranscriptCache.empty().project(visible_desk(state), size, state.scroll, state.lines, state.partial, colors);
    let opening = render(state, size, tick, colors, transcript_cache);
    var displayed = opening;
    var editor_frame = Frame.empty();
    var status_frame = Frame.empty();
    std.terminal.write(terminal, opening.ansi.utf8);
    var scene: Option<Scene> = None();
    while true {
        let incoming = perform InterfaceInbox.drain();
        var redraw = !incoming.is_empty();
        state = events(state, incoming);
        if state.exit != None() { break; }
        let handoff = perform InterfaceInbox.requested_handoff();
        if handoff && opened {
            selecting = false;
            pointer = Pointer.idle();
            nomo.adapters.tui.terminal.close(terminal);
            opened = false;
            for line in state.lines.iter().skip(preview_start) { std.io.println(line); }
            if state.partial != "" { std.io.print(state.partial); }
            std.io.println("Nomo · native Host approval / operation. The workspace resumes afterward.");
            preview_start = state.lines.len();
            perform InterfaceInbox.acknowledge(true);
        } else if !handoff && !opened {
            terminal = nomo.adapters.tui.terminal.open();
            opened = true;
            theme = AutoTheme.open(terminal);
            colors = palette(theme.appearance);
            redraw = true;
            perform InterfaceInbox.acknowledge(false);
        }
        if !opened { sleep(Duration.from_millis(10)); continue; }

        let before = state;
        var event = std.terminal.read_event(terminal, Some(Duration {
            millis = 80
        }));
        tick = tick + 1;
        if event == None() {
            theme = theme.timeout(terminal);
        }
        var edit = false;
        var batch_limit = input_batch_limit;
        var input_count: usize = 0;
        while event != None() {
            let current = event.unwrap();
            input_count = input_count + 1;
            // Keep one next event, not a growing array. Stop fetching at the
            // frame boundary; the Host retains further input under backpressure.
            batch_limit = nomo.adapters.tui.terminal.frame_limit(current, scrolling, batch_limit);
            if batch_limit < input_batch_limit { scrolling = true; }
            event = if input_count < batch_limit {
                std.terminal.read_event(terminal, Some(Duration { millis = 0 }))
            } else { None() };
            if pointer.dragging() && nomo.adapters.tui.terminal.superseded_drag(current, event) { continue; }
            let (next_selection, consumed) = nomo.adapters.tui.terminal.selection_input(terminal, current, selecting, size.columns, size.rows);
            if pointer.interrupted(current) {
                redraw = redraw || pointer.dragging();
                pointer = Pointer.idle();
            }
            if selecting && !next_selection {
                redraw = true;
                pointer = Pointer.idle();
            }
            selecting = next_selection;
            if consumed { continue; }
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
                TerminalEvent.Paste(text) => {
                    if (state.desk.picker == Picker.Folder || state.desk.picker == Picker.ModelName || state.desk.picker == Picker.Models) && single_line(text) {
                        state = state { desk = state.desk { path = state.desk.path + text, cursor = 0 } };
                    } else if state.desk.picker == Picker.Closed {
                        state = state {
                            desk = state.desk { pane = if state.desk.pane == Pane.Graph { Pane.Chat } else { state.desk.pane } },
                            draft = state.draft { left = state.draft.left + text }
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
                                state = dispatch(state, desk, action);
                            } else if rows < 0 { state = state { scroll = state.scroll + 3 }; }
                            else if rows > 0 { state = state { scroll = if state.scroll > 3 { state.scroll - 3 } else { 0 } }; }
                            continue;
                        },
                        None() => {
                            let panels = visible_desk(state).pane != Pane.Graph || state.desk.picker != Picker.Closed;
                            let frame = if pointer.needs_frame(mouse) {
                                Some(displayed.over(editor_frame).over(status_frame))
                            } else { None() };
                            let (next_pointer, click, restore) = pointer.mouse(terminal, mouse, size, panels, frame);
                            pointer = next_pointer;
                            redraw = redraw || restore;
                            if !click { continue; }
                            if panels {
                                let (desk, action) = nomo.adapters.tui.view.point(state.desk, size, x, y, state.input == InputMode.Prompt);
                                state = dispatch(state, desk, action);
                            } else if y == size.rows { state = state { desk = state.desk { pane = Pane.Chat } }; }
                        },
                    }
                },
                TerminalEvent.Key(key) => {
                    if key.kind == KeyKind.Release {
                        continue;
                    }
                    let ctrl = key.modifiers.contains(KeyModifier.Ctrl);
                    if ctrl && (key.code == KeyCode.Char('q') || key.code == KeyCode.Char('c')) {
                        if state.input == InputMode.Prompt {
                            perform InterfaceInbox.submit(Request.Quit);
                            state = observed(state, InputMode.Running);
                        } else {
                            state = state { exit = Some(0) };
                        }
                    } else {
                        let (desk, action) = navigate(state.desk, key.code, ctrl, state.input == InputMode.Prompt);
                        state = dispatch(state, desk, action);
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
                                        state = send(state);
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
                                    if !ctrl {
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
                },
                _ => (),
            }
            edit = true;
        }
        if input_count < batch_limit { scrolling = false; }
        if selecting { continue; }
        if pointer.dragging() {
            pointer = pointer.paint(terminal);
            continue;
        }
        redraw = redraw || state.input != before.input
            || state.desk.pane != before.desk.pane || state.desk.picker != before.desk.picker
            || state.desk.cursor != before.desk.cursor
            || (state.desk.picker == Picker.Models && state.desk.path != before.desk.path);
        let moved = state.scroll != before.scroll;
        if moved || redraw {
            transcript_cache = transcript_cache.project(visible_desk(state), size, state.scroll, state.lines, state.partial, colors);
            if state.desk.picker == Picker.Closed && visible_desk(state).pane != Pane.Graph {
                state = state { scroll = transcript_cache.limit(size, state.scroll) };
            }
        }
        let graph = state.desk.pane == Pane.Graph && state.desk.picker == Picker.Closed
            && state.input != InputMode.Reply && state.input != InputMode.Ended;
        if redraw {
            let next = if graph {
                let current = compose(state.dashboard, size, "nomo", colors, true);
                scene = Some(current);
                current.background.over(animate(current, tick))
            } else { render(state, size, tick, colors, transcript_cache) };
            displayed = next;
            editor_frame = Frame.empty();
            status_frame = Frame.empty();
            std.terminal.write(terminal, next.ansi.utf8);
        } else if graph {
            let current = scene.unwrap();
            let movement = animate(current, tick);
            displayed = current.background;
            status_frame = movement;
            std.terminal.write(terminal, movement.ansi.utf8);
        } else if state.scroll != before.scroll && state.desk.picker == Picker.Closed && size.columns >= 64 && size.rows >= 18 {
            let (output, next) = transcript_cache.viewport(size, state.scroll, colors, displayed);
            displayed = next;
            std.terminal.write(terminal, output);
            if edit && state.draft != before.draft {
                editor_frame = nomo.adapters.tui.view.editor(state.desk, size, state.draft.left, state.draft.right, status(state, tick), colors);
                std.terminal.write(terminal, editor_frame.ansi.utf8);
            }
        } else if edit {
            editor_frame = nomo.adapters.tui.view.editor(state.desk, size, state.draft.left, state.draft.right, status(state, tick), colors);
            std.terminal.write(terminal, editor_frame.ansi.utf8);
        } else if state.input == InputMode.Running || state.input == InputMode.Starting {
            status_frame = nomo.adapters.tui.view.progress(size, status(state, tick), tick, colors);
            std.terminal.write(terminal, status_frame.ansi.utf8);
        }
        std.terminal.flush(terminal);
    }
    if opened { nomo.adapters.tui.terminal.close(terminal); }
    return state;
}

public flow run<S ~ DraftStore>(args: Array<string>, body: WorkerTask, drafts: S) -> Outcome ![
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
    let project = option(args, "--workspace", ".");
    let draft = drafts.load(project);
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
                let state = interact(initial(args, draft)) with from_ui;
                perform InterfaceLifetime.close(state)
            })
        } with {
            InterfaceLifetime.close(state) => finish state;
        } with from_worker;
        match state.restart {
            Some(model) => {
                drafts.save(project, state.draft);
                return Outcome.Restart(model, state.desk.session);
            },
            None() => {
                drafts.save(project, state.draft);
                return Outcome.Exited(state.exit.unwrap_or(0));
            },
        }
    });
}
