module gui.view;

import gui.state.{Agent, Dashboard, Status, status_text};
import std.collections.Map;
import std.text.{
    TextBuilder,
    chars,
    display_width,
    expand_tabs,
    from_usize,
    pad_end,
    pad_start,
    replace,
    slice_columns,
    truncate_columns
};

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
    width: usize,
    ordinal: usize
};
type Layer = {
    id: string,
    column: usize
};
type Cell = {
    at: Point,
    glyph: string
};
type Wire = {
    at: Point,
    left: bool,
    right: bool,
    up: bool,
    down: bool,
    tip: bool
};
type Trail = {
    cells: Array<Cell>,
    phase: usize
};
type Pulse = {
    at: Point,
    surface: string,
    phase: usize
};

public type Scene = {
    background: string,
    private trails: Array<Trail>,
    private pulses: Array<Pulse>,
    private canvas: string,
    private visible: Array<Card>,
    private selected: string,
};

flow escape() -> string {
    return "\u{1b}[";
}

flow base() -> string {
    return "15;20;24";
}

flow panel() -> string {
    return "20;26;30";
}

flow selected_surface() -> string {
    return "36;32;29";
}

flow ink() -> string {
    return "228;225;214";
}

flow secondary() -> string {
    return "147;162;170";
}

flow quiet() -> string {
    return "102;121;131";
}

flow rule() -> string {
    return "49;66;74";
}

flow copper() -> string {
    return "227;172;130";
}

flow jade() -> string {
    return "139;193;174";
}

flow status_color(status: Status) -> string {
    return match status {
        Status.Working => copper(),
        Status.Complete => jade(),
        Status.Blocked => "223;191;113",
        Status.Failed => "224;140;146",
        Status.Waiting => quiet(),
    };
}

flow status_glyph(status: Status) -> string {
    return match status {
        Status.Complete => "◇",
        Status.Working => "●",
        Status.Waiting => "○",
        Status.Blocked => "!",
        Status.Failed => "×",
    };
}

// Text from the application is content, never terminal control sequences.
flow plain(text: string) -> string {
    var clean = TextBuilder.new();
    for scalar in chars(text) {
        let code = scalar.to_u32();
        if code == 9 || (code >= 32 && !(code >= 127 && code < 160) && code != 8232 && code != 8233) {
            clean.append_char(scalar);
        }
    }
    return expand_tabs(clean.build(), 4).unwrap();
}

public flow clipped(text: string, columns: usize) -> string {
    let value = plain(text);
    if display_width(value).unwrap() <= columns {
        return value;
    }
    return if columns == 0 {
        ""
    } else {
        truncate_columns(value, columns - 1).unwrap() + "…"
    };
}

flow number(value: usize) -> string {
    return pad_start(from_usize(value), 2, '0');
}

flow key(at: Point) -> string {
    return from_usize(at.x) + ":" + from_usize(at.y);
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

    flow put(
        var self,
        x: usize,
        y: usize,
        text: string,
        color: string,
        surface: string = base(),
        bold: bool = false
    ) -> unit {
        self.append(
            escape() + from_usize(y) + ";" + from_usize(x) + "H"
                + escape() + "0;38;2;" + color + ";48;2;" + surface + "m"
                + (if bold {
                escape() + "1m"
            } else {
                ""
            }) + text
        );
    }

    flow fill(var self, x: usize, y: usize, width: usize, height: usize, surface: string) -> unit {
        let line = pad_end("", width, ' ');
        var row: usize = 0;
        while row < height {
            self.put(x, y + row, line, ink(), surface);
            row = row + 1;
        }
    }

    flow horizontal(var self, x: usize, y: usize, width: usize, color: string) -> unit {
        self.put(x, y, pad_end("", width, '─'), color);
    }

    flow vertical(var self, x: usize, y: usize, height: usize, color: string) -> unit {
        var row: usize = 0;
        while row < height {
            self.put(x, y + row, "│", color);
            row = row + 1;
        }
    }
}

