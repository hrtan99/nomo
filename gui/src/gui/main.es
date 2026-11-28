module gui.main;

import gui.state.{Activity, Agent, Dashboard, Link, Status};
import gui.view.{Size, animate, compose, enter, leave};
import std.effects.Clock;
import std.io.{IOError, print, println};
import std.runtime.time.{Duration, TimeError, sleep};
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
                        frames = number
                    };
                }
            }
        } else {
            return Err("Unknown option: " + argument);
        }
        index = index + 1;
    }
    if config.size.columns < 100 || config.size.rows < 44 {
        return Err("Preview needs at least 100 columns and 44 rows; use --columns / --rows to set the viewport.");
    }
    if !example().agents.iter().any(item => item.id == config.selected) {
        return Err("Unknown demo agent; use architect, engine, storage, interface or review.");
    }
    return Ok(config);
}

flow usage() -> unit {
    println("Usage: nomo-gui --demo [--agent ID] [--columns 132 --rows 48]");
    println("--export-frames --frames N writes N ANSI frames, separated by form feed, without a timer.");
    println("The animated entry additionally needs the Host Clock service. Demo data is synthetic.");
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
    let scene = compose(example(), config.size, config.selected);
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

// Separate entry so missing Host Time readiness cannot block pure rendering.
// The shell launcher restores the user's screen after interruption. A future
// managed TerminalSession must own restoration inside the native Host scope.
public flow animated(args: Array<string>) -> i32 ![
    Console,
    Clock.sleep,
    Error<IOError>,
    Error<TimeError>,
    Error<IndexError>
] {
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
    let scene = compose(example(), config.size, config.selected);
    print(enter() + scene.background);
    var tick: usize = 0;
    while tick < config.frames {
        print(animate(scene, tick));
        sleep(Duration {
            millis = 80
        });
        tick = tick + 1;
    }
    print(leave());
    return 0;
}
