module gui.view;

import gui.state.{Agent, Dashboard, Status, status_text};
import std.text.{TextBuilder, chars, from_usize, pad_end};

public type Size = {
    columns: usize,
    rows: usize
};
public type Point = {
    x: usize,
    y: usize
};
type Card = {
    value: Agent,
    at: Point,
    width: usize
};
type Cell = {
    at: Point,
    glyph: string
};
type Trail = {
    cells: Array<Cell>,
    color: string,
    active: bool
};

public type Scene = {
    background: string,
    private trails: Array<Trail>,
    private spinners: Array<Point>,
};

flow escape() -> string {
    return "\u{1b}[";
}

flow foreground(color: string) -> string {
    return escape() + "38;2;" + color + "m";
}

flow position(at: Point) -> string {
    return escape() + from_usize(at.y) + ";" + from_usize(at.x) + "H";
}

flow muted() -> string {
    return "112;132;160";
}

flow blue() -> string {
    return "128;184;255";
}

flow green() -> string {
    return "177;216;139";
}

flow status_color(status: Status) -> string {
    return match status {
        Status.Working => green(),
        Status.Complete => "125;210;180",
        Status.Blocked => "240;197;116",
        Status.Failed => "245;137;147",
        Status.Waiting => muted(),
    };
}

// Until std provides terminal-cell width, use a conservative upper bound of
// two columns per non-ASCII scalar. Never treat Unicode byte length as columns.
// The fallback may truncate early (emoji/combining sequences); it is not wcwidth.
flow clipped(text: string, columns: usize) -> string {
    var result = TextBuilder.new();
    var used: usize = 0;
    for scalar in chars(text) {
        let code = scalar.to_u32();
        if code < 32 || (code >= 127 && code < 160) {
            continue;
        }
        let width: usize = if code < 127 {
            1
        } else {
            2
        };
        if used + width > columns {
            break;
        }
        result.append_char(scalar);
        used = used + width;
    }
    return result.build();
}

type Painter = {
    text: TextBuilder
};

impl Painter {
    flow append(var self, value: string) -> unit {
        var text = self.text;
        text.append(value);
        self = self {
            text
        };
    }

    flow put(var self, x: usize, y: usize, text: string, color: string) -> unit {
        self.append(position(Point {
            x,
            y
        }) + foreground(color) + text);
    }

    flow horizontal(var self, x: usize, y: usize, width: usize, color: string) -> unit {
        self.put(x, y, pad_end("", width, '─'), color);
    }

    flow vertical(var self, x: usize, y: usize, height: usize, color: string) -> unit {
        var offset: usize = 0;
        while offset < height {
            self.put(x, y + offset, "│", color);
            offset = offset + 1;
        }
    }

    flow box(var self, at: Point, width: usize, height: usize, color: string) -> unit {
        self.put(at.x, at.y, "╭" + pad_end("", width - 2, '─') + "╮", color);
        self.vertical(at.x, at.y + 1, height - 2, color);
        self.vertical(at.x + width - 1, at.y + 1, height - 2, color);
        self.put(at.x, at.y + height - 1, "╰" + pad_end("", width - 2, '─') + "╯", color);
    }
}

// Two lanes preserve input order. Layout changes never imply a new dependency.
flow cards(state: Dashboard, size: Size) -> Array<Card> {
    let lane = (size.columns - 36) / 2;
    return state.agents.iter().enumerate().map(
        pair => {
            let (index, agent) = pair;
            let column = index % 2;
            let row = index / 2;
            return Card {
                value = agent,
                at = Point {
                    x = 37 + column * lane,
                    y = 9 + row * 8
                },
                width = lane - 5
            };
        }
    ).collect();
}