// Dependency layers, not hard-coded agent identities or input-array positions.
// A cycle has no dependency rank; its remaining nodes share an unranked lane.
flow layers(state: Dashboard) -> Array<Layer> {
    var placed: Array<Layer> = [];
    var remaining = state.agents;
    while !remaining.is_empty() {
        let ready = remaining.retain(
            item => state.links.retain(link => link.target == item.id)
                .iter().all(link => placed.iter().any(parent => parent.id == link.source))
        );
        if ready.is_empty() {
            return placed.extend(remaining.iter().map(item => Layer {
                id = item.id,
                column = 0
            }).collect());
        }
        for item in ready {
            let parents = state.links.retain(link => link.target == item.id);
            let column = parents.iter().map(
                link => placed.iter().find(parent => parent.id == link.source)
                    .unwrap().column + 1
            ).max().unwrap_or(0);
            placed = placed.push(Layer {
                id = item.id,
                column
            });
        }
        remaining = remaining.retain(item => !placed.iter().any(layer => layer.id == item.id));
    }
    return placed;
}

flow cards(state: Dashboard, size: Size, selected: string) -> Array<Card> {
    let positions = layers(state);
    let columns = positions.iter().map(item => item.column).max().unwrap_or(0) + 1;
    let available = size.columns - 33;
    let capacity = (available + 8) / 24;
    let shown = if columns < capacity {
        columns
    } else {
        capacity
    };
    let focused_column = match positions.iter().find(item => item.id == selected) {
        Some(item) => item.column,
        None() => 0,
    };
    let first_column = if focused_column >= shown {
        focused_column + 1 - shown
    } else {
        0
    };
    let width = (available - (shown - 1) * 8) / shown;
    let height = size.rows - 26;
    let vertical_capacity = height / 7;
    var placed: Array<Card> = [];
    for (index, item) in state.agents.iter().enumerate() {
        let column = positions.iter().find(layer => layer.id == item.id).unwrap().column;
        if column < first_column || column >= first_column + shown {
            continue;
        }
        let lane = positions.retain(layer => layer.column == column);
        let ordinal = lane.iter().position(layer => layer.id == item.id).unwrap();
        let focused_row = lane.iter().position(layer => layer.id == selected).unwrap_or(0);
        let first_row = if focused_row >= vertical_capacity {
            focused_row + 1 - vertical_capacity
        } else {
            0
        };
        if ordinal < first_row || ordinal >= first_row + vertical_capacity {
            continue;
        }
        let count = if lane.len() < vertical_capacity {
            lane.len()
        } else {
            vertical_capacity
        };
        placed = placed.push(
            Card {
                value = item,
                at = Point {
                    x = 34 + (column - first_column) * (width + 8),
                    y = 11 + height * (
                        (ordinal - first_row) * 2
                            + 1
                    ) / (count * 2) - 2
                },
                width,
                ordinal = index + 1,
            }
        );
    }
    return placed;
}

flow segment(points: Array<Point>, end: Point) -> Array<Point> {
    var result = points;
    var at = result.iter().last().unwrap();
    while at.x != end.x {
        at = at {
            x = if at.x < end.x {
                at.x + 1
            } else {
                at.x - 1
            }
        };
        result = result.push(at);
    }
    while at.y != end.y {
        at = at {
            y = if at.y < end.y {
                at.y + 1
            } else {
                at.y - 1
            }
        };
        result = result.push(at);
    }
    return result;
}

flow route(source: Card, target: Card) -> Array<Point> {
    let end = Point {
        x = target.at.x - 1,
        y = target.at.y + 2
    };
    let start = Point {
        x = source.at.x + source.width,
        y = source.at.y + 2
    };
    if end.x > start.x {
        let middle = (start.x + end.x) / 2;
        let points = segment([start], Point {
            x = middle,
            y = start.y
        });
        return segment(segment(points, Point {
            x = middle,
            y = end.y
        }), end);
    }
    // Back links travel around the cards, not through their labels.
    let begin = Point {
        x = source.at.x - 1,
        y = start.y
    };
    let top = if source.at.y < target.at.y {
        source.at.y - 2
    } else {
        target.at.y - 2
    };
    let points = segment([begin], Point {
        x = begin.x - 1,
        y = top
    });
    let across = segment(points, Point {
        x = end.x - 1,
        y = top
    });
    return segment(segment(across, Point {
        x = end.x - 1,
        y = end.y
    }), end);
}

flow connect(wire: Wire, neighbor: Option<Point>) -> Wire {
    return match neighbor {
        Some(at) => wire {
            left = wire.left || at.x < wire.at.x,
            right = wire.right || at.x > wire.at.x,
            up = wire.up || at.y < wire.at.y,
            down = wire.down || at.y > wire.at.y,
        },
        None() => wire,
    };
}

