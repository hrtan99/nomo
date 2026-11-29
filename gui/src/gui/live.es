module gui.live;

import gui.state.{Agent, Dashboard, Status};
import gui.workspace.{Desk, Pane, Picker, Action, navigate, receive, single_line};
import gui.theme.{AutoTheme, Palette, palette};
import gui.view.{Scene, Size, animate, compose};
import std.command.{Command as ChildCommand, DefaultCommandSandbox, ExitStatus, PtyEvent, PtyHandle, PtySize, start_pty};
import std.codec.text.{MalformedInput, utf8_decode, utf8_encode};
import std.effects.{Command, Terminal, Fs};
import std.runtime.time.Duration;
import std.task.{Async, run as task_run, start as task_start};
import std.task.scheduler.SchedulerHandle;
import std.terminal.{KeyCode, KeyKind, KeyModifier, TerminalEvent, TerminalSession};
import std.text.{contains, get_byte_slice, replace, split_iter, starts_with};
import std.text.unicode.grapheme_indices;

// A sole reader owns the child PTY cursor. The UI drains its event inbox;
// animation timeouts never cancel or race an output read.
effect Inbox {
    action publish(event: PtyEvent) -> unit;
    action drain() -> Array<PtyEvent>;
}

enum InputMode {
    Starting,
    Prompt,
    Reply,
    Running,
    Approval,
    Ended
}
type Draft = {
    left: string,
    right: string
};
type Session = {
    dashboard: Dashboard,
    lines: Array<string>,
    partial: string,
    pending: bytes,
    draft: Draft,
    input: InputMode,
    exit: Option<i32>,
    scroll: usize,
    desk: Desk,
    restart: bool,
};

flow option(args: Array<string>, name: string, fallback: string) -> string {
    return match args.iter().position(item => item == name) {
        Some(at) => args.get(at + 1).unwrap(),
        None() => fallback,
    };
}

