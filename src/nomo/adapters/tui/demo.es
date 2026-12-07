module nomo.adapters.tui.demo;

import nomo.adapters.tui.selection.{ClipboardWriter, Selection};
import nomo.adapters.tui.state.{NodeKind, Activity, Node, Dashboard, Link, Status};
import nomo.adapters.tui.workspace.{Action, Pane, Picker, navigate};
import nomo.adapters.tui.theme.{Appearance, AutoTheme, palette};
import nomo.adapters.tui.view.{Screen, Size, TranscriptCache, animate, compose};
import std.io.{IOError, print, println};
import std.runtime.time.Duration;
import std.terminal.{KeyCode, KeyKind, KeyModifier, TerminalEvent};
import std.text.parse_usize;

flow example() -> Dashboard {
    return Dashboard {
        project = "reading-room / build",
        title = "A quieter place to read.",
        demo = true,
        nodes = [
            Node {
                kind = NodeKind.Agent, id = "architect",
                label = "architect",
                model = "local / demo",
                status = Status.Complete,
                task = "Shape the reading experience",
                branch = "feat/reading-room",
                context_percent = None(),
                output = ["Plan accepted", "Assigned engine and storage"],
            },
            Node {
                kind = NodeKind.Agent, id = "storage",
                label = "storage",
                model = "sample model",
                status = Status.Complete,
                task = "Keep bookmarks and reading position",
                branch = "feat/reading-memory",
                context_percent = Some(23),
                output = ["Saved bookmark state", "Persistence checks passed"],
            },
            Node {
                kind = NodeKind.Agent, id = "engine",
                label = "engine",
                model = "sample model",
                status = Status.UsingTool("read_file · reader.es"),
                task = "Keep reading state uninterrupted",
                branch = "feat/reading-engine",
                context_percent = Some(25),
                output = [
                    "Read document state and navigation",
                    "Resolve the focus boundary",
                    "Prepare the state transition"
                ],
            },
            Node {
                kind = NodeKind.Agent, id = "review",
                label = "review",
                model = "sample model",
                status = Status.Working,
                task = "Review persistence and recovery",
                branch = "review/reading-memory",
                context_percent = Some(7),
                output = [
                    "Read the persistence changes",
                    "Inspect recovery behavior",
                    "Check bookmark restoration"
                ],
            },
            Node {
                kind = NodeKind.Agent, id = "interface",
                label = "interface",
                model = "sample model",
                status = Status.Waiting,
                task = "Compose a focused reading surface",
                branch = "feat/reading-surface",
                context_percent = None(),
                output = ["Waiting for engine", "No work has started"],
            },
            Node {
                kind = NodeKind.Tool(1), id = "read-reader", label = "read_file", model = "Tool call",
                status = Status.Working, task = "reader.es", branch = "", context_percent = None(), output = [],
            },
        ],
        links = [
            Link { source = "engine", target = "read-reader" },
            Link {
                source = "architect",
                target = "storage"
            },
            Link {
                source = "architect",
                target = "engine"
            },
            Link {
                source = "storage",
                target = "review"
            },
            Link {
                source = "engine",
                target = "interface"
            },
        ],
        activity = [
            Activity {
                time = "12:07",
                text = "plan accepted"
            },
            Activity {
                time = "12:10",
                text = "engine started"
            },
            Activity {
                time = "12:19",
                text = "storage complete"
            },
            Activity {
                time = "12:20",
                text = "review started"
            },
        ],
    };
}

type Options = {
    size: Size,
    frames: usize,
    bounded: bool,
    selected: string,
    demo: bool,
    export_frames: bool,
    help: bool,
};