flow wire_glyph(wire: Wire) -> string {
    if wire.tip {
        return "›";
    }
    return match (wire.left, wire.right, wire.up, wire.down) {
        (true, true, true, true) => "┼",
        (true, true, true, false) => "┴",
        (true, true, false, true) => "┬",
        (true, false, true, true) => "┤",
        (false, true, true, true) => "├",
        (true, false, true, false) => "╯",
        (true, false, false, true) => "╮",
        (false, true, true, false) => "╰",
        (false, true, false, true) => "╭",
        _ => if wire.up || wire.down {
            "│"
        } else {
            "─"
        },
    };
}

flow add_route(grid: Map<string, Wire>, points: Array<Point>) -> Map<string, Wire> {
    var result = grid;
    for (index, at) in points.iter().enumerate() {
        let wire = result.get(key(at)).unwrap_or(
            Wire {
                at,
                left = false,
                right = false,
                up = false,
                down = false,
                tip = false,
            }
        );
        let previous = if index == 0 {
            None()
        } else {
            points.get(index - 1)
        };
        let connected = connect(connect(wire, previous), points.get(index + 1));
        result = result.insert(key(at), connected {
            tip = connected.tip || index + 1 == points.len()
        });
    }
    return result;
}

flow header(input: Painter, state: Dashboard, size: Size) -> Painter {
    var painter = input;
    painter.put(1, 1, "▛▀▜", copper());
    painter.put(1, 2, "▙ ▟", copper());
    painter.put(7, 1, "n o m o", ink(), base(), true);
    painter.put(7, 3, "N O C T U R N E", quiet());
    painter.put(34, 1, clipped(state.project, size.columns - 58), ink());
    painter.put(34, 3, clipped(state.title, size.columns - 52), secondary());
    painter.put(size.columns - 14, 1, if state.demo {
        "◇  DEMO SESSION"
    } else {
        "◇  LIVE SESSION"
    }, copper());
    painter.put(size.columns - 14, 3, "AGENT WORKSPACE", quiet());
    painter.horizontal(1, 5, size.columns, rule());
    return painter;
}

flow sidebar_agent(input: Painter, item: Agent, index: usize, chosen: bool) -> Painter {
    var painter = input;
    let y = 19 + index * 3;
    let surface = if chosen {
        selected_surface()
    } else {
        base()
    };
    if chosen {
        painter.fill(1, y - 1, 26, 3, surface);
        painter.put(1, y, "▎", copper(), surface);
    }
    painter.put(2, y, number(index + 1), quiet(), surface);
    painter.put(6, y, clipped(item.label, 17), if chosen {
        ink()
    } else {
        secondary()
    }, surface, chosen);
    painter.put(25, y, status_glyph(item.status), status_color(item.status), surface);
    painter.put(6, y + 1, status_text(item.status), status_color(item.status), surface);
    return painter;
}

flow sidebar(input: Painter, state: Dashboard, size: Size, selected: string) -> Painter {
    var painter = input;
    painter.put(2, 8, "01   MISSION", quiet());
    painter.put(2, 10, clipped(state.project, 25), ink());
    painter.put(2, 12, clipped(state.title, 25), secondary());
    painter.put(2, 16, "ENSEMBLE", quiet());
    painter.put(24, 16, number(state.agents.len()), copper());
    let activity_y = size.rows - 8;
    let capacity = (activity_y - 18) / 3;
    for (index, item) in state.agents.iter().take(capacity).enumerate() {
        painter = sidebar_agent(painter, item, index, item.id == selected);
    }
    painter.put(2, activity_y, "LAST SIGNALS", quiet());
    let skip = if state.activity.len() > 2 {
        state.activity.len() - 2
    } else {
        0
    };
    for (index, item) in state.activity.iter().skip(skip).enumerate() {
        let y = activity_y + 2 + index * 2;
        painter.put(2, y, clipped(item.time, 5), quiet());
        painter.put(8, y, clipped(item.text, 19), secondary());
    }
    painter.vertical(29, 8, size.rows - 11, rule());
    return painter;
}

