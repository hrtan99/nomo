module nomo.adapters.tui.view;

import nomo.adapters.tui.state.{Agent, Dashboard, Status, status_text};
import nomo.adapters.tui.theme.Palette;
import nomo.adapters.tui.workspace.{Action, Desk, Pane, Picker, Turn, choices, navigate, duration_text};
import std.terminal.KeyCode;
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

// Keep the text and style at their painted coordinates so hit testing and
// selection can use the same layout that was written to the terminal.
public type Span = { x: usize, text: string, style: string };
type Viewport = { rows: Array<ChatRow>, start: usize, count: usize, x: usize, activity: bool, palette: Palette };
public type RowId = { turn: usize, paragraph: usize, line: usize };
public type Surface = { project: string, session: string, pane: Pane, picker: Picker };
public type Frame = { surface: Option<Surface>, ansi: string, private layers: Array<Map<usize, Array<Span>>>, private body: Option<Viewport> };

impl Frame {
    public flow empty() -> Frame { return Frame { surface = None(), ansi = "", layers = [], body = None() }; }

    public flow over(self, next: Frame) -> Frame {
        if next.layers.is_empty() { return self; }
        return self { ansi = self.ansi + next.ansi, layers = self.layers.extend(next.layers) };
    }

    // Selection needs the visible spans, without concatenating the terminal output.
    flow with_layers(self, overlay: Frame, status: Frame) -> Frame {
        return self { layers = self.layers.extend(overlay.layers).extend(status.layers) };
    }

    public flow row_id(self, x: usize, y: usize) -> Option<RowId> {
        let view = match self.body { Some(value) => value, None() => { return None(); } };
        if x < view.x || y < 5 || y - 5 >= view.count { return None(); }
        return Some(view.rows.get(view.start + y - 5).unwrap().id);
    }

    public flow visible_y(self, id: RowId, text: string) -> Option<usize> {
        let view = match self.body { Some(value) => value, None() => { return None(); } };
        var low = view.start;
        var high = low + view.count;
        while low < high {
            let mid = low + (high - low) / 2;
            let row = view.rows.get(mid).unwrap();
            let key = row.id;
            if key == id { return if row.text == text { Some(5 + mid - view.start) } else { None() }; }
            if key.turn < id.turn || (key.turn == id.turn && (key.paragraph < id.paragraph
                || (key.paragraph == id.paragraph && key.line < id.line))) { low = mid + 1; }
            else { high = mid; }
        }
        return None();
    }

    public flow spans(self, y: usize) -> Array<Span> {
        var spans: Array<Span> = [];
        for layer in self.layers { spans = spans.extend(layer.get(y).unwrap_or([])); }
        let view = match self.body { Some(value) => value, None() => { return spans; } };
        if y >= 5 && y - 5 < view.count {
            let row = view.rows.get(view.start + y - 5).unwrap();
            let color = row_color(row, view.activity, view.palette);
            let style = escape() + (if row.speaker { "0;1;" } else { "0;" }) + color + ";49m";
            spans = spans.retain(span => span.x < view.x).push(Span { x = view.x, text = row.text, style });
        }
        return spans;
    }
}

// The last paint of each layer is also the selection hit-test surface.
public type Screen = { base: Frame, editor: Frame, status: Frame };

impl Screen {
    public flow new(base: Frame) -> Screen {
        return Screen { base, editor = Frame.empty(), status = Frame.empty() };
    }

    public flow snapshot(self) -> Frame {
        return self.base.with_layers(self.editor, self.status);
    }

    public flow panel_columns(self, at: Point, size: Size) -> (usize, usize) {
        if self.base.surface == None() || at.y < 3 || at.y >= size.rows { return (1, size.columns); }
        let rail: usize = if size.columns >= 100 { 28 } else { 19 };
        if at.x < rail { return (1, rail - 1); }
        if at.x > rail { return (rail + 3, size.columns); }
        return (rail, rail);
    }
}

public type Scene = {
    background: Frame,
    private palette: Palette,
    private trails: Array<Trail>,
    private pulses: Array<Pulse>,
    private canvas: Frame,
    private visible: Array<Card>,
    private selected: string,
};

flow escape() -> string {
    return "\u{1b}[";
}