flow options(args: Array<string>) -> Result<Options, string> {
    var config = Options {
        size = Size {
            columns = 132,
            rows = 48
        },
        frames = 120,
        bounded = false,
        selected = "engine",
        demo = false,
        export_frames = false,
        help = false,
    };
    var index: usize = 0;
    while index < args.len() {
        let argument = args.get(index).unwrap();
        if argument == "--demo" {
            config = config {
                demo = true
            };
        }
        else if argument == "--export-frames" {
            config = config {
                export_frames = true
            };
        }
        else if argument == "--help" {
            config = config {
                help = true
            };
        }
        else if argument == "--agent" || argument == "--columns" || argument == "--rows"
            || argument == "--frames" {
            index = index + 1;
            let value = match args.get(index) {
                Some(value) => value,
                None() => {
                    return Err("Missing value after " + argument);
                },
            };
            if argument == "--agent" {
                config = config {
                    selected = value
                };
            }
            else {
                let number = match parse_usize(value) {
                    Ok(value) => value,
                    Err(_) => {
                        return Err("Expected a positive integer after " + argument);
                    },
                };
                if argument == "--columns" {
                    config = config {
                        size = config.size {
                            columns = number
                        }
                    };
                }
                else if argument == "--rows" {
                    config = config {
                        size = config.size {
                            rows = number
                        }
                    };
                }
                else {
                    config = config {
                        frames = number,
                        bounded = true
                    };
                }
            }
        } else {
            return Err("Unknown option: " + argument);
        }
        index = index + 1;
    }
    if config.size.columns == 0 || config.size.rows == 0 {
        return Err("Preview dimensions must be positive.");
    }
    if !example().nodes.iter().any(item => item.id == config.selected) {
        return Err("Unknown demo agent; use architect, engine, storage, interface or review.");
    }
    return Ok(config);
}

flow usage() -> unit {
    println("Usage: nomo-gui --demo [--agent ID] [--frames N]");
    println("Ctrl+O projects, Ctrl+S sessions, Tab topology, arrows select agents, q exits.");
    println("--export-frames --frames N writes N ANSI frames, separated by form feed, without a timer.");
    println("--snapshot exports one frame. --columns / --rows set export dimensions. Demo data is synthetic.");
}

public flow main(args: Array<string>) -> i32 ![Console, Error<IOError>, Error<IndexError>] {
    let config = match options(args) {
        Ok(value) => value,
        Err(error) => {
            println(error);
            return 2;
        },
    };
    if config.help || !config.demo {
        usage();
        return 0;
    }
    let colors = palette(Appearance.Terminal);
    if !config.export_frames && !args.iter().any(item => item == "--agent") {
        let desk = nomo.adapters.tui.samples.workspace("reading-room");
        let dashboard = example();
        print(std.codec.text.utf8_decode(nomo.adapters.tui.samples.render(desk, dashboard { project = "reading-room" }, config.size, colors).ansi, std.codec.text.Strict).unwrap() + "\u{1b}[0m\n");
        return 0;
    }
    let sample = example();
    let scene = compose(sample { project = "reading-room" }, nomo.adapters.tui.samples.workspace("reading-room"), config.size, config.selected, colors);
    let count = if config.export_frames {
        config.frames
    } else {
        1
    };
    var tick: usize = 0;
    while tick < count {
        if tick > 0 {
            print("\u{c}");
        }
        print(std.codec.text.utf8_decode(scene.background.ansi + animate(scene, tick).ansi, std.codec.text.Strict).unwrap());
        tick = tick + 1;
    }
    print("\u{1b}[0m\u{1b}[" + std.text.from_usize(config.size.rows) + ";1H\n");
    return 0;
}