// Routes are computed once. Each animation tick restores one cell and paints
// one cell per active edge; no full-screen clearing or layout work per tick.
flow route(source: Card, target: Card) -> Array<Cell> {
    var cells: Array<Cell> = [];
    let start = Point {
        x = source.at.x + source.width / 2,
        y = source.at.y + 5
    };
    let end = Point {
        x = target.at.x + target.width / 2,
        y = target.at.y - 1
    };
    if end.y >= start.y {
        let middle = start.y + 1;
        var y = start.y;
        while y <= middle {
            cells = cells.push(Cell {
                at = Point {
                    x = start.x,
                    y
                },
                glyph = "│"
            });
            y = y + 1;
        }
        var x = start.x;
        while x != end.x {
            x = if x < end.x {
                x + 1
            } else {
                x - 1
            };
            cells = cells.push(Cell {
                at = Point {
                    x,
                    y = middle
                },
                glyph = "─"
            });
        }
        y = middle;
        while y < end.y {
            y = y + 1;
            cells = cells.push(Cell {
                at = Point {
                    x = end.x,
                    y
                },
                glyph = "│"
            });
        }
        cells = cells.push(Cell {
            at = end,
            glyph = "▼"
        });
        return cells;
    }
    // Same-row and back links use the gap above the cards, without drawing
    // through node text. The direction remains explicit at the target.
    let top = if source.at.y < target.at.y {
        source.at.y - 2
    } else {
        target.at.y - 2
    };
    let left = source.at.x - 2;
    var y = source.at.y + 2;
    cells = cells.push(Cell {
        at = Point {
            x = source.at.x - 1,
            y
        },
        glyph = "─"
    });
    while y > top {
        cells = cells.push(Cell {
            at = Point {
                x = left,
                y
            },
            glyph = "│"
        });
        y = y - 1;
    }
    var x = left;
    while x != end.x {
        cells = cells.push(Cell {
            at = Point {
                x,
                y = top
            },
            glyph = "─"
        });
        x = if x < end.x {
            x + 1
        } else {
            x - 1
        };
    }
    while y < end.y {
        cells = cells.push(Cell {
            at = Point {
                x = end.x,
                y
            },
            glyph = "│"
        });
        y = y + 1;
    }
    cells = cells.push(Cell {
        at = end,
        glyph = "▼"
    });
    return cells;
}