flow draw_card(input: Painter, card: Card, selected: string) -> Painter {
    var painter = input;
    let chosen = card.value.id == selected;
    let surface = if chosen {
        selected_surface()
    } else {
        panel()
    };
    let accent = if chosen {
        copper()
    } else {
        rule()
    };
    painter.fill(card.at.x, card.at.y, card.width, 6, surface);
    painter.put(card.at.x, card.at.y, "╶──", accent, surface);
    painter.put(card.at.x + card.width - 3, card.at.y, number(card.ordinal), quiet(), surface);
    painter.put(
        card.at.x + 2,
        card.at.y + 1,
        clipped(card.value.label, card.width - 4),
        ink(),
        surface,
        chosen
    );
    painter.put(card.at.x + 2, card.at.y + 2, clipped(card.value.model, card.width - 4), quiet(), surface);
    painter.put(
        card.at.x + 2,
        card.at.y + 3,
        status_glyph(card.value.status),
        status_color(card.value.status),
        surface
    );
    painter.put(
        card.at.x + 4,
        card.at.y
            + 3,
        clipped(status_text(card.value.status), card.width - 5),
        status_color(card.value.status),
        surface
    );
    match card.value.context_percent {
        Some(value) => {
            let maximum = card.width - 14;
            let filled = maximum * value / 100;
            painter.put(card.at.x + 2, card.at.y + 4, "ctx", quiet(), surface);
            painter.put(card.at.x + 6, card.at.y + 4, pad_end("", maximum, '━'), rule(), surface);
            painter.put(
                card.at.x + 6,
                card.at.y + 4,
                pad_end("", filled, '━'),
                if chosen {
                    copper()
                } else {
                    jade()
                },
                surface
            );
            painter.put(
                card.at.x + card.width - 6,
                card.at.y + 4,
                from_usize(value) + "%",
                secondary(),
                surface
            );
        },
        None() => {
            painter.put(card.at.x + 2, card.at.y + 4, "context  —", quiet(), surface);
        },
    }
    return painter;
}

flow dossier(input: Painter, state: Dashboard, size: Size, selected: string) -> Painter {
    var painter = input;
    let top = size.rows - 11;
    let split = 34 + (size.columns - 33) / 2;
    let left_width = split - 37;
    painter.horizontal(34, top - 1, size.columns - 33, rule());
    painter.put(34, top + 1, "03   IN FOCUS", quiet());
    painter.put(split + 3, top + 1, "RECENT OUTPUT", quiet());
    painter.vertical(split, top + 3, 6, rule());
    match state.agents.iter().find(item => item.id == selected) {
        Some(item) => {
            painter.put(34, top + 3, clipped(item.label, left_width), ink(), base(), true);
            painter.put(34, top + 5, clipped(item.task, left_width), secondary());
            painter.put(34, top + 7, clipped(item.branch, left_width), copper());
            for (index, line) in item.output.iter().take(3).enumerate() {
                painter.put(split + 3, top + 3 + index * 2, "›", copper());
                painter.put(
                    split + 5,
                    top + 3 + index * 2,
                    clipped(line, size.columns - split - 4),
                    secondary()
                );
            }
        },
        None() => {
            painter.put(34, top + 4, "Select an agent to inspect its work.", secondary());
        },
    }
    return painter;
}