public flow interactive(args: Array<string>) -> i32 {
    let config = match options(args) {
        Ok(value) => value,
        Err(error) => {
            println(error);
            return 2;
        },
    };
    if config.help || !config.demo {
        usage();
        return 0;
    }
    return std.resource.scope(
        () => {
            let terminal = nomo.adapters.tui.terminal.open();
            let dimensions = std.terminal.size(terminal);
            var size = Size {
                columns = dimensions.cols,
                rows = dimensions.rows
            };
            var theme = AutoTheme.open(terminal);
            let sample = example();
            var dashboard = sample { project = "reading-room" };
            var desk = nomo.adapters.tui.samples.workspace(dashboard.project);
            if args.iter().any(item => item == "--agent") {
                desk = desk { pane = Pane.Graph };
            }
            var session_models: std.collections.Map<string, string> = std.collections.Map.new();
            var selected = dashboard.nodes.iter().position(item => item.id == config.selected).unwrap();
            var scene = compose(dashboard, desk, size, config.selected, palette(theme.appearance), true);
            var tick: usize = 0;
            var paused = false;
            var focused = true;
            var help = false;
            var scroll: usize = 0;
            var displayed_scroll: usize = 0;
            var cache = TranscriptCache.empty().project(desk, size, scroll, nomo.adapters.tui.samples.ActivityLines, "", palette(theme.appearance));
            var selection = Selection.empty();
            var queued: Option<TerminalEvent> = None();
            var batch_events: usize = 0;
            let terminal_defaults = std.terminal.DefaultTerminalOptions;
            let input_batch_limit = terminal_defaults.max_pending_events;
            var batch_limit = input_batch_limit;
            var scrolling = false;
            var redraw = false;
            var relayout = false;
            var frame = false;
            let opening = if desk.pane == Pane.Graph { scene.background.over(animate(scene, tick)) }
                else { nomo.adapters.tui.samples.render(desk, dashboard, size, palette(theme.appearance), scroll, Some(cache)) };
            var screen = Screen.new(opening);
            std.terminal.write(terminal, opening.ansi);
            var clipboard = ClipboardWriter.new();
            while !config.bounded || tick < config.frames {
                let motion = desk.pane == Pane.Graph && desk.picker == Picker.Closed && scene.animated();
                let timeout = if clipboard.busy() { Some(Duration.from_millis(0)) }
                    else if !paused && focused && !help && (motion || config.bounded) { Some(Duration.from_millis(80)) }
                    else { None() };
                let event = if queued != None() { queued } else { std.terminal.read_event(terminal, timeout) };
                queued = None();
                var click = false;
                if event != None() {
                    batch_events = batch_events + 1;
                    batch_limit = nomo.adapters.tui.terminal.frame_limit(event.unwrap(), scrolling, batch_limit);
                    if batch_limit < input_batch_limit { scrolling = true; }
                    if batch_events < batch_limit {
                        queued = std.terminal.read_event(terminal, Some(Duration { millis = 0 }));
                    }
                    let input = selection.input(terminal, event.unwrap(), queued, size, screen);
                    selection = input.state;
                    if input.copied != None() { clipboard = clipboard.request(input.copied.unwrap()); }
                    redraw = redraw || input.redraw;
                    click = input.click;
                    if input.consumed {
                        if queued == None() { batch_events = 0; batch_limit = input_batch_limit; scrolling = false; }
                        continue;
                    }
                }
                let prior_session = dashboard.project + "\n" + desk.session;
                let prior_model = desk.model;
                match event {
                    None() => {
                        theme = theme.timeout(terminal);
                        if !paused && focused && !help {
                            tick = tick + 1;
                            frame = true;
                        }
                    },
                    Some(TerminalEvent.Unknown(data)) => {
                        let next = theme.observe(data);
                        let changed = next.appearance != theme.appearance;
                        relayout = relayout || changed;
                        theme = next;
                        redraw = redraw || changed;
                    },
                    Some(TerminalEvent.Resize(value)) => {
                        size = Size {
                            columns = value.cols,
                            rows = value.rows
                        };
                        redraw = true;
                        relayout = true;
                    },
                    Some(TerminalEvent.Focus(value)) => {
                        focused = value;
                    },
                    Some(TerminalEvent.Paste(text)) => {
                        if (desk.picker == Picker.Folder || desk.picker == Picker.ModelName || desk.picker == Picker.Models || desk.picker == Picker.Rename) && nomo.adapters.tui.workspace.single_line(text) {
                            desk = desk { path = desk.path + text, cursor = 0 };
                            redraw = true;
                        }
                    },
                    Some(TerminalEvent.Mouse(mouse)) => {
                        let x = mouse.column + 1;
                        let y = mouse.row + 1;
                        let graph = desk.pane == Pane.Graph && desk.picker == Picker.Closed;
                        let (hit, action) = if click { nomo.adapters.tui.view.point(desk, size, x, y, true) }
                            else { (desk, Action.Pass) };
                        if click && action != Action.Pass {
                            let (changed, project) = nomo.adapters.tui.samples.apply(hit, dashboard, action);
                            relayout = true;
                            dashboard = project;
                            desk = changed;
                            if action != Action.Handled { scroll = 0; }
                            redraw = true;
                        } else if graph {
                            if click {
                                match nomo.adapters.tui.view.agent_at(scene, dashboard, size, x, y) {
                                    Some(id) => { selected = dashboard.nodes.iter().position(item => item.id == id).unwrap(); },
                                    None() => (),
                                }
                                redraw = true;
                            }
                            match nomo.adapters.tui.terminal.wheel(mouse.kind) {
                                Some(rows) => {
                                    selected = if rows < 0 { (selected + dashboard.nodes.len() - 1) % dashboard.nodes.len() }
                                        else { (selected + 1) % dashboard.nodes.len() };
                                    redraw = true;
                                },
                                None() => (),
                            }
                        } else {
                            let wheel = nomo.adapters.tui.terminal.wheel(mouse.kind);
                            let (next, action) = if wheel != None() {
                                let rows = wheel.unwrap();
                                if desk.picker != Picker.Closed {
                                    navigate(desk, if rows < 0 { KeyCode.Up } else { KeyCode.Down }, false, true)
                                } else {
                                    scroll = if rows < 0 { scroll + 3 } else if scroll > 3 { scroll - 3 } else { 0 };
                                    (desk, Action.Handled)
                                }
                            } else if click { (hit, action) }
                            else { (desk, Action.Handled) };
                            if click || (desk.picker != Picker.Closed && wheel != None()) {
                                let (changed, project) = nomo.adapters.tui.samples.apply(next, dashboard, action);
                                relayout = relayout || project.project != dashboard.project || changed.session != desk.session || changed.model != desk.model;
                                dashboard = project;
                                desk = changed;
                                if action != Action.Pass && action != Action.Handled { scroll = 0; }
                                redraw = true;
                            }
                        }
                    },
                    Some(TerminalEvent.Key(key)) => {
                        if key.kind == KeyKind.Release {
                            continue;
                        }
                        if key.modifiers.contains(KeyModifier.Ctrl) && key.code == KeyCode.Char('c') {
                            break;
                        }
                        let ctrl = key.modifiers.contains(KeyModifier.Ctrl);
                        let (next, action) = navigate(desk, key.code, ctrl, true);
                        if action != Action.Pass {
                            let (changed, project) = nomo.adapters.tui.samples.apply(next, dashboard, action);
                            relayout = relayout || project.project != dashboard.project || changed.session != desk.session || changed.model != desk.model;
                            dashboard = project;
                            desk = changed;
                            redraw = true;
                            help = false;
                        } else if desk.pane != Pane.Graph {
                            if key.code == KeyCode.Char('q') || (ctrl && key.code == KeyCode.Char('q')) || key.code == KeyCode.Escape { break; }
                        } else if key.code == KeyCode.Up || key.code == KeyCode.Char('k') {
                            selected = (selected + dashboard.nodes.len() - 1) % dashboard.nodes.len();
                            redraw = true;
                        } else if key.code == KeyCode.Down || key.code == KeyCode.Char('j')
                            || key.code == KeyCode.Tab {
                            selected = (selected + 1) % dashboard.nodes.len();
                            redraw = true;
                        } else {
                            match key.code {
                                KeyCode.Char('q') => {
                                    break;
                                },
                                KeyCode.Escape => {
                                    if help {
                                        help = false;
                                        redraw = true;
                                    } else {
                                        break;
                                    }
                                },
                                KeyCode.Char('?') => {
                                    help = !help;
                                    redraw = true;
                                },
                                KeyCode.Char(' ') => {
                                    paused = !paused;
                                },
                                KeyCode.Home => {
                                    selected = 0;
                                    redraw = true;
                                },
                                KeyCode.End => {
                                    selected = dashboard.nodes.len() - 1;
                                    redraw = true;
                                },
                                KeyCode.Char(value) => {
                                    let code = value.to_u32();
                                    if code >= 49 && code <= 57 {
                                        let index = std.text.parse_usize(string {
                                            scalars = [value]
                                        }).unwrap() - 1;
                                        if index < dashboard.nodes.len() {
                                            selected = index;
                                            redraw = true;
                                        }
                                    }
                                },
                                _ => (),
                            }
                        }
                    },
                }
                if queued != None() { continue; }
                let (after_input, held) = selection.finish_input(terminal);
                selection = after_input;
                let session_key = dashboard.project + "\n" + desk.session;
                if session_key != prior_session {
                    desk = desk { model = session_models.get(session_key).unwrap_or("demo model") };
                } else if prior_model != desk.model {
                    session_models = session_models.insert(session_key, desk.model);
                }
                if held {
                    if batch_events < batch_limit { scrolling = false; }
                    batch_events = 0;
                    batch_limit = input_batch_limit;
                    continue;
                }
                let graph = desk.pane == Pane.Graph && desk.picker == Picker.Closed;
                if !graph && desk.picker == Picker.Closed && (redraw || scroll != displayed_scroll) {
                    cache = cache.project(desk, size, scroll, nomo.adapters.tui.samples.ActivityLines, "", palette(theme.appearance));
                    scroll = cache.limit(size, scroll, 1);
                }
                if redraw && !graph {
                    let next = nomo.adapters.tui.samples.render(desk, dashboard, size, palette(theme.appearance), scroll, Some(cache));
                    screen = Screen.new(next);
                    selection.present(terminal, next.ansi, screen);
                    if relayout {
                        scene = compose(dashboard, desk, size, dashboard.nodes.get(selected).unwrap().id, palette(theme.appearance), true);
                    }
                } else if redraw {
                    let id = dashboard.nodes.get(selected).unwrap().id;
                    scene = if relayout {
                        compose(dashboard, desk, size, id, palette(theme.appearance), true)
                    }
                    else {
                        nomo.adapters.tui.view.select(scene, dashboard, desk, size, id)
                    };
                    var overlay = animate(scene, tick);
                    if help { overlay = overlay.over(nomo.adapters.tui.view.help(size, palette(theme.appearance))); }
                    screen = screen { base = scene.background, status = overlay };
                    selection.present(terminal, scene.background.ansi + overlay.ansi, screen);
                } else if !graph && scroll != displayed_scroll && desk.picker == Picker.Closed {
                    let (output, next) = cache.viewport(size, scroll, palette(theme.appearance), screen.base, 1);
                    screen = screen { base = next };
                    selection.present(terminal, output, screen);
                } else if frame && graph {
                    let overlay = animate(scene, tick);
                    screen = screen { base = scene.background, status = overlay };
                    selection.present(terminal, overlay.ansi, screen);
                }
                std.terminal.flush(terminal);
                if clipboard.busy() {
                    let (next, error) = clipboard.advance(terminal);
                    clipboard = next;
                    match error {
                        Some(reason) => {
                            let message = nomo.adapters.tui.view.turn_phase(size, reason, palette(theme.appearance));
                            std.terminal.write(terminal, message.ansi);
                            std.terminal.flush(terminal);
                        },
                        None() => (),
                    }
                }
                redraw = false;
                relayout = false;
                frame = false;
                displayed_scroll = scroll;
                if batch_events < batch_limit { scrolling = false; }
                batch_events = 0;
                batch_limit = input_batch_limit;
            }
            nomo.adapters.tui.terminal.close(terminal);
            0
        }
    );
}