public flow compose(state: Dashboard, size: Size, selected: string) -> Scene {
    var painter = Painter {
        text = TextBuilder.new()
    };
    painter.append(escape() + "48;2;25;32;44m" + escape() + "2J");
    painter.put(3, 2, "nomo", "234;241;251");
    painter.put(10, 2, clipped(state.project, size.columns - 38), blue());
    painter.put(
        size.columns - 22,
        2,
        if state.demo {
            "DEMO / synthetic data"
        } else {
            "APPLICATION SNAPSHOT"
        },
        "240;197;116"
    );
    painter.put(3, 4, clipped(state.title, size.columns - 6), "210;222;239");
    painter.horizontal(3, 6, size.columns - 5, muted());
    painter.vertical(32, 8, size.rows - 11, muted());
    painter.put(3, 8, "AGENTS", blue());
    for (index, agent) in state.agents.iter().enumerate() {
        let y = 10 + index * 2;
        if y >= 23 {
            break;
        }
        painter.put(3, y, if agent.id == selected {
            "▸"
        } else {
            " "
        }, blue());
        painter.put(5, y, clipped(agent.label, 13), status_color(agent.status));
        painter.put(19, y, status_text(agent.status), status_color(agent.status));
    }
    painter.horizontal(3, 24, 26, muted());
    painter.put(3, 26, "ACTIVITY", blue());
    let visible = size.rows - 32;
    let skip = if state.activity.len() > visible {
        state.activity.len() - visible
    } else {
        0
    };
    for (index, item) in state.activity.iter().skip(skip).take(visible).enumerate() {
        painter.put(3, 28 + index, clipped(item.time + " " + item.text, 26), "168;184;207");
    }
    painter.put(37, 8, "FLOW", blue());
    let detail_y = size.rows - 12;
    let all_cards = cards(state, size);
    let visible_cards = all_cards.retain(card => card.at.y + 5 < detail_y);
    var trails: Array<Trail> = [];
    for link in state.links {
        let source = visible_cards.iter().find(card => card.value.id == link.source);
        let target = visible_cards.iter().find(card => card.value.id == link.target);
        match (source, target) {
            (Some(source), Some(target)) => {
                let active = match target.value.status {
                    Status.Working => true,
                    _ => false
                };
                let color = if active {
                    green()
                } else {
                    muted()
                };
                let cells = route(source, target);
                for cell in cells {
                    painter.put(cell.at.x, cell.at.y, cell.glyph, color);
                }
                trails = trails.push(Trail {
                    cells,
                    color,
                    active
                });
            },
            _ => (),
        }
    }
    var spinners: Array<Point> = [];
    for card in visible_cards {
        let color = if card.value.id == selected {
            blue()
        } else {
            status_color(card.value.status)
        };
        painter.box(card.at, card.width, 5, color);
        painter.put(card.at.x + 2, card.at.y + 1, clipped(card.value.label, card.width - 5), color);
        painter.put(card.at.x + 2, card.at.y + 2, clipped(card.value.model, card.width - 4), "205;215;232");
        let context = match card.value.context_percent {
            Some(value) => "  ctx " + from_usize(value) + "%",
            None() => ""
        };
        painter.put(
            card.at.x + 2,
            card.at.y + 3,
            clipped(
                status_text(card.value.status)
                    + context,
                card.width - 4
            ),
            status_color(card.value.status)
        );
        match card.value.status {
            Status.Working => {
                spinners = spinners.push(Point {
                    x = card.at.x + card.width - 3,
                    y = card.at.y + 1
                });
            },
            _ => (),
        }
    }
    if visible_cards.len() < all_cards.len() {
        painter.put(
            35,
            detail_y - 1,
            "+ " + from_usize(all_cards.len() - visible_cards.len())
                + " nodes outside this viewport",
            muted()
        );
    }
    painter.horizontal(35, detail_y, size.columns - 37, muted());
    match state.agents.iter().find(agent => agent.id == selected) {
        Some(agent) => {
            painter.put(
                36,
                detail_y + 1,
                clipped(
                    agent.label + " / " + status_text(agent.status) + " / "
                        + agent.model,
                    size.columns - 39
                ),
                status_color(agent.status)
            );
            painter.put(36, detail_y + 2, clipped(agent.task, size.columns - 39), "220;229;242");
            painter.put(36, detail_y + 3, clipped("branch  " + agent.branch, size.columns - 39), blue());
            painter.box(Point {
                x = 35,
                y = detail_y + 5
            }, size.columns - 37, 5, muted());
            painter.put(37, detail_y + 5, " OUTPUT ", blue());
            for (index, line) in agent.output.iter().take(3).enumerate() {
                painter.put(37, detail_y + 6 + index, clipped(line, size.columns - 41), "197;213;232");
            }
        },
        None() => {
            painter.put(36, detail_y + 2, "No agent selected", muted());
        },
    }
    painter.put(
        3,
        size.rows - 1,
        "Etas GUI preview  |  --agent ID selects details  |  raw key / resize API pending",
        muted()
    );
    return Scene {
        background = painter.text.build(),
        trails,
        spinners
    };
}

public flow animate(scene: Scene, tick: usize) -> string {
    var painter = Painter {
        text = TextBuilder.new()
    };
    for trail in scene.trails {
        if trail.active && !trail.cells.is_empty() {
            let previous = if tick == 0 {
                0
            } else {
                (tick - 1) % trail.cells.len()
            };
            let old = trail.cells.get(previous).unwrap();
            painter.put(old.at.x, old.at.y, old.glyph, trail.color);
            let next = trail.cells.get(tick % trail.cells.len()).unwrap();
            painter.put(next.at.x, next.at.y, "●", "204;242;172");
        }
    }
    let glyph = match tick % 4 {
        0 => "◐",
        1 => "◓",
        2 => "◑",
        _ => "◒"
    };
    for point in scene.spinners {
        painter.put(point.x, point.y, glyph, green());
    }
    return painter.text.build();
}

public flow enter() -> string {
    return escape() + "?1049h" + escape() + "?25l";
}

public flow leave() -> string {
    return escape() + "0m" + escape() + "?25h" + escape() + "?1049l";
}