public flow compose(state: Dashboard, size: Size, selected: string, interactive: bool = false) -> Scene {
    if size.columns < 100 || size.rows < 44 {
        return compact(state, size, selected);
    }
    var painter = Painter {
        text = TextBuilder.new()
    };
    painter.append(escape() + "48;2;" + base() + "m" + escape() + "2J");
    painter = header(painter, state, size);
    painter = sidebar(painter, state, size, "");
    painter.put(34, 8, "02   CONSTELLATION", quiet());
    let active = state.agents.retain(item => match item.status {
        Status.Working => true,
        _ => false
    }).len();
    painter.put(size.columns - 14, 8, number(active) + " WORKING / " + number(state.agents.len()), copper());
    let detail_y = size.rows - 11;
    var y: usize = 11;
    while y < detail_y - 3 {
        var x: usize = 35;
        while x <= size.columns {
            painter.put(x, y, "·", "31;44;50");
            x = x + 6;
        }
        y = y + 2;
    }
    let visible = cards(state, size, selected);
    var grid: Map<string, Wire> = Map.new();
    var moving: Array<Array<Point>> = [];
    for link in state.links {
        match (
            visible.iter().find(card => card.value.id == link.source),
            visible.iter().find(card => card.value.id == link.target)
        ) {
            (Some(source), Some(target)) => {
                let points = route(source, target);
                grid = add_route(grid, points);
                match target.value.status {
                    Status.Working => {
                        moving = moving.push(points);
                    },
                    _ => (),
                }
            },
            _ => (),
        }
    }
    for wire in grid.values() {
        painter.put(wire.at.x, wire.at.y, wire_glyph(wire), rule());
    }
    let trails = moving.iter().enumerate().map(
        pair => {
            let (index, points) = pair;
            return Trail {
                cells = points.iter().map(at => Cell {
                    at,
                    glyph = wire_glyph(grid.get(key(at)).unwrap())
                }).collect(),
                phase = index * 7
            };
        }
    ).collect();
    for card in visible {
        painter = draw_card(painter, card, "");
    }
    painter.put(34, detail_y - 2, "◇ complete   ● working   ○ waiting", quiet());
    if visible.len() < state.agents.len() {
        painter.put(
            size.columns - 20,
            detail_y - 2,
            "+" + from_usize(state.agents.len() - visible.len()) + " outside viewport",
            secondary()
        );
    }
    painter.horizontal(1, size.rows - 1, size.columns, rule());
    painter.put(1, size.rows, if interactive {
        "LIVE"
    } else {
        "PREVIEW"
    }, copper());
    painter.put(
        13,
        size.rows,
        if interactive && !state.demo {
            "tab  conversation    Ctrl+C  interrupt    Ctrl+Q  quit"
        } else if interactive {
            "↑↓ / tab  select    space  pause    ?  keys    q  quit"
        } else {
            "--agent ID  select    --columns / --rows  viewport"
        },
        quiet()
    );
    painter.put(size.columns - 12, size.rows, "NOCTURNE / 01", secondary());
    return focus(
        Scene {
            background = "",
            canvas = painter.text.build(),
            visible,
            trails,
            selected = "",
            pulses = [],
        },
        state,
        size,
        selected
    );
}

// Selection changes reuse the neutral canvas and routed edges. Re-layout only
// when a requested card is outside the current viewport or the terminal resized.
public flow select(scene: Scene, state: Dashboard, size: Size, selected: string) -> Scene {
    if scene.selected == selected {
        return scene;
    }
    if !scene.visible.iter().any(card => card.value.id == selected) {
        return compose(state, size, selected, true);
    }
    return focus(scene, state, size, selected);
}

flow focus(scene: Scene, state: Dashboard, size: Size, selected: string) -> Scene {
    var painter = Painter {
        text = TextBuilder.new()
    };
    painter.append(scene.canvas);
    match scene.visible.iter().find(card => card.value.id == selected) {
        Some(card) => {
            painter = draw_card(painter, card, selected);
            if card.ordinal - 1 < (size.rows - 26) / 3 {
                painter = sidebar_agent(painter, card.value, card.ordinal - 1, true);
            }
        },
        None() => (),
    }
    painter = dossier(painter, state, size, selected);
    let pulses = scene.visible.iter().filter_map(
        card => {
            if card.value.status != Status.Working {
                return None();
            }
            return Some(
                Pulse {
                    at = Point {
                        x = card.at.x + 2,
                        y = card.at.y + 3
                    },
                    surface = if card.value.id == selected {
                        selected_surface()
                    } else {
                        panel()
                    },
                    phase = card.ordinal * 3,
                }
            );
        }
    ).collect();
    return scene {
        background = painter.text.build(),
        pulses,
        selected
    };
}

flow head(trail: Trail, tick: usize) -> usize {
    return (tick + trail.phase) % (trail.cells.len() + 8);
}

