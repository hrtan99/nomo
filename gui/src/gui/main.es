module gui.main;

import gui.state.{Activity, Agent, Dashboard, Link, Status};
import gui.view.{Size, animate, compose, enter, leave};
import std.effects.Clock;
import std.io.{IOError, print, println};
import std.runtime.time.{Duration, TimeError, sleep};
import std.text.parse_usize;

flow example() -> Dashboard {
    return Dashboard {
        project = "nomo / auth-refresh",
        title = "Rotate refresh tokens; reject reuse. Independent Etas GUI preview.",
        demo = true,
        agents = [
            Agent {
                id = "planner",
                label = "orchestrator",
                model = "coordination",
                status = Status.Complete,
                task = "Plan the API, storage and review dependencies",
                branch = "feat/auth-refresh",
                context_percent = None(),
                output = ["Plan accepted", "Dispatched api and store"],
            },
            Agent {
                id = "store",
                label = "store",
                model = "example model",
                status = Status.Complete,
                task = "Persist refresh-token rotation",
                branch = "feat/token-store",
                context_percent = Some(23),
                output = ["Edited src/store/tokens.es", "Storage checks passed"],
            },
            Agent {
                id = "api",
                label = "api",
                model = "example model",
                status = Status.Working,
                task = "Refresh rotates the token; reuse returns 401",
                branch = "feat/refresh-api",
                context_percent = Some(25),
                output = [
                    "> Inspecting refresh and error handling",
                    "Read src/api/refresh.es",
                    "Working on token reuse response..."
                ],
            },
            Agent {
                id = "review",
                label = "review",
                model = "example model",
                status = Status.Working,
                task = "Review the completed storage changes",
                branch = "review/token-store",
                context_percent = Some(7),
                output = [
                    "> Review store changes",
                    "Inspecting atomic rotation",
                    "Checking reuse invariants..."
                ],
            },
            Agent {
                id = "web",
                label = "web",
                model = "example model",
                status = Status.Waiting,
                task = "Connect the UI after the API completes",
                branch = "feat/refresh-ui",
                context_percent = None(),
                output = ["Waiting for api", "No work has started"],
            },
        ],
        links = [
            Link {
                source = "planner",
                target = "store"
            },
            Link {
                source = "planner",
                target = "api"
            },
            Link {
                source = "store",
                target = "review"
            },
            Link {
                source = "api",
                target = "web"
            },
        ],
        activity = [
            Activity {
                time = "12:07",
                text = "plan accepted"
            },
            Activity {
                time = "12:10",
                text = "api started"
            },
            Activity {
                time = "12:19",
                text = "store complete"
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
            columns = 120,
            rows = 48
        },
        frames = 120,
        selected = "api",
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
        return Err("Unknown demo agent; use planner, api, store, web or review.");
    }
    return Ok(config);
}

flow usage() -> unit {
    println("Usage: nomo-gui --demo [--agent ID] [--columns 120 --rows 48]");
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
            millis = 150
        });
        tick = tick + 1;
    }
    print(leave());
    return 0;
}