// These public display settings belong to the GUI, not the native application.
flow application_args(args: Array<string>) -> Array<string> {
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

flow collect(child: PtyHandle) -> unit {
    while true {
        let event = child.read(16384);
        perform Inbox.publish(event);
        match event {
            PtyEvent.Output(_) => (),
            _ => {
                return;
            },
        }
    }
}

flow initial(args: Array<string>) -> Session {
    let index = args.iter().position(item => item == "--workspace").unwrap();
    let project = args.get(index + 1).unwrap();
    let desk = gui.workspace.empty();
    return Session {
        dashboard = Dashboard {
            project,
            title = "Opening workspace",
            demo = false,
            agents = [
                Agent {
                    id = "nomo",
                    label = "Nomo",
                    model = option(args, "--gui-model", "MiniMax-M3.1-Flash"),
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
        pending = bytes {
            data = []
        },
        draft = Draft {
            left = "",
            right = ""
        },
        input = InputMode.Starting,
        exit = None(),
        scroll = 0,
        desk = desk {
            model = option(args, "--gui-model", "MiniMax-M3.1-Flash"),
            service = option(args, "--gui-service", "https://api.minimax.cn/v1"),
            models = std.text.split(option(args, "--gui-models", ""), ",")
                .iter().map(name => std.text.trim(name)).filter(name => name != "").collect(),
        },
        restart = false,
    };
}

flow label(input: InputMode) -> string {
    return match input {
        InputMode.Starting => "OPENING",
        InputMode.Prompt => "READY",
        InputMode.Reply => "INPUT REQUESTED",
        InputMode.Running => "WORKING",
        InputMode.Approval => "INPUT REQUESTED",
        InputMode.Ended => "SESSION ENDED",
    };
}

flow observed(state: Session, mode: InputMode) -> Session {
    let agent = state.dashboard.agents.get(0).unwrap();
    let status = match mode {
        InputMode.Starting => Status.Working,
        InputMode.Running => Status.Working,
        InputMode.Approval => Status.Blocked,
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
        dashboard = gui.state.update(state.dashboard, gui.state.Event.AgentChanged(changed)),
    };
}

// Retain only an unfinished final UTF-8 scalar; std decodes the complete bytes.
flow text_end(data: bytes) -> usize {
    if data.length == 0 {
        return 0;
    }
    var start = data.length - 1;
    var continuation: usize = 0;
    while start > 0 && data[start] >= 128 && data[start] <= 191 && continuation < 3 {
        start = start - 1;
        continuation = continuation + 1;
    }
    let lead = data[start];
    let width: usize = if lead >= 194 && lead <= 223 {
        2
    }
    else if lead >= 224 && lead <= 239 {
        3
    }
    else if lead >= 240 && lead <= 244 {
        4
    } else {
        1
    };
    return if width > data.length - start {
        start
    } else {
        data.length
    };
}

flow output(state: Session, data: bytes, final: bool) -> Session {
    let joined = state.pending + data;
    let end = if final {
        joined.length
    } else {
        text_end(joined)
    };
    let decoded = utf8_decode(joined[0, end), MalformedInput.Replace).unwrap();
    let received = state.partial + replace(decoded, "\r", "");
    var next = state;
    var partial = "";
    var first = true;
    for part in split_iter(received, "\n") {
        if !first {
            match std.text.strip_prefix(partial, "\u{1e}NOMO_WORKSPACE ") {
                Some(json) => {
                    let desk = receive(next.desk, json);
                    if next.desk.session != desk.session {
                        next = next { scroll = 0, lines = [] };
                    }
                    next = observed(next { desk, dashboard = next.dashboard { title = desk.title } }, InputMode.Prompt);
                },
                None() => {
                    if partial == "\u{1e}NOMO_INPUT" {
                        if next.input != InputMode.Prompt {
                            next = observed(next, InputMode.Reply);
                        }
                    } else if partial != "nomo> " && partial != "" {
                        next = next { lines = next.lines.push(partial) };
                    }
                },
            }
        }
        partial = part;
        first = false;
    }
    next = next { partial, pending = joined[end, joined.length) };
    if next.input != InputMode.Prompt && contains(received, "Type `yes` to approve:") {
        next = observed(next, InputMode.Approval);
    }
    let agent = next.dashboard.agents.get(0).unwrap();
    let skip = if next.lines.len() > 3 {
        next.lines.len() - 3
    } else {
        0
    };
    next = next {
        dashboard = gui.state.update(
            next.dashboard,
            gui.state.Event.AgentChanged(agent {
                output = next.lines.iter().skip(skip).collect(),
            })
        ),
    };
    return next;
}

flow events(state: Session, incoming: Array<PtyEvent>) -> Session {
    var next = state;
    for event in incoming {
        match event {
            PtyEvent.Output(data) => {
                next = output(next, data, false);
            },
            PtyEvent.Exited(status) => {
                let code = match status {
                    ExitStatus.Code(value) => value,
                    ExitStatus.Signal(value) => 128 + value,
                };
                next = output(next, bytes {
                    data = []
                }, true);
                if code != 0 {
                    let diagnostic = gui.failure.describe();
                    if diagnostic != "" {
                        next = next { lines = next.lines.push(diagnostic) };
                    }
                }
                next = observed(next {
                    exit = Some(code)
                }, InputMode.Ended);
            },
            PtyEvent.Stopped => {
                next = output(next, bytes {
                    data = []
                }, true);
                next = observed(next {
                    exit = Some(130)
                }, InputMode.Ended);
            },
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

flow send(state: Session, child: PtyHandle) -> Session {
    let text = state.draft.left + state.draft.right;
    if text == "" && state.input == InputMode.Prompt {
        return state;
    }
    if state.input == InputMode.Starting || state.input == InputMode.Running {
        return state;
    }
    if (state.input == InputMode.Approval || state.input == InputMode.Reply) && contains(text, "\n") {
        return state {
            lines = state.lines.push("This prompt expects one line. Edit the draft, then press Enter.")
        };
    }
    let prompt = state.input == InputMode.Prompt && (!starts_with(text, "/") || contains(text, "\n"));
    if prompt && !state.desk.unresolved.is_empty() {
        return state { desk = state.desk { picker = Picker.Recovery, cursor = 0 } };
    }
    let input = if prompt {
        "/prompt " + std.json.stringify(std.json.JsonValue.String(text)).unwrap()
    } else {
        text
    };
    child.write(utf8_encode(input + "\n"));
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
            lines = state.lines.push(
                "› "
                    + text
            ),
            dashboard = gui.state.update(state.dashboard, gui.state.Event.AgentChanged(agent {
                task = text
            })),
        },
        InputMode.Running
    );
}

flow render(state: Session, size: Size, tick: usize, colors: Palette) -> string {
    return gui.view.conversation(
        state.dashboard,
        if state.input == InputMode.Approval || state.input == InputMode.Reply || state.input == InputMode.Ended {
            state.desk { pane = Pane.Activity }
        } else { state.desk },
        size,
        state.lines,
        if starts_with(state.partial, "\u{1e}") { "" } else { state.partial },
        state.draft.left,
        state.draft.right,
        label(state.input),
        state.scroll,
        tick,
        colors
    );
}

flow interact(terminal: TerminalSession, child: PtyHandle, initial: Session, dimensions: PtySize) -> Session {
    var theme = AutoTheme.open(terminal);
    var colors = palette(theme.appearance);
    var state = initial;
    var size = Size {
        columns = dimensions.cols,
        rows = dimensions.rows
    };
    var tick: usize = 0;
    var quitting = false;
    std.terminal.write(terminal, utf8_encode(render(state, size, tick, colors)));
    var scene: Option<Scene> = None();
    while true {
        let incoming = perform Inbox.drain();
        var redraw = !incoming.is_empty();
        state = events(state, incoming);
        if state.exit == Some(0) || (quitting && state.exit != None()) {
            return state;
        }
        let before = state;
        var event = std.terminal.read_event(terminal, Some(Duration {
            millis = 80
        }));
        var input: Array<TerminalEvent> = [];
        while event != None() {
            input = input.push(event.unwrap());
            event = std.terminal.read_event(terminal, Some(Duration {
                millis = 0
            }));
        }
        tick = tick + 1;
        if input.is_empty() {
            theme = theme.timeout(terminal);
        }
        var edit = false;
        for event in input {
            match event {
                TerminalEvent.Unknown(data) => {
                    let next = theme.observe(data);
                    if next.appearance != theme.appearance {
                        theme = next;
                        colors = palette(theme.appearance);
                        redraw = true;
                    }
                    continue;
                },
                TerminalEvent.Resize(value) => {
                    redraw = true;
                    size = Size {
                        columns = value.cols,
                        rows = value.rows
                    };
                    if state.exit == None() {
                        child.resize(PtySize {
                            cols = value.cols,
                            rows = value.rows
                        });
                    }
                },
                TerminalEvent.Paste(text) => {
                    if (state.desk.picker == Picker.Folder || state.desk.picker == Picker.ModelName) && single_line(text) {
                        state = state { desk = state.desk { path = state.desk.path + text } };
                    } else if state.desk.picker == Picker.Closed {
                        state = state {
                            desk = state.desk { pane = if state.desk.pane == Pane.Graph { Pane.Chat } else { state.desk.pane } },
                            draft = state.draft { left = state.draft.left + text }
                        };
                    }
                },
                TerminalEvent.Key(key) => {
                    if key.kind == KeyKind.Release {
                        continue;
                    }
                    let ctrl = key.modifiers.contains(KeyModifier.Ctrl);
                    if ctrl && key.code == KeyCode.Char('q') {
                        if state.exit != None() {
                            return state;
                        }
                        child.write(utf8_encode(if state.input == InputMode.Prompt {
                            "/quit\n"
                        } else {
                            "\u{3}"
                        }));
                        quitting = true;
                    } else if ctrl && key.code == KeyCode.Char('c') {
                        if state.exit == None() {
                            child.write(utf8_encode("\u{3}"));
                        }
                    } else {
                        let (desk, action) = navigate(state.desk, key.code, ctrl, state.input == InputMode.Prompt);
                        state = state { desk, scroll = if desk.pane != state.desk.pane { 0 } else { state.scroll } };
                        match action {
                            Action.Model(name) => {
                                if name != state.desk.model {
                                    child.write(utf8_encode("/quit\n"));
                                    state = observed(state {
                                        desk = desk { model = name }, restart = true
                                    }, InputMode.Running);
                                    quitting = true;
                                }
                            },
                            _ => (),
                        }
                        let command = match action {
                            Action.Open(path) => "/open " + path,
                            Action.Resume(id) => "/resume " + id,
                            Action.Resolve(id) => "/resolve-run " + id
                                + " Closed the unfinished model turn from the recovery panel; retain its history and do not replay it.",
                            Action.NewChat => "/new",
                            _ => ""
                        };
                        if action != Action.Pass {
                            if command != "" && single_line(command) {
                                child.write(utf8_encode(command + "\n"));
                                state = observed(state {
                                    desk = desk { pane = Pane.Chat },
                                    draft = match action {
                                        Action.Resolve(_) => state.draft,
                                        _ => Draft { left = "", right = "" },
                                    }, scroll = 0
                                }, InputMode.Running);
                            }
                            edit = true;
                            continue;
                        }
                        if ctrl && key.code == KeyCode.Char('u') {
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
                                        return state;
                                    }
                                    if key.modifiers.contains(KeyModifier.Shift) {
                                        state = state {
                                            draft = state.draft {
                                                left = state.draft.left + "\n"
                                            }
                                        };
                                    } else {
                                        state = send(state, child);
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
        redraw = redraw || state.input != before.input || state.scroll != before.scroll
            || state.desk.pane != before.desk.pane || state.desk.picker != before.desk.picker
            || state.desk.cursor != before.desk.cursor;
        let graph = state.desk.pane == Pane.Graph && state.desk.picker == Picker.Closed
            && state.input != InputMode.Reply && state.input != InputMode.Approval && state.input != InputMode.Ended;
        if redraw {
            if graph {
                let current = compose(state.dashboard, size, "nomo", colors, true);
                scene = Some(current);
                std.terminal.write(terminal, utf8_encode(current.background + animate(current, tick)));
            } else {
                std.terminal.write(terminal, utf8_encode(render(state, size, tick, colors)));
            }
        } else if graph {
            std.terminal.write(terminal, utf8_encode(animate(scene.unwrap(), tick)));
        } else if edit {
            std.terminal.write(terminal, utf8_encode(gui.view.editor(
                state.desk, size, state.draft.left, state.draft.right, label(state.input), colors
            )));
        } else if state.input == InputMode.Running || state.input == InputMode.Starting {
            std.terminal.write(terminal, utf8_encode(gui.view.live_tick(size, tick, colors)));
        }
        std.terminal.flush(terminal);
    }
    return state;
}

public flow run(args: Array<string>) -> i32 ![
    Async,
    Command.start_pty<DefaultCommandSandbox>,
    Command.read_pty<DefaultCommandSandbox>,
    Command.write_pty<DefaultCommandSandbox>,
    Command.resize_pty<DefaultCommandSandbox>,
    Command.stop_pty<DefaultCommandSandbox>,
    Fs.read<gui.failure.TraceRoot>,
    Terminal.open,
    Terminal.close,
    Terminal.size,
    Terminal.read_event,
    Terminal.write,
    Terminal.flush,
    Error<std.command.PtyError>,
    Error<std.terminal.TerminalError>,
    Error<std.resource.ResourceError>,
    Error<IndexError>,
    Error<BudgetExceeded>
] {
    return std.resource.scope(
        () => {
            let terminal = std.terminal.open();
            var state = initial(args);
            let launch_arguments = application_args(args);
            var arguments = launch_arguments;
            var instance: usize = 0;
            while true {
                let dimensions = std.terminal.size(terminal);
                let size = PtySize { cols = dimensions.cols, rows = dimensions.rows };
                let argv = ["/workspace/scripts/gui-terminal-transport", "--child", state.desk.model,
                    std.text.from_usize(instance)].extend(arguments);
                let child = start_pty(ChildCommand.new("/bin/bash", argv), DefaultCommandSandbox, size);
                var queue: Array<PtyEvent> = [];
                let inbox = handler {
                    Inbox.publish(event) => {
                        queue = queue.push(event);
                        ()
                    };
                    Inbox.drain() => {
                        let output = queue;
                        queue = [];
                        output
                    };
                };
                let started = state;
                state = task_run(
                    (scheduler: SchedulerHandle) => {
                        let reader = task_start(() => collect(child));
                        // Drain the sole reader before replacing a native Host.
                        return interact(terminal, child, started, size);
                    }
                ) with inbox;
                if !state.restart || state.exit != Some(0) { break; }
                arguments = ["--workspace", state.dashboard.project, "--id", state.desk.session];
                match launch_arguments.iter().position(item => item == "--check" || starts_with(item, "--check=")) {
                    Some(at) => { arguments = arguments.extend(launch_arguments.iter().skip(at).collect()); },
                    None() => (),
                }
                let agent = state.dashboard.agents.get(0).unwrap();
                state = observed(state {
                    exit = None(), restart = false, partial = "", pending = bytes { data = [] },
                    dashboard = state.dashboard { agents = [agent { model = state.desk.model }] }
                }, InputMode.Starting);
                instance = instance + 1;
            }
            std.terminal.write(terminal, utf8_encode("\u{1b}[0m"));
            std.terminal.close(terminal);
            return state.exit.unwrap();
        }
    );
}