public flow animate(scene: Scene, tick: usize) -> string {
    var painter = Painter {
        text = TextBuilder.new()
    };
    // Restore all trails before painting any new particles, including crossings.
    if tick > 0 {
        for trail in scene.trails {
            let previous = head(trail, tick - 1);
            for offset in [0, 1, 2] {
                if previous >= offset {
                    match trail.cells.get(previous - offset) {
                        Some(cell) => {
                            painter.put(cell.at.x, cell.at.y, cell.glyph, rule());
                        },
                        None() => (),
                    }
                }
            }
        }
    }
    for trail in scene.trails {
        let current = head(trail, tick);
        for offset in [2, 1, 0] {
            if current >= offset {
                match trail.cells.get(current - offset) {
                    Some(cell) => {
                        let color = match offset {
                            0 => "242;207;165",
                            1 => "174;136;102",
                            _ => "101;91;76"
                        };
                        painter.put(cell.at.x, cell.at.y, if offset == 0 {
                            "•"
                        } else {
                            cell.glyph
                        }, color);
                    },
                    None() => (),
                }
            }
        }
    }
    let breath = [
        "113;100;80",
        "133;113;87",
        "155;128;95",
        "179;146;106",
        "202;162;118",
        "224;180;137",
        "239;199;157",
        "245;211;177"
    ];
    for pulse in scene.pulses {
        let phase = (tick + pulse.phase) % 32;
        let level = if phase < 16 {
            phase / 2
        } else {
            (31 - phase) / 2
        };
        painter.put(pulse.at.x, pulse.at.y, "●", breath.get(level).unwrap(), pulse.surface);
    }
    return painter.text.build();
}

flow compact(state: Dashboard, size: Size, selected: string) -> Scene {
    var painter = Painter {
        text = TextBuilder.new()
    };
    painter.append(escape() + "48;2;" + base() + "m" + escape() + "2J");
    var pulses: Array<Pulse> = [];
    if size.columns < 64 || size.rows < 18 {
        painter.put(1, 1, clipped("NOMO · enlarge terminal to 64 × 18", size.columns), copper());
        return Scene {
            background = painter.text.build(),
            canvas = "",
            visible = [],
            trails = [],
            pulses,
            selected,
        };
    }
    painter.put(1, 1, "n o m o", copper(), base(), true);
    painter.put(23, 1, clipped(state.project, size.columns - 25), ink());
    painter.vertical(20, 3, size.rows - 3, rule());
    let capacity = (size.rows - 4) / 2;
    let focus = state.agents.iter().position(item => item.id == selected).unwrap_or(0);
    let first = if focus >= capacity {
        focus + 1 - capacity
    } else {
        0
    };
    for (index, item) in state.agents.iter().enumerate().skip(first).take(capacity) {
        let y = 4 + (index - first) * 2;
        painter.put(1, y, status_glyph(item.status), status_color(item.status));
        painter.put(4, y, clipped(item.label, 15), if item.id == selected {
            copper()
        } else {
            secondary()
        });
    }
    match state.agents.iter().find(item => item.id == selected) {
        Some(item) => {
            painter.put(23, 4, status_glyph(item.status), status_color(item.status));
            painter.put(
                26,
                4,
                clipped(item.label + " / " + status_text(item.status), size.columns - 25),
                ink()
            );
            painter.put(23, 6, clipped(item.task, size.columns - 22), secondary());
            painter.put(23, 8, clipped(item.model, size.columns - 22), quiet());
            painter.horizontal(23, 10, size.columns - 22, rule());
            let shown = size.rows - 12;
            let skip = if item.output.len() > shown {
                item.output.len() - shown
            } else {
                0
            };
            for (index, line) in item.output.iter().skip(skip).enumerate() {
                painter.put(23, 12 + index, clipped(line, size.columns - 22), secondary());
            }
            if item.status == Status.Working {
                pulses = [Pulse {
                    at = Point {
                        x = 23,
                        y = 4
                    },
                    surface = base(),
                    phase = 0
                }];
            }
        },
        None() => (),
    }
    painter.put(
        1,
        size.rows,
        clipped(
            if state.demo {
                "↑↓ select   space pause   ? keys   q quit"
            } else {
                "tab conversation   Ctrl+C interrupt   Ctrl+Q quit"
            },
            size.columns
        ),
        quiet()
    );
    return Scene {
        background = painter.text.build(),
        canvas = "",
        visible = [],
        trails = [],
        pulses,
        selected,
    };
}

