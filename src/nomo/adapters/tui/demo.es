module nomo.adapters.tui.demo;

import nomo.adapters.tui.state.{Activity, Agent, Dashboard, Link, Status};
import nomo.adapters.tui.workspace.{Action, Pane, Picker, navigate};
import nomo.adapters.tui.theme.{Appearance, AutoTheme, palette};
import nomo.adapters.tui.view.{Size, TranscriptCache, animate, compose};
import std.codec.text.utf8_encode;
import std.io.{IOError, print, println};
import std.runtime.time.Duration;
import std.terminal.{KeyCode, KeyKind, KeyModifier, MouseButton, MouseKind, TerminalEvent};
import std.text.parse_usize;

flow example() -> Dashboard {
    return Dashboard {
        project = "reading-room / build",
        title = "A quieter place to read.",
        demo = true,
        agents = [
            Agent {
                id = "architect",
                label = "architect",
                model = "local / demo",
                status = Status.Complete,
                task = "Shape the reading experience",
                branch = "feat/reading-room",
                context_percent = None(),
                output = ["Plan accepted", "Assigned engine and storage"],
            },
            Agent {
                id = "storage",
                label = "storage",
                model = "sample model",
                status = Status.Complete,
                task = "Keep bookmarks and reading position",
                branch = "feat/reading-memory",
                context_percent = Some(23),
                output = ["Saved bookmark state", "Persistence checks passed"],
            },
            Agent {
                id = "engine",
                label = "engine",
                model = "sample model",
                status = Status.Working,
                task = "Keep reading state uninterrupted",
                branch = "feat/reading-engine",
                context_percent = Some(25),
                output = [
                    "Read document state and navigation",
                    "Resolve the focus boundary",
                    "Prepare the state transition"
                ],
            },
            Agent {
                id = "review",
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
            Agent {
                id = "interface",
                label = "interface",
                model = "sample model",
                status = Status.Waiting,
                task = "Compose a focused reading surface",
                branch = "feat/reading-surface",
                context_percent = None(),
                output = ["Waiting for engine", "No work has started"],
            },
        ],
        links = [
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
    if !example().agents.iter().any(item => item.id == config.selected) {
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
        print(nomo.adapters.tui.samples.render(desk, dashboard { project = "reading-room" }, config.size, colors) + "\u{1b}[0m\n");
        return 0;
    }
    let scene = compose(example(), config.size, config.selected, colors);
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
        print(scene.background + animate(scene, tick));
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
            var selected = dashboard.agents.iter().position(item => item.id == config.selected).unwrap();
            var scene = compose(dashboard, size, config.selected, palette(theme.appearance), true);
            var tick: usize = 0;
            var paused = false;
            var selecting = false;
            var focused = true;
            var help = false;
            var scroll: usize = 0;
            var displayed_scroll: usize = 0;
            var cache = TranscriptCache.empty().project(desk, size, scroll, nomo.adapters.tui.samples.ActivityLines, "", palette(theme.appearance));
            var drag: Option<usize> = None();
            var queued: Option<TerminalEvent> = None();
            var batch_events: usize = 0;
            let terminal_defaults = std.terminal.DefaultTerminalOptions;
            let input_batch_limit = terminal_defaults.max_pending_events;
            var batch_limit = input_batch_limit;
            var scrolling = false;
            var redraw = false;
            var relayout = false;
            var frame = false;
            std.terminal.write(terminal, utf8_encode(if desk.pane == Pane.Graph {
                scene.background + animate(scene, tick)
            } else { nomo.adapters.tui.samples.render(desk, dashboard, size, palette(theme.appearance), scroll, Some(cache)) }));
            while !config.bounded || tick < config.frames {
                let event = if queued != None() { queued } else { std.terminal.read_event(terminal, Some(Duration {
                    millis = 80
                })) };
                queued = None();
                match event {
                    Some(current) => {
                        let (next_selection, consumed) = nomo.adapters.tui.terminal.selection_input(terminal, current, selecting, size.columns, size.rows);
                        if selecting && !next_selection {
                            redraw = true;
                            drag = None();
                        }
                        selecting = next_selection;
                        if consumed { continue; }
                    },
                    None() => (),
                }
                if selecting { continue; }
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
                        if (desk.picker == Picker.Folder || desk.picker == Picker.ModelName || desk.picker == Picker.Models) && nomo.adapters.tui.workspace.single_line(text) {
                            desk = desk { path = desk.path + text, cursor = 0 };
                            redraw = true;
                        }
                    },
                    Some(TerminalEvent.Mouse(mouse)) => {
                        let x = mouse.column + 1;
                        let y = mouse.row + 1;
                        if desk.pane == Pane.Graph && desk.picker == Picker.Closed {
                            if mouse.kind == MouseKind.Down && mouse.button == Some(MouseButton.Left) {
                                if y == size.rows { desk = desk { pane = Pane.Chat }; }
                                else {
                                    match nomo.adapters.tui.view.agent_at(scene, dashboard, size, x, y) {
                                        Some(id) => { selected = dashboard.agents.iter().position(item => item.id == id).unwrap(); },
                                        None() => (),
                                    }
                                }
                                redraw = true;
                            }
                            match nomo.adapters.tui.terminal.wheel(mouse.kind) {
                                Some(rows) => {
                                    selected = if rows < 0 { (selected + dashboard.agents.len() - 1) % dashboard.agents.len() }
                                        else { (selected + 1) % dashboard.agents.len() };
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
                            } else { match mouse.kind {
                                MouseKind.Down => if mouse.button == Some(MouseButton.Left) {
                                    if x >= (if size.columns >= 100 { 31 } else { 22 }) && y >= 5 && y < size.rows - 4 { drag = Some(y); }
                                    nomo.adapters.tui.view.point(desk, size, x, y, true)
                                } else { (desk, Action.Handled) },
                                MouseKind.Drag => {
                                    match drag {
                                        Some(previous) => {
                                            scroll = if y >= previous { scroll + y - previous }
                                                else if scroll > previous - y { scroll - (previous - y) } else { 0 };
                                            drag = Some(y);
                                        },
                                        None() => (),
                                    }
                                    (desk, Action.Handled)
                                },
                                MouseKind.Up => { drag = None(); (desk, Action.Handled) },
                                _ => (desk, Action.Handled),
                            } };
                            if desk.picker != Picker.Closed || (wheel == None() && mouse.kind == MouseKind.Down) {
                                let (changed, project) = nomo.adapters.tui.samples.apply(next, dashboard, action);
                                relayout = relayout || project.project != dashboard.project;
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
                            relayout = relayout || project.project != dashboard.project;
                            dashboard = project;
                            desk = changed;
                            redraw = true;
                            help = false;
                        } else if desk.pane != Pane.Graph {
                            if key.code == KeyCode.Char('q') || (ctrl && key.code == KeyCode.Char('q')) || key.code == KeyCode.Escape { break; }
                        } else if key.code == KeyCode.Up || key.code == KeyCode.Char('k') {
                            selected = (selected + dashboard.agents.len() - 1) % dashboard.agents.len();
                            redraw = true;
                        } else if key.code == KeyCode.Down || key.code == KeyCode.Char('j')
                            || key.code == KeyCode.Tab {
                            selected = (selected + 1) % dashboard.agents.len();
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
                                    selected = dashboard.agents.len() - 1;
                                    redraw = true;
                                },
                                KeyCode.Char(value) => {
                                    let code = value.to_u32();
                                    if code >= 49 && code <= 57 {
                                        let index = std.text.parse_usize(string {
                                            scalars = [value]
                                        }).unwrap() - 1;
                                        if index < dashboard.agents.len() {
                                            selected = index;
                                            redraw = true;
                                        }
                                    }
                                },
                                _ => (),
                            }
                        }
                    },
                    _ => (),
                }
                if event != None() {
                    batch_events = batch_events + 1;
                    batch_limit = nomo.adapters.tui.terminal.frame_limit(event.unwrap(), scrolling, batch_limit);
                    if batch_limit < input_batch_limit { scrolling = true; }
                    if batch_events < batch_limit {
                        queued = std.terminal.read_event(terminal, Some(Duration { millis = 0 }));
                        if queued != None() { continue; }
                    }
                }
                let graph = desk.pane == Pane.Graph && desk.picker == Picker.Closed;
                if !graph && desk.picker == Picker.Closed && (redraw || scroll != displayed_scroll) {
                    cache = cache.project(desk, size, scroll, nomo.adapters.tui.samples.ActivityLines, "", palette(theme.appearance));
                    scroll = cache.limit(size, scroll);
                }
                if redraw && !graph {
                    std.terminal.write(terminal, utf8_encode(nomo.adapters.tui.samples.render(desk, dashboard, size, palette(theme.appearance), scroll, Some(cache))));
                    if relayout {
                        scene = compose(dashboard, size, dashboard.agents.get(selected).unwrap().id, palette(theme.appearance), true);
                    }
                } else if redraw {
                    let id = dashboard.agents.get(selected).unwrap().id;
                    scene = if relayout {
                        compose(dashboard, size, id, palette(theme.appearance), true)
                    }
                    else {
                        nomo.adapters.tui.view.select(scene, dashboard, size, id)
                    };
                    std.terminal.write(terminal, utf8_encode(scene.background + animate(scene, tick)));
                    if help {
                        std.terminal.write(terminal, utf8_encode(nomo.adapters.tui.view.help(size, palette(theme.appearance))));
                    }
                } else if !graph && scroll != displayed_scroll && desk.picker == Picker.Closed {
                    std.terminal.write(terminal, cache.viewport(size, scroll));
                } else if frame && graph {
                    std.terminal.write(terminal, utf8_encode(animate(scene, tick)));
                }
                std.terminal.flush(terminal);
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