flow status_color(palette: Palette, status: Status) -> string {
    return match status {
        Status.Working => palette.copper,
        Status.Complete => palette.jade,
        Status.Blocked => palette.blocked,
        Status.Failed => palette.failed,
        Status.Waiting => palette.quiet,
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
flow printable(scalar: char) -> bool {
    let code = scalar.to_u32();
    return code == 9 || (code >= 32 && !(code >= 127 && code < 160) && code != 8232 && code != 8233);
}

flow plain(text: string) -> string {
    let clean = if chars(text).all(printable) { text }
        else { string { scalars = chars(text).filter(printable).collect() } };
    return if std.text.contains(clean, "\t") { expand_tabs(clean, 4).unwrap() } else { clean };
}

public flow clipped(text: string, columns: usize) -> string {
    let (value, width) = match display_width(text) {
        Ok(width) => (text, width),
        Err(_) => {
            let clean = plain(text);
            (clean, display_width(clean).unwrap())
        },
    };
    if width <= columns {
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
    palette: Palette,
    text: TextBuilder,
    rows: Map<usize, Array<Span>>
};

impl Painter {
    flow finish(self) -> Frame {
        return Frame { surface = None(), ansi = self.text.build(), layers = [self.rows], body = None() };
    }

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
        surface: string = "49",
        bold: bool = false
    ) -> unit {
        let style = escape() + "0;" + color + ";" + surface + "m" + (if bold { escape() + "1m" } else { "" });
        let row = self.rows.get(y).unwrap_or([]);
        var output = self.text;
        output.append(escape() + from_usize(y) + ";" + from_usize(x) + "H" + style + text);
        self = self { rows = self.rows.insert(y, row.push(Span { x, text, style })), text = output };
    }

    flow fill(var self, x: usize, y: usize, width: usize, height: usize, surface: string) -> unit {
        let line = pad_end("", width, ' ');
        var row: usize = 0;
        while row < height {
            self.put(x, y + row, line, self.palette.ink, surface);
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
    let palette = input.palette;
    painter.put(1, 1, "▛▀▜", palette.copper);
    painter.put(1, 2, "▙ ▟", palette.copper);
    painter.put(7, 1, "n o m o", palette.ink, "49", true);
    painter.put(7, 3, "N O C T U R N E", palette.quiet);
    painter.put(34, 1, clipped(state.project, size.columns - 58), palette.ink);
    painter.put(34, 3, clipped(state.title, size.columns - 52), palette.secondary);
    painter.put(size.columns - 14, 1, if state.demo {
        "◇  DEMO SESSION"
    } else {
        "◇  LIVE SESSION"
    }, palette.copper);
    painter.put(size.columns - 14, 3, "AGENT WORKSPACE", palette.quiet);
    painter.horizontal(1, 5, size.columns, palette.rule);
    return painter;
}

flow sidebar_agent(input: Painter, item: Agent, index: usize, chosen: bool) -> Painter {
    var painter = input;
    let palette = input.palette;
    let y = 19 + index * 3;
    let surface = if chosen {
        palette.selected
    } else {
        "49"
    };
    if chosen {
        painter.fill(1, y - 1, 26, 3, surface);
        painter.put(1, y, "▎", palette.copper, surface);
    }
    painter.put(2, y, number(index + 1), palette.quiet, surface);
    painter.put(6, y, clipped(item.label, 17), if chosen {
        palette.ink
    } else {
        palette.secondary
    }, surface, chosen);
    painter.put(25, y, status_glyph(item.status), status_color(palette, item.status), surface);
    painter.put(6, y + 1, status_text(item.status), status_color(palette, item.status), surface);
    return painter;
}

flow sidebar(input: Painter, state: Dashboard, size: Size, selected: string) -> Painter {
    var painter = input;
    let palette = input.palette;
    painter.put(2, 8, "01   MISSION", palette.quiet);
    painter.put(2, 10, clipped(state.project, 25), palette.ink);
    painter.put(2, 12, clipped(state.title, 25), palette.secondary);
    painter.put(2, 16, "ENSEMBLE", palette.quiet);
    painter.put(24, 16, number(state.agents.len()), palette.copper);
    let activity_y = size.rows - 8;
    let capacity = (activity_y - 18) / 3;
    for (index, item) in state.agents.iter().take(capacity).enumerate() {
        painter = sidebar_agent(painter, item, index, item.id == selected);
    }
    painter.put(2, activity_y, "LAST SIGNALS", palette.quiet);
    let skip = if state.activity.len() > 2 {
        state.activity.len() - 2
    } else {
        0
    };
    for (index, item) in state.activity.iter().skip(skip).enumerate() {
        let y = activity_y + 2 + index * 2;
        painter.put(2, y, clipped(item.time, 5), palette.quiet);
        painter.put(8, y, clipped(item.text, 19), palette.secondary);
    }
    painter.vertical(29, 8, size.rows - 11, palette.rule);
    return painter;
}

flow draw_card(input: Painter, card: Card, selected: string) -> Painter {
    var painter = input;
    let palette = input.palette;
    let chosen = card.value.id == selected;
    let surface = if chosen {
        palette.selected
    } else {
        palette.panel
    };
    let accent = if chosen {
        palette.copper
    } else {
        palette.rule
    };
    painter.fill(card.at.x, card.at.y, card.width, 6, surface);
    painter.put(card.at.x, card.at.y, "╶──", accent, surface);
    painter.put(card.at.x + card.width - 3, card.at.y, number(card.ordinal), palette.quiet, surface);
    painter.put(
        card.at.x + 2,
        card.at.y + 1,
        clipped(card.value.label, card.width - 4),
        palette.ink,
        surface,
        chosen
    );
    painter.put(card.at.x + 2, card.at.y + 2, clipped(card.value.model, card.width - 4), palette.quiet, surface);
    painter.put(
        card.at.x + 2,
        card.at.y + 3,
        status_glyph(card.value.status),
        status_color(palette, card.value.status),
        surface
    );
    painter.put(
        card.at.x + 4,
        card.at.y
            + 3,
        clipped(status_text(card.value.status), card.width - 5),
        status_color(palette, card.value.status),
        surface
    );
    match card.value.context_percent {
        Some(value) => {
            let maximum = card.width - 14;
            let filled = maximum * value / 100;
            painter.put(card.at.x + 2, card.at.y + 4, "ctx", palette.quiet, surface);
            painter.put(card.at.x + 6, card.at.y + 4, pad_end("", maximum, '━'), palette.rule, surface);
            painter.put(
                card.at.x + 6,
                card.at.y + 4,
                pad_end("", filled, '━'),
                if chosen {
                    palette.copper
                } else {
                    palette.jade
                },
                surface
            );
            painter.put(
                card.at.x + card.width - 6,
                card.at.y + 4,
                from_usize(value) + "%",
                palette.secondary,
                surface
            );
        },
        None() => {
            painter.put(card.at.x + 2, card.at.y + 4, "context  —", palette.quiet, surface);
        },
    }
    return painter;
}

flow dossier(input: Painter, state: Dashboard, size: Size, selected: string) -> Painter {
    var painter = input;
    let palette = input.palette;
    let top = size.rows - 11;
    let split = 34 + (size.columns - 33) / 2;
    let left_width = split - 37;
    painter.horizontal(34, top - 1, size.columns - 33, palette.rule);
    painter.put(34, top + 1, "03   IN FOCUS", palette.quiet);
    painter.put(split + 3, top + 1, "RECENT OUTPUT", palette.quiet);
    painter.vertical(split, top + 3, 6, palette.rule);
    match state.agents.iter().find(item => item.id == selected) {
        Some(item) => {
            painter.put(34, top + 3, clipped(item.label, left_width), palette.ink, "49", true);
            painter.put(34, top + 5, clipped(item.task, left_width), palette.secondary);
            painter.put(34, top + 7, clipped(item.branch, left_width), palette.copper);
            for (index, line) in item.output.iter().take(3).enumerate() {
                painter.put(split + 3, top + 3 + index * 2, "›", palette.copper);
                painter.put(
                    split + 5,
                    top + 3 + index * 2,
                    clipped(line, size.columns - split - 4),
                    palette.secondary
                );
            }
        },
        None() => {
            painter.put(34, top + 4, "Select an agent to inspect its work.", palette.secondary);
        },
    }
    return painter;
}

public flow compose(state: Dashboard, size: Size, selected: string, palette: Palette, interactive: bool = false) -> Scene {
    if size.columns < 100 || size.rows < 44 {
        return compact(state, size, selected, palette);
    }
    var painter = Painter {
        palette,
        text = TextBuilder.new(), rows = Map.new()
    };
    painter.append(escape() + "0;49m" + escape() + "2J");
    painter = header(painter, state, size);
    painter = sidebar(painter, state, size, "");
    painter.put(34, 8, "02   CONSTELLATION", palette.quiet);
    let active = state.agents.retain(item => match item.status {
        Status.Working => true,
        _ => false
    }).len();
    painter.put(size.columns - 14, 8, number(active) + " WORKING / " + number(state.agents.len()), palette.copper);
    let detail_y = size.rows - 11;
    var y: usize = 11;
    while y < detail_y - 3 {
        var x: usize = 35;
        while x <= size.columns {
            painter.put(x, y, "·", palette.grid);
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
        painter.put(wire.at.x, wire.at.y, wire_glyph(wire), palette.rule);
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
    painter.put(34, detail_y - 2, "◇ complete   ● working   ○ waiting", palette.quiet);
    if visible.len() < state.agents.len() {
        painter.put(
            size.columns - 20,
            detail_y - 2,
            "+" + from_usize(state.agents.len() - visible.len()) + " outside viewport",
            palette.secondary
        );
    }
    painter.horizontal(1, size.rows - 1, size.columns, palette.rule);
    painter.put(1, size.rows, if interactive {
        "LIVE"
    } else {
        "PREVIEW"
    }, palette.copper);
    painter.put(
        13,
        size.rows,
        if interactive && !state.demo {
            "Tab conversation   Drag to copy   Ctrl+Q quit"
        } else if interactive {
            "↑↓ select   Drag to copy   space pause   ? keys   q quit"
        } else {
            "--agent ID  select    --columns / --rows  viewport"
        },
        palette.quiet
    );
    painter.put(size.columns - 12, size.rows, "NOCTURNE / 01", palette.secondary);
    return focus(
        Scene {
            palette,
            background = Frame.empty(),
            canvas = painter.finish(),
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
        return compose(state, size, selected, scene.palette, true);
    }
    return focus(scene, state, size, selected);
}

flow focus(scene: Scene, state: Dashboard, size: Size, selected: string) -> Scene {
    let palette = scene.palette;
    var painter = Painter {
        palette,
        text = TextBuilder.new(), rows = Map.new()
    };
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
                        palette.selected
                    } else {
                        palette.panel
                    },
                    phase = card.ordinal * 3,
                }
            );
        }
    ).collect();
    return scene {
        background = scene.canvas.over(painter.finish()),
        pulses,
        selected
    };
}

flow head(trail: Trail, tick: usize) -> usize {
    return (tick + trail.phase) % (trail.cells.len() + 8);
}

public flow animate(scene: Scene, tick: usize) -> Frame {
    let palette = scene.palette;
    var painter = Painter {
        palette,
        text = TextBuilder.new(), rows = Map.new()
    };
    // Restore all trails before painting any new particles, including crossings.
    if tick > 0 {
        for trail in scene.trails {
            let previous = head(trail, tick - 1);
            for offset in [0, 1, 2] {
                if previous >= offset {
                    match trail.cells.get(previous - offset) {
                        Some(cell) => {
                            painter.put(cell.at.x, cell.at.y, cell.glyph, palette.rule);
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
                        let color = palette.trail.get(offset).unwrap();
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
    for pulse in scene.pulses {
        let phase = (tick + pulse.phase) % 32;
        let level = if phase < 16 {
            phase / 2
        } else {
            (31 - phase) / 2
        };
        painter.put(pulse.at.x, pulse.at.y, "●", palette.breath.get(level).unwrap(), pulse.surface);
    }
    return painter.finish();
}

flow compact(state: Dashboard, size: Size, selected: string, palette: Palette) -> Scene {
    var painter = Painter {
        palette,
        text = TextBuilder.new(), rows = Map.new()
    };
    painter.append(escape() + "0;49m" + escape() + "2J");
    var pulses: Array<Pulse> = [];
    if size.columns < 64 || size.rows < 18 {
        painter.put(1, 1, clipped("NOMO · enlarge terminal to 64 × 18", size.columns), palette.copper);
        return Scene {
            palette,
            background = painter.finish(),
            canvas = Frame.empty(),
            visible = [],
            trails = [],
            pulses,
            selected,
        };
    }
    painter.put(1, 1, "n o m o", palette.copper, "49", true);
    painter.put(23, 1, clipped(state.project, size.columns - 25), palette.ink);
    painter.vertical(20, 3, size.rows - 3, palette.rule);
    let capacity = (size.rows - 4) / 2;
    let focus = state.agents.iter().position(item => item.id == selected).unwrap_or(0);
    let first = if focus >= capacity {
        focus + 1 - capacity
    } else {
        0
    };
    for (index, item) in state.agents.iter().enumerate().skip(first).take(capacity) {
        let y = 4 + (index - first) * 2;
        painter.put(1, y, status_glyph(item.status), status_color(palette, item.status));
        painter.put(4, y, clipped(item.label, 15), if item.id == selected {
            palette.copper
        } else {
            palette.secondary
        });
    }
    match state.agents.iter().find(item => item.id == selected) {
        Some(item) => {
            painter.put(23, 4, status_glyph(item.status), status_color(palette, item.status));
            painter.put(
                26,
                4,
                clipped(item.label + " / " + status_text(item.status), size.columns - 25),
                palette.ink
            );
            painter.put(23, 6, clipped(item.task, size.columns - 22), palette.secondary);
            painter.put(23, 8, clipped(item.model, size.columns - 22), palette.quiet);
            painter.horizontal(23, 10, size.columns - 22, palette.rule);
            let shown = size.rows - 12;
            let skip = if item.output.len() > shown {
                item.output.len() - shown
            } else {
                0
            };
            for (index, line) in item.output.iter().skip(skip).enumerate() {
                painter.put(23, 12 + index, clipped(line, size.columns - 22), palette.secondary);
            }
            if item.status == Status.Working {
                pulses = [Pulse {
                    at = Point {
                        x = 23,
                        y = 4
                    },
                    surface = "49",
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
                "↑↓ select   Drag to copy   space pause   ? keys   q quit"
            } else {
                "Tab conversation   Drag to copy   Ctrl+Q quit"
            },
            size.columns
        ),
        palette.quiet
    );
    return Scene {
        palette,
        background = painter.finish(),
        canvas = Frame.empty(),
        visible = [],
        trails = [],
        pulses,
        selected,
    };
}

public flow help(size: Size, palette: Palette) -> Frame {
    if size.columns < 64 || size.rows < 18 {
        return Frame.empty();
    }
    var painter = Painter {
        palette,
        text = TextBuilder.new(), rows = Map.new()
    };
    let width = if size.columns > 70 {
        62
    } else {
        size.columns - 4
    };
    painter.fill(3, 3, width, 12, palette.selected);
    let lines = [
        "NOCTURNE / KEYBOARD",
        "",
        "↑ ↓ / j k           Select an agent",
        "1–9 / home / end    Jump to an agent",
        "space              Pause / resume motion",
        "?                  Close this help",
        "q / esc / Ctrl+C    Exit demo",
        "",
        "The graph follows your selection and window size.",
        "Agent state changes only with application events."
    ];
    for (index, line) in lines.iter().enumerate() {
        painter.put(5, 4 + index, clipped(line, width - 4), palette.ink, palette.selected);
    }
    return painter.finish();
}

// Plain prose wraps at spaces. Measure each distinct word once, leaving Unicode
// segmentation and ambiguous terminal widths to the standard library.
flow word_width(word: string) -> Option<usize> {
    if std.text.is_ascii(word) { return Some(word.length); }
    // A space can be part of a grapheme (combining mark or Prepend). Such
    // lines use the grapheme path so a line break never splits that cluster.
    if std.text.unicode.graphemes(" " + word).nth(0) != Some(" ")
        || std.text.unicode.graphemes(word + " ").last() != Some(" ") { return None(); }
    return Some(display_width(word).unwrap());
}

flow wrap_words(clean: string, columns: usize) -> Option<Array<string>> {
    var rows: Array<string> = [];
    var line = TextBuilder.new();
    var used: usize = 0;
    var first = true;
    var widths: Map<string, usize> = Map.new();
    for word in std.text.split_iter(clean, " ") {
        let width = match widths.get(word) {
            Some(value) => value,
            None() => {
                let measured = match word_width(word) { Some(value) => value, None() => { return None(); } };
                if measured > columns { return None(); }
                widths = widths.insert(word, measured);
                measured
            },
        };
        if !first {
            if used + 1 + width > columns {
                rows = rows.push(line.build());
                line = TextBuilder.new();
                used = 0;
            } else { line.append(" "); used = used + 1; }
        }
        line.append(word);
        used = used + width;
        first = false;
    }
    return Some(rows.push(line.build()));
}

flow wrap_line(raw: string, columns: usize, prose: bool) -> Array<string> {
    let clean = plain(raw);
    if clean.length <= columns { return [clean]; }
    if prose && !std.text.starts_with(clean, " ") {
        match wrap_words(clean, columns) { Some(rows) => { return rows; }, None() => (), }
    }
    var rows: Array<string> = [];
    var line = TextBuilder.new();
    var used: usize = 0;
    var widths: Map<string, usize> = Map.new();
    for part in std.text.unicode.graphemes(clean) {
        let width = match widths.get(part) {
            Some(value) => value,
            None() => {
                let cells = if part.length == 1 { 1 } else { display_width(part).unwrap() };
                widths = widths.insert(part, cells);
                cells
            },
        };
        if used + width > columns {
            let full = line.build();
            line = TextBuilder.new();
            used = 0;
            if prose && part == " " { rows = rows.push(full); continue; }
            let space = if prose && !std.text.starts_with(raw, " ") { std.text.rsplit_once(full, " ") } else { None() };
            match space {
                Some((head, tail)) => {
                    rows = rows.push(head);
                    line.append(tail);
                    used = display_width(tail).unwrap();
                },
                None() => { rows = rows.push(full); },
            }
        }
        line.append(part);
        used = used + width;
    }
    return rows.push(line.build());
}

flow body_rows(turn: Turn, paragraph: usize, text: string, width: usize) -> Array<ChatRow> {
    return wrap_line(text, width, true).iter().enumerate().map(pair => {
        let (line, text) = pair;
        return ChatRow { id = RowId { turn = turn.id, paragraph, line }, text, speaker = false, role = turn.role };
    }).collect();
}

flow wrapped(lines: Array<string>, columns: usize) -> Array<string> {
    var result: Array<string> = [];
    for raw in lines.iter().flat_map(raw => std.text.split_iter(raw, "\n")) {
        result = result.extend(wrap_line(raw, columns, false));
    }
    return result;
}

type ChatRow = { id: RowId, text: string, speaker: bool, role: string };
type TranscriptRows = {
    rows: Array<ChatRow>,
    remaining_turns: usize,
    paragraphs: Array<string>,
    remaining_lines: usize,
};

public type TranscriptCache = {
    private turns: Array<Turn>,
    private pending: string,
    private lines: Array<string>,
    private partial: string,
    private activity: bool,
    private columns: usize,
    private ink: string,
    private layout: TranscriptRows,
    private painted: bytes,
    private offsets: Array<usize>,
};

impl TranscriptCache {
    public flow empty() -> TranscriptCache {
        return TranscriptCache {
            turns = [], pending = "", lines = [], partial = "", activity = false,
            columns = 0, ink = "", layout = TranscriptRows { rows = [], remaining_turns = 0, paragraphs = [], remaining_lines = 0 },
            painted = "".utf8, offsets = [0],
        };
    }

    public flow project(self, desk: Desk, size: Size, scroll: usize, lines: Array<string>,
        partial: string, colors: Palette) -> TranscriptCache {
        if size.columns < 64 || size.rows < 18 || desk.pane == Pane.Graph || desk.picker != Picker.Closed {
            return self;
        }
        let activity = desk.pane == Pane.Activity;
        let compatible = self.columns == size.columns && self.activity == activity && self.ink == colors.ink;
        let same_turns = compatible && !activity && self.turns == desk.turns;
        let same = if activity { compatible && self.lines == lines && self.partial == partial }
            else { same_turns && self.pending == desk.pending };
        let needed = size.rows - 9 + scroll;
        if same && ((self.layout.remaining_turns == 0 && self.layout.remaining_lines == 0) || self.layout.rows.len() >= needed) {
            return self;
        }
        let x: usize = if size.columns >= 100 { 31 } else { 22 };
        let width = size.columns - x;
        let prose_width = if width > 94 { 94 } else { width };
        let append_prompt = same_turns && self.pending == "" && desk.pending != "" && desk.pending.length <= needed * width
            && ((self.layout.remaining_turns == 0 && self.layout.remaining_lines == 0) || self.layout.rows.len() >= needed);
        let added = if append_prompt { turn_rows(pending_turn(desk), prose_width) } else { [] };
        let layout = if append_prompt {
            let previous = self.layout;
            previous { rows = previous.rows.extend(added) }
        } else if activity {
            TranscriptRows { rows = activity_rows(lines, partial, width), remaining_turns = 0, paragraphs = [], remaining_lines = 0 }
        } else {
            transcript(desk, prose_width, if same && scroll > 0 { needed + size.rows } else { needed }, if same { Some(self.layout) } else { None() })
        };
        // Every row starts on a UTF-8 boundary. Scroll with a single byte slice
        // and keep the sidebar, title, input field and status line on screen.
        let next_line = escape() + "K" + escape() + "1E" + escape() + from_usize(x) + "G";
        var paint = TextBuilder.new();
        let base = if append_prompt { self.painted } else { "".utf8 };
        var offsets: Array<usize> = if append_prompt { self.offsets } else { [0] };
        for row in (if append_prompt { added } else { layout.rows }) {
            let color = row_color(row, activity, colors);
            paint.append(escape() + (if row.speaker { "0;1;" } else { "0;" }) + color + ";49m" + row.text + next_line);
            offsets = offsets.push(base.length + paint.len_bytes());
        }
        return TranscriptCache {
            turns = desk.turns, pending = desk.pending, lines, partial, activity, columns = size.columns,
            ink = colors.ink, layout, painted = base + paint.build().utf8, offsets,
        };
    }

    // Opening is read-only until the worker publishes the authoritative snapshot.
    public flow opening(self, desk: Desk, id: string) -> Desk {
        let title = desk.sessions.iter().find(item => item.id == id).map(item => item.title).unwrap_or(id);
        return desk { session = id, title, turns = self.turns, pending = "", earlier = 0, unresolved = [] };
    }

    public flow prepend(self, turns: Array<Turn>, added: usize) -> TranscriptCache {
        let previous = self.layout;
        return self { turns, layout = previous { remaining_turns = previous.remaining_turns + added } };
    }

    public flow needs_earlier(self, size: Size, scroll: usize) -> bool {
        return size.columns >= 64 && size.rows >= 18 && (self.layout.remaining_turns == 0 && self.layout.remaining_lines == 0)
            && self.layout.rows.len() < size.rows - 9 + scroll;
    }

    public flow limit(self, size: Size, requested: usize) -> usize {
        if size.rows < 18 || size.columns < 64 { return 0; }
        let capacity = size.rows - 9;
        let max_scroll = if self.layout.rows.len() > capacity { self.layout.rows.len() - capacity } else { 0 };
        return if requested > max_scroll { max_scroll } else { requested };
    }

    flow window(self, size: Size, scroll: usize) -> (usize, usize) {
        let end = self.layout.rows.len() - self.limit(size, scroll);
        let start = if end > size.rows - 9 { end - (size.rows - 9) } else { 0 };
        return (start, end);
    }

    public flow viewport(self, size: Size, scroll: usize, palette: Palette, base: Frame) -> (bytes, Frame) {
        let (start, end) = self.window(size, scroll);
        let x: usize = if size.columns >= 100 { 31 } else { 22 };
        let view = Viewport { rows = self.layout.rows, start, count = end - start, x, activity = self.activity, palette };
        let from = self.offsets.get(start).unwrap();
        let until = self.offsets.get(end).unwrap();
        let home = if size.columns >= 100 { "\u{1b}[5;31H" } else { "\u{1b}[5;22H" };
        return (home.utf8 + self.painted[from, until)?.unwrap(), base { body = Some(view) });
    }
}

flow activity_rows(lines: Array<string>, partial: string, width: usize) -> Array<ChatRow> {
    return wrapped(lines.push(partial), width).iter().enumerate().map(pair => {
        let (line, text) = pair;
        return ChatRow { id = RowId { turn = 0, paragraph = 0, line }, text, speaker = false, role = "" };
    }).collect();
}

flow row_color(row: ChatRow, activity: bool, palette: Palette) -> string {
    return if row.role == "error" { palette.failed }
        else if row.speaker { if row.role == "assistant" { palette.jade } else { palette.copper } }
        else if activity && std.text.starts_with(row.text, "[ERROR") { palette.failed }
        else { palette.ink };
}

flow pending_turn(desk: Desk) -> Turn {
    return Turn { id = desk.turns.iter().last().map(item => item.id + 1).unwrap_or(0),
        role = "user", text = desk.pending, elapsed = None() };
}

flow heading(turn: Turn) -> ChatRow {
    return ChatRow {
        text = (match turn.role { "error" => "Model error", "assistant" => "Nomo", _ => "You" }) + match turn.elapsed {
            Some(value) => "  ·  " + duration_text(value),
            None() => "",
        },
        id = RowId { turn = turn.id, paragraph = 0, line = 0 }, speaker = true, role = turn.role,
    };
}

flow separator(turn: Turn, count: usize) -> ChatRow {
    return ChatRow { id = RowId { turn = turn.id, paragraph = count + 1, line = 0 }, text = "", speaker = false, role = turn.role };
}

flow turn_rows(turn: Turn, width: usize) -> Array<ChatRow> {
    var rows = [heading(turn)];
    let parts = std.text.split(turn.text, "\n");
    for (index, part) in parts.iter().enumerate() {
        rows = rows.extend(body_rows(turn, index + 1, part, width));
    }
    return rows.push(separator(turn, parts.len()));
}

flow transcript(desk: Desk, width: usize, needed: usize, previous: Option<TranscriptRows> = None()) -> TranscriptRows {
    let turns = if desk.pending == "" { desk.turns } else { desk.turns.push(pending_turn(desk)) };
    var layout = previous.unwrap_or(TranscriptRows { rows = [], remaining_turns = turns.len(), paragraphs = [], remaining_lines = 0 });
    while layout.rows.len() < needed && (layout.remaining_turns > 0 || layout.remaining_lines > 0) {
        if layout.remaining_lines == 0 {
            let index = layout.remaining_turns - 1;
            let turn = turns.get(index).unwrap();
            let paragraphs = std.text.split(turn.text, "\n");
            layout = layout { paragraphs, remaining_lines = paragraphs.len(), remaining_turns = index,
                rows = [separator(turn, paragraphs.len())].extend(layout.rows) };
        }
        let turn = turns.get(layout.remaining_turns).unwrap();
        let line = layout.remaining_lines - 1;
        let body = body_rows(turn, line + 1, layout.paragraphs.get(line).unwrap(), width);
        layout = layout { remaining_lines = line, rows = body.extend(layout.rows) };
        if line == 0 { layout = layout { paragraphs = [], rows = [heading(turn)].extend(layout.rows) }; }
    }
    return layout;
}

flow picker_view(input: Painter, desk: Desk, x: usize, top: usize, width: usize, height: usize) -> Painter {
    var painter = input;
    let colors = input.palette;
    let folder = desk.picker == Picker.Folder;
    let recovery = desk.picker == Picker.Recovery;
    let model = desk.picker == Picker.Models || desk.picker == Picker.ModelName;
    let custom = desk.picker == Picker.ModelName;
    let title = if model { "Choose model" } else if recovery { "Recover previous turn" } else if folder { "Open folder" }
        else if desk.picker == Picker.Projects { "Choose project" } else { "Choose session" };
    painter.put(x, top, title, colors.ink, "49", true);
    let inset: usize = if recovery || model { 6 } else { 2 };
    if model {
        painter.put(x, top + 1, clipped(desk.service, width), colors.secondary);
        painter.put(x, top + 2, clipped("Current: " + desk.model, width), colors.jade);
        painter.put(x, top + 3, clipped("Restarts Nomo; finish live jobs before switching.", width), colors.secondary);
        if !custom {
            painter = folder_editor(painter, "Filter: " + desk.path, x, top + 4, width);
        }
    }
    if recovery {
        painter.put(x, top + 1, clipped("The previous model turn has no saved completion.", width), colors.secondary);
        painter.put(x, top + 2, clipped("Inspect Activity /runs for unfinished tool work.", width), colors.secondary);
        painter.put(x, top + 3, clipped("Enter closes this record. The outcome stays unknown.", width), colors.copper);
        painter.put(x, top + 4, clipped("Your draft stays here. Enter again to send it later.", width), colors.secondary);
    }
    if folder || custom {
        painter.put(x, top + (if custom { 6 } else { 2 }), if custom { "Model ID" } else { "Folder path" }, colors.secondary);
        painter = folder_editor(painter, desk.path, x, top + (if custom { 7 } else { 3 }), width);
    } else {
        let items = choices(desk);
        let count = height - inset - 2;
        let first = if desk.cursor >= count { desk.cursor + 1 - count } else { 0 };
        for (index, item) in items.iter().enumerate().skip(first).take(count) {
            let selected = index == desk.cursor;
            let surface = if selected { colors.selected } else { "49" };
            let detail = if (desk.picker == Picker.Sessions || recovery) && item.id != "" {
                "  ·  " + item.id
            } else if model && item.id == desk.model { "  ·  current" }
            else { "" };
            let line = (if selected { "› " } else { "  " }) + item.title + detail;
            painter.put(x, top + inset + index - first, pad_end(clipped(line, width), width, ' '), colors.ink, surface, selected);
        }
    }
    painter.put(x, top + height - 1, clipped(if recovery { "Enter close record   Esc cancel" }
        else if custom { "Enter use ID   Esc cancel" }
        else if model { "↑↓ select   Enter switch   Esc cancel" }
        else if folder { "Enter open   Esc cancel" } else { "↑↓ select   Enter open   Esc cancel" }, width), colors.copper);
    return painter;
}

public flow conversation(
    state: Dashboard,
    desk: Desk,
    size: Size,
    lines: Array<string>,
    partial: string,
    left: string,
    right: string,
    status: string,
    scroll: usize,
    tick: usize,
    palette: Palette,
    transcript_cache: Option<TranscriptCache> = None()
) -> Frame {
    if size.columns < 64 || size.rows < 18 {
        return compact(state, size, "nomo", palette).background;
    }
    var painter = Painter { palette, text = TextBuilder.new(), rows = Map.new() };
    painter.append(escape() + "0;49m" + escape() + "2J");
    let rail: usize = if size.columns >= 100 { 28 } else { 19 };
    let x = rail + 3;
    let width = size.columns - x;
    let activity = desk.pane == Pane.Activity;
    painter.put(2, 1, "n o m o", palette.copper, "49", true);
    painter.put(x, 1, if activity { "Run activity" } else { "Conversation" }, palette.ink, "49", true);
    painter.put(x + 15, 1, clipped(state.project, width - 16), palette.secondary);
    painter.horizontal(1, 2, size.columns, palette.rule);
    painter.vertical(rail, 3, size.rows - 3, palette.rule);
    painter.put(2, 4, "Projects  Ctrl+O", palette.copper);
    let parts = std.text.split(state.project, "/");
    let folder = parts.iter().last().unwrap_or(state.project);
    painter.put(2, 5, clipped(if folder == "" { state.project } else { folder }, rail - 3), palette.ink, "49", true);
    painter.put(2, 7, "Sessions  Ctrl+S", palette.copper);
    painter.put(2, 8, clipped("+ New     Ctrl+N", rail - 3), palette.secondary);
    let count = size.rows - 17;
    let active = desk.sessions.iter().position(item => item.id == desk.session).unwrap_or(0);
    let first_session = if active >= count { active + 1 - count } else { 0 };
    for (index, item) in desk.sessions.iter().enumerate().skip(first_session).take(count) {
        let chosen = item.id == desk.session;
        let row = (if chosen { "› " } else { "  " }) + item.title;
        painter.put(2, 10 + index - first_session, pad_end(clipped(row, rail - 3), rail - 3, ' '),
            if chosen { palette.ink } else { palette.secondary },
            if chosen { palette.selected } else { "49" }, chosen);
    }
    painter.put(2, size.rows - 6, "Model     Ctrl+P", palette.copper);
    painter.put(2, size.rows - 5, clipped(desk.model, rail - 3), palette.ink);
    painter.put(2, size.rows - 3, "Topology  Tab", palette.secondary);
    painter.put(2, size.rows - 2, "Activity  Ctrl+L", palette.secondary);
    let surface = Some(Surface { project = state.project, session = desk.session, pane = desk.pane, picker = desk.picker });
    let active_title = desk.title + (if desk.session == "" { "" } else { "  ·  " + desk.session });
    painter.put(x, 3, clipped(active_title, width), palette.secondary);
    if desk.picker != Picker.Closed {
        painter = picker_view(painter, desk, x, 5, width, size.rows - 6);
        let frame = painter.finish();
        return frame { surface };
    }
    let top: usize = 5;
    let capacity = size.rows - top - 4;
    let rows = match transcript_cache {
        Some(cache) => cache.layout.rows,
        None() => if activity { activity_rows(lines, partial, width) }
            else { transcript(desk, if width > 94 { 94 } else { width }, capacity + scroll).rows },
    };
    let max_scroll = if rows.len() > capacity { rows.len() - capacity } else { 0 };
    let offset = if scroll > max_scroll { max_scroll } else { scroll };
    let end = rows.len() - offset;
    let start = if end > capacity {
        end - capacity
    } else {
        0
    };
    if rows.is_empty() && !activity {
        painter.put(x, top + 1, clipped(if status == "Opening conversation…" { status }
            else { "What would you like to work on?" }, width), palette.secondary);
    }
    for (index, row) in rows.iter().skip(start).take(end - start).enumerate() {
        let color = row_color(row, activity, palette);
        painter.put(x, top + index, row.text, color, "49", row.speaker);
    }
    painter.horizontal(x, size.rows - 4, width, palette.rule);
    painter.put(x, size.rows - 3, if std.text.starts_with(status, "READY") && !desk.unresolved.is_empty() {
        clipped("RECOVERY REQUIRED  ·  Ctrl+R", width)
    } else { status }, palette.copper);
    painter = composer(painter, size, left, right, status, state.demo);
    painter.put(
        1,
        size.rows,
        clipped(if state.demo { "Drag to copy   Wheel scroll   Tab topology   Ctrl+O projects   q quit" } else { "Enter send   Drag to copy   Wheel scroll   Tab topology   Ctrl+Q quit" }, size.columns),
        palette.quiet
    );
    let view = Viewport { rows, start, count = end - start, x, activity, palette };
    let frame = painter.finish().over(live_tick(size, tick, palette));
    return frame { surface, body = Some(view) };
}

// Coordinates here are painter cells (one based), shared by live and demo input.
public flow point(desk: Desk, size: Size, x: usize, y: usize, ready: bool) -> (Desk, Action) {
    if size.columns < 64 || size.rows < 18 { return (desk, Action.Handled); }
    let rail: usize = if size.columns >= 100 { 28 } else { 19 };
    if x < rail {
        if y == 4 || y == 5 { return navigate(desk, KeyCode.Char('o'), true, ready); }
        if y == 7 { return navigate(desk, KeyCode.Char('s'), true, ready); }
        if y == 8 { return navigate(desk, KeyCode.Char('n'), true, ready); }
        if y == size.rows - 6 || y == size.rows - 5 { return navigate(desk, KeyCode.Char('p'), true, ready); }
        if y == size.rows - 3 { return navigate(desk, KeyCode.Tab, false, ready); }
        if y == size.rows - 2 { return navigate(desk, KeyCode.Char('l'), true, ready); }
        let count = size.rows - 17;
        let active = desk.sessions.iter().position(item => item.id == desk.session).unwrap_or(0);
        let first = if active >= count { active + 1 - count } else { 0 };
        if ready && y >= 10 && y < 10 + count {
            match desk.sessions.get(first + y - 10) {
                Some(item) => { return (desk { picker = Picker.Closed }, Action.Resume(item.id)); },
                None() => (),
            }
        }
    } else if x >= rail + 3 && desk.picker != Picker.Closed {
        if desk.picker == Picker.Folder || desk.picker == Picker.ModelName {
            if y == size.rows - 2 { return navigate(desk, KeyCode.Enter, false, ready); }
            return (desk, Action.Handled);
        }
        let inset: usize = if desk.picker == Picker.Models || desk.picker == Picker.Recovery { 6 } else { 2 };
        let count = size.rows - 6 - inset - 2;
        let first = if desk.cursor >= count { desk.cursor + 1 - count } else { 0 };
        if y >= 5 + inset && y < 5 + inset + count {
            let index = first + y - 5 - inset;
            if index < choices(desk).len() { return navigate(desk { cursor = index }, KeyCode.Enter, false, ready); }
        }
    } else if x >= rail + 3 && y == size.rows - 3 && !desk.unresolved.is_empty() {
        return navigate(desk, KeyCode.Char('r'), true, ready);
    }
    return (desk, Action.Pass);
}

public flow agent_at(scene: Scene, state: Dashboard, size: Size, x: usize, y: usize) -> Option<string> {
    if size.columns < 64 || size.rows < 18 { return None(); }
    if size.columns < 100 || size.rows < 44 {
        let capacity = (size.rows - 4) / 2;
        let focus = state.agents.iter().position(item => item.id == scene.selected).unwrap_or(0);
        let first = if focus >= capacity { focus + 1 - capacity } else { 0 };
        if x < 20 && y >= 4 {
            return state.agents.get(first + (y - 4) / 2).map(item => item.id);
        }
    } else {
        if x <= 26 && y >= 18 && y < 18 + ((size.rows - 26) / 3) * 3 {
            return state.agents.get((y - 18) / 3).map(item => item.id);
        }
        return scene.visible.iter().find(card => x >= card.at.x && x < card.at.x + card.width
            && y >= card.at.y && y < card.at.y + 6).map(card => card.value.id);
    }
    return None();
}

public flow progress(size: Size, status: string, tick: usize, palette: Palette) -> Frame {
    if size.columns < 64 || size.rows < 18 { return Frame.empty(); }
    var painter = Painter { palette, text = TextBuilder.new(), rows = Map.new() };
    let x: usize = if size.columns >= 100 { 31 } else { 22 };
    painter.put(x, size.rows - 3, pad_end(clipped(status, size.columns - x), size.columns - x, ' '), palette.copper);
    return painter.finish().over(live_tick(size, tick, palette));
}

flow composer(
    input: Painter, size: Size, left: string, right: string, status: string, demo: bool
) -> Painter {
    var painter = input;
    let palette = input.palette;
    let x: usize = if size.columns >= 100 { 31 } else { 22 };
    let width = size.columns - x;
    let text = replace(left, "\n", " ↵ ");
    let (before, caret) = match display_width(text) {
        Ok(width) => (text, width),
        Err(_) => {
            let clean = plain(text);
            (clean, display_width(clean).unwrap())
        },
    };
    let shown = if caret >= width {
        "…" + slice_columns(before, caret - width + 3, caret).unwrap()
    } else {
        before
    };
    let draft = if demo {
        "./gui/run PATH  ·  open a live workspace"
    } else if left == "" && right == "" && std.text.starts_with(status, "READY") {
        "▏ Message Nomo…"
    } else {
        shown + "▏" + replace(right, "\n", " ↵ ")
    };
    painter.put(x, size.rows - 2, pad_end(clipped(draft, width), width, ' '), palette.ink, palette.selected);
    return painter;
}

public flow editor(
    desk: Desk, size: Size, left: string, right: string, status: string, palette: Palette
) -> Frame {
    if size.columns < 64 || size.rows < 18 {
        return Frame.empty();
    }
    var painter = Painter { palette, text = TextBuilder.new(), rows = Map.new() };
    if desk.picker == Picker.Folder || desk.picker == Picker.ModelName {
        let x: usize = if size.columns >= 100 { 31 } else { 22 };
        painter = folder_editor(painter, desk.path, x, if desk.picker == Picker.ModelName { 12 } else { 8 }, size.columns - x);
    } else if desk.picker == Picker.Closed {
        painter = composer(painter, size, left, right, status, false);
    }
    return painter.finish();
}

flow folder_editor(input: Painter, path: string, x: usize, y: usize, width: usize) -> Painter {
    var painter = input;
    painter.put(x, y, pad_end(clipped(path + "▏", width), width, ' '),
        input.palette.ink, input.palette.selected);
    return painter;
}

public flow live_tick(size: Size, tick: usize, palette: Palette) -> Frame {
    if size.columns < 64 || size.rows < 18 {
        return Frame.empty();
    }
    var painter = Painter {
        palette,
        text = TextBuilder.new(), rows = Map.new()
    };
    let symbols = ["·", "•", "●", "•"];
    painter.put(size.columns, 1, symbols.get(tick / 3 % 4).unwrap(), palette.copper);
    return painter.finish();
}