public flow help(size: Size) -> string {
    if size.columns < 64 || size.rows < 18 {
        return "";
    }
    var painter = Painter {
        text = TextBuilder.new()
    };
    let width = if size.columns > 70 {
        62
    } else {
        size.columns - 4
    };
    painter.fill(3, 3, width, 12, selected_surface());
    let lines = [
        "NOCTURNE / KEYBOARD",
        "",
        "↑ ↓ / j k / tab     Select an agent",
        "1–9 / home / end    Jump to an agent",
        "space              Pause / resume motion",
        "?                  Close this help",
        "q / esc / Ctrl+C    Exit demo",
        "",
        "The graph follows your selection and window size.",
        "Agent state changes only with application events."
    ];
    for (index, line) in lines.iter().enumerate() {
        painter.put(5, 4 + index, clipped(line, width - 4), ink(), selected_surface());
    }
    return painter.text.build();
}

flow wrapped(lines: Array<string>, columns: usize) -> Array<string> {
    var result: Array<string> = [];
    for raw in lines.iter().flat_map(raw => std.text.split_iter(raw, "\n")) {
        var line = TextBuilder.new();
        var used: usize = 0;
        for part in std.text.unicode.graphemes(plain(raw)) {
            let width = display_width(part).unwrap();
            if used + width > columns {
                result = result.push(line.build());
                line = TextBuilder.new();
                used = 0;
            }
            line.append(part);
            used = used + width;
        }
        result = result.push(line.build());
    }
    return result;
}

public flow conversation(
    state: Dashboard,
    size: Size,
    lines: Array<string>,
    partial: string,
    left: string,
    right: string,
    status: string,
    scroll: usize,
    tick: usize
) -> string {
    if size.columns < 64 || size.rows < 18 {
        return compact(state, size, "nomo").background;
    }
    var painter = Painter {
        text = TextBuilder.new()
    };
    painter.append(escape() + "48;2;" + base() + "m" + escape() + "2J");
    let full = size.columns >= 100 && size.rows >= 44;
    let x: usize = if full {
        34
    } else {
        23
    };
    let top: usize = if full {
        12
    } else {
        5
    };
    if full {
        painter = header(painter, state, size);
        painter = sidebar(painter, state, size, "nomo");
        painter.put(x, 8, "02   CONVERSATION", quiet());
    } else {
        painter.put(1, 1, "n o m o", copper(), base(), true);
        painter.put(x, 1, clipped(state.project, size.columns - x - 1), ink());
        painter.vertical(20, 3, size.rows - 3, rule());
        painter.put(1, 4, "Nomo", ink());
        painter.put(1, 6, "native session", quiet());
        painter.put(1, 9, "tab · topology", copper());
        painter.put(1, 11, "/sessions", secondary());
        painter.put(1, 13, "/history", secondary());
    }
    let width = size.columns - x + 1;
    let capacity = size.rows - top - 5;
    let rows = wrapped(lines.push(partial), width);
    let offset = if scroll > rows.len() {
        rows.len()
    } else {
        scroll
    };
    let end = rows.len() - offset;
    let start = if end > capacity {
        end - capacity
    } else {
        0
    };
    for (index, line) in rows.iter().skip(start).take(end - start).enumerate() {
        let color = if std.text.starts_with(line, "[ERROR") {
            "224;140;146"
        }
        else if std.text.starts_with(line, "[SESSION]") {
            jade()
        }
        else if std.text.contains(line, "approve") {
            copper()
        } else {
            ink()
        };
        painter.put(x, top + index, line, color);
    }
    painter.horizontal(x, size.rows - 5, width, rule());
    painter.put(x, size.rows - 4, status, copper());
    let before = plain(replace(left, "\n", " ↵ "));
    let caret = display_width(before).unwrap();
    let shown = if caret >= width {
        "…" + slice_columns(before, caret - width + 3, caret).unwrap()
    } else {
        before
    };
    let draft = shown + "▏" + replace(right, "\n", " ↵ ");
    painter.put(x, size.rows - 2, pad_end(clipped(draft, width), width, ' '), ink(), selected_surface());
    painter.put(
        1,
        size.rows,
        clipped("enter send   tab graph   pgup/dn history   Ctrl+C interrupt   Ctrl+Q quit", size.columns),
        quiet()
    );
    return painter.text.build() + live_tick(size, tick);
}

public flow live_tick(size: Size, tick: usize) -> string {
    if size.columns < 64 || size.rows < 18 {
        return "";
    }
    var painter = Painter {
        text = TextBuilder.new()
    };
    let symbols = ["·", "•", "●", "•"];
    painter.put(size.columns, 1, symbols.get(tick / 3 % 4).unwrap(), copper());
    return painter.text.build();
}
