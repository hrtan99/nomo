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
public type Span = { x: usize, text: string, style: string, erased: usize };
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
            if key == id { return if pad_end("", row.indent, ' ') + row.text == text { Some(5 + mid - view.start) } else { None() }; }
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
            let style = escape() + (if row.speaker { "0;1;" } else { "0;" }) + color + ";" + row_surface(row, view.palette) + "m";
            spans = spans.retain(span => span.x < view.x).push(Span { x = view.x + row.indent, text = row.text, style, erased = 0 });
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
        let rail = rail_width(size);
        if at.x < rail { return (1, rail - 1); }
        match self.base.body {
            Some(view) => {
                if at.x >= view.x && at.y >= 5 && at.y - 5 < view.count { return (view.x, size.columns); }
            },
            None() => (),
        }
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
        Status.Working => palette.accent,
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

flow fitted(text: string, width: usize) -> string {
    let value = clipped(text, width);
    let cells = if std.text.is_ascii(value) { value.length } else { display_width(value).unwrap() };
    return value + pad_end("", width - cells, ' ');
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
        bold: bool = false,
        erased: usize = 0
    ) -> unit {
        let style = escape() + "0;" + color + ";" + surface + "m" + (if bold { escape() + "1m" } else { "" });
        let row = self.rows.get(y).unwrap_or([]);
        var output = self.text;
        output.append(escape() + from_usize(y) + ";" + from_usize(x) + "H" + style + text);
        if erased > 0 { output.append(escape() + from_usize(erased) + "X"); }
        self = self { rows = self.rows.insert(y, row.push(Span { x, text, style, erased })), text = output };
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
    let lane_width = (available - (shown - 1) * 8) / shown;
    let width = if lane_width > 34 { 34 } else { lane_width };
    let height = size.rows - 16;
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
                    x = 32 + (column - first_column) * (lane_width + 8) + (lane_width - width) / 2,
                    y = 6 + height * (
                        (ordinal - first_row) * 2
                            + 1
                    ) / (count * 2) - 3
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

// Both workspaces use the same navigation geometry for painting and pointer input.
flow rail_width(size: Size) -> usize {
    return if size.columns >= 100 { 28 } else { 19 };
}

flow reading_left(size: Size) -> usize {
    let edge = rail_width(size) + 3;
    let available = size.columns - edge;
    return edge + (if available > 100 { (available - 100) / 2 } else { 0 });
}

flow reading_width(size: Size) -> usize {
    let available = size.columns - reading_left(size);
    return if available > 100 { 100 } else { available };
}

flow rail_label(input: Painter, rail: usize, y: usize, label: string, key: string) -> Painter {
    var painter = input;
    let colors = painter.palette;
    painter.put(3, y, label, colors.secondary, colors.panel, true);
    painter.put(rail - key.length - 1, y, key, colors.quiet, colors.panel);
    return painter;
}

flow tab(input: Painter, x: usize, label: string, active: bool) -> Painter {
    var painter = input;
    let colors = painter.palette;
    painter.put(x, 1, label, if active { colors.accent } else { colors.secondary },
        if active { colors.selected } else { "49" }, active);
    if active { painter.put(x, 2, pad_end("", label.length, '━'), colors.accent); }
    return painter;
}

flow logo(input: Painter, x: usize, y: usize, surface: string) -> Painter {
    var painter = input;
    painter.put(x, y, "▛▀▜", painter.palette.brand, surface);
    painter.put(x, y + 1, "▙ ▟", painter.palette.brand, surface);
    return painter;
}

flow shell(state: Dashboard, desk: Desk, size: Size, palette: Palette) -> Painter {
    var painter = Painter { palette, text = TextBuilder.new(), rows = Map.new() };
    painter.append(escape() + "0;49m" + escape() + "2J");
    let rail = rail_width(size);
    let x = rail + 3;
    if palette.panel == "49" { painter.vertical(rail, 3, size.rows - 3, palette.rule); }
    else { painter.fill(1, 1, rail - 1, size.rows, palette.panel); }
    painter = logo(painter, 2, 1, palette.panel);
    painter.put(7, 1, "n o m o", palette.ink, palette.panel, true);
    painter.horizontal(rail, 2, size.columns - rail + 1, palette.rule);
    painter = tab(painter, x, " Conversation ", desk.pane == Pane.Chat);
    painter = tab(painter, x + 15, " Agents ", desk.pane == Pane.Graph);
    if size.columns >= 86 {
        painter = tab(painter, x + 24, " Activity ", desk.pane == Pane.Activity);
    }
    let mode = if state.demo { "Demo" } else { "Live" };
    painter.put(size.columns - 6, 1, mode, palette.quiet);
    painter = rail_label(painter, rail, 4, "Project", "Ctrl+O");
    let parts = std.text.split(state.project, "/");
    let folder = parts.iter().last().unwrap_or(state.project);
    painter.put(3, 5, clipped(if folder == "" { state.project } else { folder }, rail - 5), palette.ink, palette.panel, true);
    painter = rail_label(painter, rail, 7, "Sessions", "Ctrl+S");
    painter.put(3, 8, "+ New", palette.accent, palette.panel);
    painter.put(rail - 7, 8, "Ctrl+N", palette.quiet, palette.panel);
    let count = size.rows - 13;
    let active = desk.sessions.iter().position(item => item.id == desk.session).unwrap_or(0);
    let first = if active >= count { active + 1 - count } else { 0 };
    for (index, item) in desk.sessions.iter().enumerate().skip(first).take(count) {
        let chosen = item.id == desk.session;
        let surface = if chosen { palette.selected } else { palette.panel };
        let line = (if chosen { "▎ " } else { "  " }) + item.title;
        painter.put(2, 10 + index - first, fitted(line, rail - 3),
            if chosen { palette.accent } else { palette.secondary }, surface, chosen);
    }
    painter = rail_label(painter, rail, size.rows - 2, "Activity", "Ctrl+L");
    return painter;
}

flow footer(input: Painter, size: Size, hint: string, exit_key: string) -> Painter {
    var painter = input;
    let colors = painter.palette;
    let x = rail_width(size) + 3;
    let end = size.columns - exit_key.length - 2;
    var left = x;
    for action in std.text.split_iter(hint, "   ") {
        let width = display_width(action).unwrap();
        if left + width > end { break; }
        if action == "Drag to copy" {
            painter.put(left, size.rows, action, colors.quiet);
        } else {
            match std.text.split_once(action, " ") {
                Some((key, label)) => {
                    painter.put(left, size.rows, key, colors.accent, colors.panel);
                    painter.put(left + display_width(key).unwrap() + 1, size.rows, label, colors.secondary);
                },
                None() => { painter.put(left, size.rows, action, colors.secondary); },
            }
        }
        left = left + width + 3;
    }
    painter.put(size.columns - exit_key.length, size.rows, exit_key, colors.secondary, colors.panel);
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
        palette.accent
    } else {
        palette.rule
    };
    painter.fill(card.at.x, card.at.y, card.width, 6, surface);
    painter.put(card.at.x, card.at.y, "╭" + pad_end("", card.width - 2, '─') + "╮", accent, surface);
    painter.put(card.at.x, card.at.y + 5, "╰" + pad_end("", card.width - 2, '─') + "╯", accent, surface);
    for dy in [1, 2, 3, 4] {
        painter.put(card.at.x, card.at.y + dy, if chosen { "┃" } else { "│" }, accent, surface);
        painter.put(card.at.x + card.width - 1, card.at.y + dy, "│", accent, surface);
    }
    painter.put(
        card.at.x + 2,
        card.at.y + 1,
        clipped(card.value.label, card.width - 4),
        palette.ink,
        surface,
        chosen
    );
    painter.put(card.at.x + 2, card.at.y + 2, clipped(card.value.model, card.width - 4), palette.secondary, surface);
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
                    palette.accent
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
        None() => (),
    }
    return painter;
}

flow dossier(input: Painter, state: Dashboard, size: Size, selected: string) -> Painter {
    var painter = input;
    let palette = input.palette;
    let x = rail_width(size) + 3;
    let top = size.rows - 8;
    let split = x + (size.columns - x) / 2;
    let left_width = split - x - 2;
    painter.horizontal(x, top - 1, size.columns - x, palette.rule);
    painter.put(x, top, "Agent details", palette.quiet);
    painter.put(split + 2, top, "Latest output", palette.quiet);
    match state.agents.iter().find(item => item.id == selected) {
        Some(item) => {
            painter.put(x, top + 2, clipped(item.label, left_width), palette.ink, "49", true);
            painter.put(x, top + 3, clipped(item.task, left_width), palette.secondary);
            if item.branch != "" { painter.put(x, top + 5, clipped(item.branch, left_width), palette.accent); }
            let skip = if item.output.len() > 3 { item.output.len() - 3 } else { 0 };
            for (index, line) in item.output.iter().skip(skip).enumerate() {
                painter.put(split + 2, top + 2 + index, "│", palette.rule);
                painter.put(split + 4, top + 2 + index, clipped(line, size.columns - split - 4), palette.secondary);
            }
            if item.output.is_empty() { painter.put(split + 2, top + 2, "Awaiting output", palette.secondary); }
        },
        None() => (),
    }
    return painter;
}

public flow compose(state: Dashboard, desk: Desk, size: Size, selected: string, palette: Palette, interactive: bool = false) -> Scene {
    if size.columns < 100 || size.rows < 32 {
        return compact(state, desk, size, selected, palette);
    }
    var painter = shell(state, desk { pane = Pane.Graph }, size, palette);
    let x = rail_width(size) + 3;
    painter.put(x, 4, "Agent topology", palette.ink, "49", true);
    let active = state.agents.retain(item => item.status == Status.Working).len();
    let detail = from_usize(state.agents.len()) + (if state.agents.len() == 1 { " agent" } else { " agents" })
        + "  ·  " + from_usize(active) + " working";
    painter.put(size.columns - display_width(detail).unwrap(), 4, detail, palette.secondary);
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
    if visible.len() < state.agents.len() {
        painter.put(x, size.rows - 10, from_usize(state.agents.len() - visible.len()) + " more agents", palette.secondary);
    }
    painter = footer(painter, size,
        if interactive && state.demo { "Tab back   ↑↓ select   Drag to copy   space pause   ? keys" }
        else if interactive { "Tab conversation   Drag to copy" } else { "--agent ID   select" },
        if state.demo { "q quit" } else { "Ctrl+Q quit" });
    let canvas = painter.finish();
    let surface = Some(Surface { project = state.project, session = desk.session, pane = Pane.Graph, picker = Picker.Closed });
    return focus(
        Scene {
            palette,
            background = Frame.empty(),
            canvas = canvas { surface },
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
public flow select(scene: Scene, state: Dashboard, desk: Desk, size: Size, selected: string) -> Scene {
    if scene.selected == selected {
        return scene;
    }
    if !scene.visible.iter().any(card => card.value.id == selected) {
        return compose(state, desk, size, selected, scene.palette, true);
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

flow compact(state: Dashboard, desk: Desk, size: Size, selected: string, palette: Palette) -> Scene {
    var painter = Painter {
        palette,
        text = TextBuilder.new(), rows = Map.new()
    };
    painter.append(escape() + "0;49m" + escape() + "2J");
    var pulses: Array<Pulse> = [];
    if size.columns < 64 || size.rows < 18 {
        painter.put(1, 1, clipped("NOMO · enlarge terminal to 64 × 18", size.columns), palette.accent);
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
    painter = shell(state, desk { pane = Pane.Graph }, size, palette);
    let x = rail_width(size) + 3;
    let available = size.columns - x;
    let split = x + (if available > 65 { 23 } else { 16 });
    let detail = split + 2;
    let width = size.columns - detail;
    let capacity = (size.rows - 8) / 2;
    let focus = state.agents.iter().position(item => item.id == selected).unwrap_or(0);
    let first = if focus >= capacity { focus + 1 - capacity } else { 0 };
    painter.put(x, 4, "Agent topology", palette.ink, "49", true);
    painter.vertical(split, 6, size.rows - 8, palette.rule);
    for (index, item) in state.agents.iter().enumerate().skip(first).take(capacity) {
        let y = 6 + (index - first) * 2;
        let chosen = item.id == selected;
        let surface = if chosen { palette.selected } else { "49" };
        painter.put(x, y, status_glyph(item.status), status_color(palette, item.status), surface);
        painter.put(x + 2, y, fitted(item.label, split - x - 3),
            if chosen { palette.accent } else { palette.secondary }, surface, chosen);
    }
    match state.agents.iter().find(item => item.id == selected) {
        Some(item) => {
            painter.put(detail, 6, clipped(item.label, width), palette.ink, "49", true);
            painter.put(detail, 7, clipped(item.model, width), palette.quiet);
            painter.put(detail, 9, status_glyph(item.status), status_color(palette, item.status));
            painter.put(detail + 2, 9, status_text(item.status), status_color(palette, item.status));
            painter.put(detail, 10, clipped(item.task, width), palette.secondary);
            let parents: Array<string> = state.links.retain(link => link.target == selected).iter().map(link => link.source).collect();
            if !parents.is_empty() {
                painter.put(detail, 11, clipped("From " + std.text.join(parents, ", "), width), palette.quiet);
            }
            painter.put(detail, 13, "Latest output", palette.quiet);
            let shown = size.rows - 15;
            let skip = if item.output.len() > shown { item.output.len() - shown } else { 0 };
            for (index, line) in item.output.iter().skip(skip).enumerate() {
                painter.put(detail, 14 + index, clipped(line, width), palette.secondary);
            }
            if item.status == Status.Working {
                pulses = [Pulse { at = Point { x = detail, y = 9 }, surface = "49", phase = 0 }];
            }
        },
        None() => (),
    }
    painter = footer(painter, size,
        if state.demo { "Tab back   ↑↓ select   Drag to copy   space pause" } else { "Tab conversation   Drag to copy" },
        if state.demo { "q quit" } else { "Ctrl+Q quit" });
    let canvas = painter.finish();
    let surface = Some(Surface { project = state.project, session = desk.session, pane = Pane.Graph, picker = Picker.Closed });
    return Scene {
        palette,
        background = canvas { surface },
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
        "Agent controls",
        "",
        "↑ ↓ / j k           Select an agent",
        "1–9 / home / end    Jump to an agent",
        "space              Pause / resume motion",
        "?                  Close this help",
        "q / esc / Ctrl+C    Exit demo",
        "",
        "Tab                Return to conversation"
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

// The prompt has a compact, right-aligned surface; the response owns the reading column.
flow prompt_width(turn: Turn, width: usize) -> usize {
    let maximum = width * 3 / 4 - 2;
    if turn.text.length <= maximum && !std.text.contains(turn.text, "\n") {
        match display_width(turn.text) {
            Ok(cells) => { return if cells < 5 { 5 } else { cells }; },
            Err(_) => (),
        }
    }
    return maximum;
}

flow body_rows(turn: Turn, paragraph: usize, text: string, width: usize) -> Array<ChatRow> {
    let user = turn.role == "user";
    let measure = if user { prompt_width(turn, width) } else { width };
    return wrap_line(text, measure, true).iter().enumerate().map(pair => {
        let (line, body) = pair;
        let indent = if user { width - measure - 2 } else { 0 };
        let text = if user { " " + body + pad_end("", measure - display_width(body).unwrap() + 1, ' ') } else { body };
        return ChatRow { id = RowId { turn = turn.id, paragraph, line }, text, indent, speaker = false, role = turn.role };
    }).collect();
}

flow wrapped(lines: Array<string>, columns: usize) -> Array<string> {
    var result: Array<string> = [];
    for raw in lines.iter().flat_map(raw => std.text.split_iter(raw, "\n")) {
        result = result.extend(wrap_line(raw, columns, false));
    }
    return result;
}

// Reserve a line for the official Host prompt and its line editor in the current conversation.
public flow approval_rows(lines: Array<string>, size: Size) -> Array<string> {
    return wrapped(lines, if size.columns >= 64 { reading_width(size) } else { size.columns });
}

public flow approval_panel(rows: Array<string>, first: usize, capacity: usize, size: Size, colors: Palette) -> string {
    let wide = size.columns >= 64;
    let x = if wide { reading_left(size) } else { 1 };
    let width = if wide { reading_width(size) } else { size.columns };
    let visible = rows.iter().skip(first).take(capacity).collect();
    // The saved cursor belongs to the answer field. The Host relay writes its
    // reason and instructions on the two rows above that field.
    let answer = if size.rows > 3 { size.rows - 2 } else { size.rows };
    let top = if answer > visible.len() + 3 { answer - visible.len() - 3 } else { 1 };
    var painter = Painter { palette = colors, text = TextBuilder.new(), rows = Map.new() };
    painter.fill(x, top, width, answer - top + 1, "49");
    painter.put(x, top, clipped("Approval requested", width), colors.accent, "49", true);
    for (index, line) in visible.iter().enumerate() {
        painter.put(x, top + 1 + index, line, colors.ink);
    }
    if first + visible.len() < rows.len() {
        painter.put(x, answer, clipped("Enter for more   Esc to answer", width), colors.accent);
    } else {
        painter.put(x, answer, fitted(" › ", width), colors.ink, colors.panel);
    }
    return painter.finish().ansi + escape() + from_usize(answer) + ";" + from_usize(x + 3)
        + "H\u{1b}[0m\u{1b}7";
}

type ChatRow = { id: RowId, text: string, indent: usize, speaker: bool, role: string };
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
        partial: string, colors: Palette, height: usize = 1) -> TranscriptCache {
        if size.columns < 64 || size.rows < 18 || desk.pane == Pane.Graph || desk.picker != Picker.Closed {
            return self;
        }
        let activity = desk.pane == Pane.Activity;
        let compatible = self.columns == size.columns && self.activity == activity && self.ink == colors.ink;
        let same_turns = compatible && !activity && self.turns == desk.turns;
        let same = if activity { compatible && self.lines == lines && self.partial == partial }
            else { same_turns && self.pending == desk.pending };
        let needed = size.rows - 8 - height + scroll;
        if same && ((self.layout.remaining_turns == 0 && self.layout.remaining_lines == 0) || self.layout.rows.len() >= needed) {
            return self;
        }
        let x = reading_left(size);
        let width = reading_width(size);
        let prose_width = if width > 94 { 94 } else { width };
        let append_prompt = same_turns && self.pending == "" && desk.pending != "" && desk.pending.length <= needed * width
            && ((self.layout.remaining_turns == 0 && self.layout.remaining_lines == 0) || self.layout.rows.len() >= needed);
        let added = if append_prompt { turn_rows(pending_turn(desk), prose_width, desk.utc_offset) } else { [] };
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
        let next_line = escape() + "0;49m" + escape() + "K" + escape() + "1E" + escape() + from_usize(x) + "G";
        var paint = TextBuilder.new();
        let base = if append_prompt { self.painted } else { "".utf8 };
        var offsets: Array<usize> = if append_prompt { self.offsets } else { [0] };
        for row in (if append_prompt { added } else { layout.rows }) {
            let color = row_color(row, activity, colors);
            if row.indent > 0 {
                paint.append(escape() + "0;49m" + pad_end("", row.indent, ' '));
            }
            paint.append(escape() + (if row.speaker { "0;1;" } else { "0;" }) + color + ";" + row_surface(row, colors) + "m" + row.text + next_line);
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

    public flow needs_earlier(self, size: Size, scroll: usize, height: usize) -> bool {
        return size.columns >= 64 && size.rows >= 18 && (self.layout.remaining_turns == 0 && self.layout.remaining_lines == 0)
            && self.layout.rows.len() < size.rows - 8 - height + scroll;
    }

    public flow limit(self, size: Size, requested: usize, height: usize) -> usize {
        if size.rows < 18 || size.columns < 64 { return 0; }
        let capacity = size.rows - 8 - height;
        let max_scroll = if self.layout.rows.len() > capacity { self.layout.rows.len() - capacity } else { 0 };
        return if requested > max_scroll { max_scroll } else { requested };
    }

    flow window(self, size: Size, scroll: usize, height: usize) -> (usize, usize) {
        let end = self.layout.rows.len() - self.limit(size, scroll, height);
        let start = if end > size.rows - 8 - height { end - (size.rows - 8 - height) } else { 0 };
        return (start, end);
    }

    public flow viewport(self, size: Size, scroll: usize, palette: Palette, base: Frame, height: usize) -> (bytes, Frame) {
        let (start, end) = self.window(size, scroll, height);
        let x = reading_left(size);
        let view = Viewport { rows = self.layout.rows, start, count = end - start, x, activity = self.activity, palette };
        let from = self.offsets.get(start).unwrap();
        let until = self.offsets.get(end).unwrap();
        let home = escape() + "5;" + from_usize(x) + "H";
        return (home.utf8 + self.painted[from, until)?.unwrap(), base { body = Some(view) });
    }
}

flow activity_rows(lines: Array<string>, partial: string, width: usize) -> Array<ChatRow> {
    return wrapped(lines.push(partial), width).iter().enumerate().map(pair => {
        let (line, text) = pair;
        return ChatRow { id = RowId { turn = 0, paragraph = 0, line }, text, indent = 0, speaker = false, role = "" };
    }).collect();
}

flow row_surface(row: ChatRow, palette: Palette) -> string {
    return if row.role == "user" && !row.speaker && row.text != "" { palette.selected } else { "49" };
}

flow row_color(row: ChatRow, activity: bool, palette: Palette) -> string {
    return if row.role == "error" || row.role == "operation_error" || row.role == "tool_error" { palette.failed }
        else if row.speaker { if row.role == "assistant" { palette.accent } else { palette.secondary } }
        else if activity && std.text.starts_with(row.text, "[ERROR") { palette.failed }
        else { palette.ink };
}

flow pending_turn(desk: Desk) -> Turn {
    return Turn { id = desk.turns.iter().last().map(item => item.id + 1).unwrap_or(0),
        role = "user", text = desk.pending, sent_at = desk.pending_at, elapsed = None() };
}

flow heading(turn: Turn, width: usize, offset: i128) -> ChatRow {
    let speaker = match turn.role {
        "observation_call" => "↳  Tool requested",
        "tool_call" => "↳  Tool requested",
        "tool" => "↳  Tool returned",
        "tool_error" => "×  Tool error",
        "error" => "×  Model error",
        "operation_error" => "×  Request stopped",
        "assistant" => "◆  Nomo",
        _ => "›  You",
    };
    let label = speaker + "  ·  " + match turn.sent_at {
            Some(time) => nomo.adapters.tui.workspace.timestamp(time, offset),
            None() => "Time unavailable",
        } + match turn.elapsed {
            Some(value) => "  ·  " + duration_text(value),
            None() => "",
        };
    let text = clipped(label, width);
    let latest = width - display_width(text).unwrap();
    let bubble = if turn.role == "user" { width - prompt_width(turn, width) - 2 } else { 0 };
    return ChatRow {
        text, indent = if bubble < latest { bubble } else { latest },
        id = RowId { turn = turn.id, paragraph = 0, line = 0 }, speaker = true, role = turn.role,
    };
}

flow separator(turn: Turn, count: usize) -> ChatRow {
    return ChatRow { id = RowId { turn = turn.id, paragraph = count + 1, line = 0 }, text = "", indent = 0, speaker = false, role = turn.role };
}

flow turn_rows(turn: Turn, width: usize, offset: i128) -> Array<ChatRow> {
    var rows = [heading(turn, width, offset)];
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
        if line == 0 { layout = layout { paragraphs = [], rows = [heading(turn, width, desk.utc_offset)].extend(layout.rows) }; }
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
    let title = if desk.picker == Picker.Files { "Mention a project file" } else if model { "Choose model" } else if recovery { "Recover previous turn" } else if folder { "Open folder" }
        else if desk.picker == Picker.Projects { "Choose project" } else { "Choose session" };
    painter.put(x, top, title, colors.ink, "49", true);
    let inset: usize = if recovery || model || desk.picker == Picker.Files { 6 } else { 2 };
    if model {
        painter.put(x, top + 1, clipped(desk.service, width), colors.secondary);
        painter.put(x, top + 2, clipped("Current: " + desk.model, width), colors.jade);
        painter.put(x, top + 3, clipped("Changes this conversation. Finish live jobs before switching.", width), colors.secondary);
        if !custom {
            painter = folder_editor(painter, "Filter: " + desk.path, x, top + 4, width);
        }
    }
    if desk.picker == Picker.Files {
        painter.put(x, top + 1, clipped(desk.directory, width), colors.secondary);
        painter = folder_editor(painter, "Filter: " + desk.path, x, top + 3, width);
        if desk.file_error != "" { painter.put(x, top + 2, clipped(desk.file_error, width), colors.failed); }
        else if choices(desk).is_empty() { painter.put(x, top + inset, "No matching files", colors.quiet); }
    }
    if recovery {
        painter.put(x, top + 1, clipped("The previous model turn has no saved completion.", width), colors.secondary);
        painter.put(x, top + 2, clipped("Inspect Activity /runs for unfinished tool work.", width), colors.secondary);
        painter.put(x, top + 3, clipped("Enter closes this record. The outcome stays unknown.", width), colors.accent);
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
            painter.put(x, top + inset + index - first, fitted(line, width), colors.ink, surface, selected);
        }
    }
    painter.put(x, top + height - 1, clipped(if recovery { "Enter close record   Esc cancel" }
        else if custom { "Enter use ID   Esc cancel" }
        else if model { "↑↓ select   Enter switch   Esc cancel" }
        else if folder { "Enter open   Esc cancel" } else { "↑↓ select   Enter open   Esc cancel" }, width), colors.accent);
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
    palette: Palette,
    transcript_cache: Option<TranscriptCache> = None(), completion: usize = 0, layout: ComposerLayout = ComposerLayout.empty()
) -> Frame {
    if size.columns < 64 || size.rows < 18 {
        return compact(state, desk, size, "nomo", palette).background;
    }
    var painter = shell(state, desk, size, palette);
    let x = reading_left(size);
    let width = reading_width(size);
    let activity = desk.pane == Pane.Activity;
    let surface = Some(Surface { project = state.project, session = desk.session, pane = desk.pane, picker = desk.picker });
    let title = if activity { "Run activity" } else { desk.title };
    if desk.picker != Picker.Closed {
        painter = picker_view(painter, desk, x, 5, width, size.rows - 6);
        let frame = painter.finish();
        return frame { surface };
    }
    let meta = clipped(desk.session, width / 3);
    let meta_width = display_width(meta).unwrap();
    painter.put(x, 3, clipped(title, width - meta_width - 2), palette.ink, "49", true);
    painter.put(x + width - meta_width, 3, meta, palette.quiet);
    let top: usize = 5;
    let capacity = size.rows - top - 3 - layout.height;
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
        let intro = top + capacity / 3;
        painter = logo(painter, x + 2, intro - 2, "49");
        painter.put(x + 2, intro + 1, clipped(if status == "Opening conversation…" { status }
            else { "What would you like to work on?" }, width - 2), palette.ink, "49", true);
    }
    for (index, row) in rows.iter().skip(start).take(end - start).enumerate() {
        let color = row_color(row, activity, palette);
        painter.put(x + row.indent, top + index, row.text, color, row_surface(row, palette), row.speaker);
    }
    painter = composer_guide(painter, desk, size, left, right, status, completion, layout.height, !state.demo);
    let label = if std.text.starts_with(status, "READY") && !desk.unresolved.is_empty() {
        "RECOVERY REQUIRED  ·  Ctrl+R"
    } else { status };
    painter = input_status(painter, desk, size, label, layout.height);
    painter = composer(painter, size, layout, placeholder(state.demo, left, right, status));
    painter = footer(painter, size, if state.demo { "Tab switch view   Drag to copy" }
        else if std.text.starts_with(status, "INPUT REQUESTED") { "Enter answer   Drag to copy" }
        else if std.text.contains(status, "Thinking") { "Enter queue   ↑ edit queued   Esc stop   Drag to copy" }
        else { "Enter send   / commands   @ files   Drag to copy" }, if state.demo { "q quit" } else { "Ctrl+Q quit" });
    let view = Viewport { rows, start, count = end - start, x, activity, palette };
    let frame = painter.finish();
    return frame { surface, body = Some(view) };
}

// Coordinates here are painter cells (one based), shared by live and demo input.
public flow point(desk: Desk, size: Size, x: usize, y: usize, ready: bool, height: usize = 1) -> (Desk, Action) {
    if size.columns < 64 || size.rows < 18 { return (desk, Action.Handled); }
    let rail = rail_width(size);
    let tabs = rail + 3;
    if y == 1 || y == 2 {
        if x >= tabs && x < tabs + 14 { return (desk { pane = Pane.Chat, picker = Picker.Closed }, Action.Handled); }
        if x >= tabs + 15 && x < tabs + 23 { return (desk { pane = Pane.Graph, picker = Picker.Closed }, Action.Handled); }
        if size.columns >= 86 && x >= tabs + 24 && x < tabs + 34 {
            return (desk { pane = Pane.Activity, picker = Picker.Closed }, Action.Handled);
        }
    }
    if desk.pane == Pane.Graph && desk.picker == Picker.Closed && y == size.rows && x >= tabs && x < tabs + 8 {
        return (desk { pane = Pane.Chat }, Action.Handled);
    }
    if x < rail {
        if y == 4 || y == 5 { return navigate(desk, KeyCode.Char('o'), true, ready); }
        if y == 7 { return navigate(desk, KeyCode.Char('s'), true, ready); }
        if y == 8 { return navigate(desk, KeyCode.Char('n'), true, ready); }
        if y == size.rows - 2 { return navigate(desk, KeyCode.Char('l'), true, ready); }
        let count = size.rows - 13;
        let active = desk.sessions.iter().position(item => item.id == desk.session).unwrap_or(0);
        let first = if active >= count { active + 1 - count } else { 0 };
        if ready && y >= 10 && y < 10 + count {
            match desk.sessions.get(first + y - 10) {
                Some(item) => { return (desk { picker = Picker.Closed, pane = Pane.Chat }, Action.Resume(item.id)); },
                None() => (),
            }
        }
    } else if x >= reading_left(size) && x < reading_left(size) + reading_width(size) && desk.picker != Picker.Closed {
        if desk.picker == Picker.Folder || desk.picker == Picker.ModelName {
            if y == size.rows - 2 { return navigate(desk, KeyCode.Enter, false, ready); }
            return (desk, Action.Handled);
        }
        let inset: usize = if desk.picker == Picker.Models || desk.picker == Picker.Recovery || desk.picker == Picker.Files { 6 } else { 2 };
        let count = size.rows - 6 - inset - 2;
        let first = if desk.cursor >= count { desk.cursor + 1 - count } else { 0 };
        if y >= 5 + inset && y < 5 + inset + count {
            let index = first + y - 5 - inset;
            if index < choices(desk).len() { return navigate(desk { cursor = index }, KeyCode.Enter, false, ready); }
        }
    } else if desk.pane == Pane.Chat && desk.picker == Picker.Closed && y == size.rows - 2 - height
        && x >= reading_left(size) + reading_width(size) - model_width(size) && x < reading_left(size) + reading_width(size) {
        return navigate(desk, KeyCode.Char('p'), true, ready);
    } else if x >= rail + 3 && y == size.rows - 2 - height && !desk.unresolved.is_empty() {
        return navigate(desk, KeyCode.Char('r'), true, ready);
    }
    return (desk, Action.Pass);
}

public flow agent_at(scene: Scene, state: Dashboard, size: Size, x: usize, y: usize) -> Option<string> {
    if size.columns < 64 || size.rows < 18 { return None(); }
    if size.columns < 100 || size.rows < 32 {
        let left = rail_width(size) + 3;
        let split = left + (if size.columns - left > 65 { 23 } else { 16 });
        let capacity = (size.rows - 8) / 2;
        let focus = state.agents.iter().position(item => item.id == scene.selected).unwrap_or(0);
        let first = if focus >= capacity { focus + 1 - capacity } else { 0 };
        if x >= left && x < split && y >= 6 && y < 6 + capacity * 2 {
            return state.agents.get(first + (y - 6) / 2).map(item => item.id);
        }
    } else {
        return scene.visible.iter().find(card => x >= card.at.x && x < card.at.x + card.width
            && y >= card.at.y && y < card.at.y + 6).map(card => card.value.id);
    }
    return None();
}

flow model_width(size: Size) -> usize {
    let half = reading_width(size) / 2;
    return if half > 42 { 42 } else { half };
}

flow input_status(input: Painter, desk: Desk, size: Size, status: string, height: usize) -> Painter {
    var painter = input;
    let palette = painter.palette;
    let width = reading_width(size);
    let answering = std.text.starts_with(status, "INPUT REQUESTED");
    let color = if std.text.starts_with(status, "READY") { palette.jade }
        else if std.text.starts_with(status, "RECOVERY") || answering { palette.blocked }
        else { palette.accent };
    let control = if desk.pane == Pane.Chat { model_width(size) } else { 0 };
    let x = reading_left(size);
    let caption = if answering { "? " + std.text.strip_prefix(status, "INPUT REQUESTED  ·  ").unwrap_or("Your answer is needed") }
        else { "  " + status };
    painter.put(x, size.rows - 2 - height, fitted(caption, width - control), color, if answering { "49" } else { palette.panel });
    if control > 0 {
        let hint = if control >= 29 { " ▾ Ctrl+P" } else { " ▾" };
        painter.put(x + width - control, size.rows - 2 - height,
            " Model " + fitted(desk.model, control - 7 - display_width(hint).unwrap()) + hint, palette.accent, palette.selected);
    }
    return painter;
}

public flow progress(desk: Desk, size: Size, status: string, palette: Palette, height: usize = 1) -> Frame {
    if size.columns < 64 || size.rows < 18 { return Frame.empty(); }
    let painter = Painter { palette, text = TextBuilder.new(), rows = Map.new() };
    return input_status(painter, desk, size, status, height).finish();
}

flow draft_buttons() -> Array<(string, char)> {
    return [("Copy text", 'g'), ("Cut", 'x'), ("Paste cut", 'v'), ("Undo", 'z')];
}

public flow draft_button_at(size: Size, height: usize, column: usize, row: usize) -> Option<char> {
    if size.columns < 64 || size.rows < 18 || row != size.rows - 3 - height { return None(); }
    var x = reading_left(size);
    for (label, key) in draft_buttons() {
        if column >= x && column < x + label.length + 2 { return Some(key); }
        x = x + label.length + 3;
    }
    return None();
}

flow composer_guide(input: Painter, desk: Desk, size: Size, left: string, right: string, status: string, selection: usize, height: usize, editable: bool = true) -> Painter {
    var painter = input;
    let x = reading_left(size);
    let width = reading_width(size);
    let matches = if std.text.starts_with(status, "READY") { nomo.adapters.tui.workspace.completions(left, right) } else { [] };
    if matches.is_empty() && !desk.queued.is_empty() {
        let verb = if desk.queue_paused { "Held" } else { "Queued" };
        let first = plain(replace(desk.queued.get(0).unwrap(), "\n", " "));
        painter.put(x, size.rows - 3 - height, fitted(verb + " " + from_usize(desk.queued.len()) + "   ↑ edit   " + first, width),
            painter.palette.accent, painter.palette.panel);
    } else if matches.is_empty() {
        painter.horizontal(x, size.rows - 3 - height, width, painter.palette.rule);
        if editable {
            var button_x = x;
            for (label, _) in draft_buttons() {
                painter.put(button_x, size.rows - 3 - height, " " + label + " ", painter.palette.secondary, painter.palette.panel);
                button_x = button_x + label.length + 3;
            }
        }
    } else {
        let index = selection % matches.len();
        let name = matches.get(index).unwrap();
        let count = from_usize(index + 1) + "/" + from_usize(matches.len());
        painter.put(x, size.rows - 3 - height, fitted("› " + name + "   " + count + "   ↑↓ choose   Tab complete", width),
            painter.palette.accent, painter.palette.panel);
    }
    return painter;
}

// Split only on grapheme boundaries. Most pasted code fits in a single row;
// a long printable ASCII line can use direct byte slices.
flow draft_rows(raw: string, width: usize) -> Array<string> {
    // The transcript wrapper also handles tabs and wide graphemes.
    if !std.text.is_ascii(raw) || display_width(raw).is_err() { return wrap_line(raw, width, false); }
    if raw.length <= width { return [raw]; }
    var rows: Array<string> = [];
    var offset: usize = 0;
    while offset < raw.length {
        let end = std.math.min(offset + width, raw.length);
        rows = rows.push(std.text.get_byte_slice(raw, [offset, end)).unwrap());
        offset = end;
    }
    return rows;
}

// Visual rows are derived from the draft. Its original tabs, indentation and line
// endings never pass through the display wrapper on their way to the model.
public type ComposerLayout = { rows: Array<string>, height: usize, first: usize, selected: bool };

impl ComposerLayout {
    public flow empty() -> ComposerLayout {
        return ComposerLayout { rows = ["▏"], height = 1, first = 0, selected = false };
    }

    public flow measure(left: string, right: string, size: Size) -> ComposerLayout {
        if size.columns < 64 || size.rows < 18 || (left == "" && right == "") { return ComposerLayout.empty(); }
        let width = reading_width(size) - 3;
        let (before, line) = std.text.rsplit_once(left, "\n").unwrap_or(("", left));
        var rows: Array<string> = [];
        if before != "" || line != left {
            for part in std.text.split_iter(before, "\n") { rows = rows.extend(draft_rows(part, width)); }
        }
        let (tail, after) = std.text.split_once(right, "\n").unwrap_or((right, ""));
        var prefix = draft_rows(line, width);
        let last = prefix.len() - 1;
        let last_line = prefix.get(last).unwrap();
        if display_width(last_line).unwrap() == width { prefix = prefix.push("▏"); }
        else { prefix = prefix.set(last, last_line + "▏"); }
        let caret = rows.len() + prefix.len() - 1;
        rows = rows.extend(if tail == "" { prefix } else { draft_rows(line + "▏" + tail, width) });
        if after != "" || tail != right {
            for part in std.text.split_iter(after, "\n") { rows = rows.extend(draft_rows(part, width)); }
        }
        let height = std.math.min(rows.len(), std.math.min(8, size.rows / 3));
        return ComposerLayout { rows, height, selected = false, first = if caret >= height { caret + 1 - height } else { 0 } };
    }

    public flow scroll(self, up: bool, count: usize = 3) -> ComposerLayout {
        let first = if up { if self.first > count { self.first - count } else { 0 } }
            else { std.math.min(self.first + count, self.rows.len() - self.height) };
        return self { first };
    }

    public flow contains(self, size: Size, x: usize, y: usize) -> bool {
        return size.columns >= 64 && size.rows >= 18 && x >= reading_left(size) && x < reading_left(size) + reading_width(size)
            && y >= size.rows - 1 - self.height && y <= size.rows - 2;
    }
}

public type DraftSlice = { prefix: string, text: string, suffix: string };

public type DraftSurface = { left: string, right: string, layout: ComposerLayout };

impl DraftSurface {
    // Convert a displayed cell to an original UTF-8 boundary, skipping the
    // synthetic caret and keeping every tab and wide glyph indivisible.
    flow byte_at(self, size: Size, point: Point, end_edge: bool, printable_ascii: bool) -> usize {
        let width = reading_width(size) - 3;
        let first_column = reading_left(size) + 3;
        let wanted_row = self.layout.first + point.y - (size.rows - 1 - self.layout.height);
        let wanted_column = if point.x < first_column { 0 } else { point.x - first_column };
        if printable_ascii {
            let position = wanted_row * width + std.math.min(wanted_column, width);
            let offset = if position > self.left.length { position - 1 } else { position };
            return std.math.min(offset, self.left.length + self.right.length);
        }
        var byte: usize = 0;
        var row: usize = 0;
        var column: usize = 0;
        var logical_column: usize = 0;
        for (part, text) in [self.left, "▏", self.right].iter().enumerate() {
            for glyph in std.text.unicode.graphemes(text) {
                let next = if part == 1 { byte } else { byte + glyph.length };
                if glyph == "\n" {
                    if row == wanted_row { return byte; }
                    row = row + 1;
                    column = 0;
                    logical_column = 0;
                } else {
                    let tab = glyph == "\t";
                    let cells = if tab { 4 - logical_column % 4 } else { display_width(glyph).unwrap_or(0) };
                    var count = if tab { cells } else { 1 };
                    let step = if tab { 1 } else { cells };
                    while count > 0 {
                        if column + step > width {
                            if row == wanted_row { return byte; }
                            row = row + 1;
                            column = 0;
                        }
                        if row == wanted_row && wanted_column < column + step {
                            let inside = wanted_column > column || (tab && count < cells);
                            return if end_edge && inside { next } else { byte };
                        }
                        column = column + step;
                        count = count - 1;
                    }
                    logical_column = logical_column + cells;
                }
                byte = next;
            }
        }
        return byte;
    }

    public flow selection(self, size: Size, first: Point, last: Point) -> Option<DraftSlice> {
        if !self.layout.contains(size, first.x, first.y) || !self.layout.contains(size, last.x, last.y) { return None(); }
        let raw = self.left + self.right;
        let printable_ascii = std.text.is_ascii(raw) && display_width(raw).is_ok();
        let start = self.byte_at(size, first, false, printable_ascii);
        let end = self.byte_at(size, last, true, printable_ascii);
        let prefix = std.text.get_byte_slice(raw, [0, start)).unwrap();
        let text = std.text.get_byte_slice(raw, [start, end)).unwrap();
        let suffix = std.text.get_byte_slice(raw, [end, raw.length)).unwrap();
        return Some(DraftSlice { prefix, text, suffix });
    }
}

flow composer(input: Painter, size: Size, layout: ComposerLayout, placeholder: string) -> Painter {
    var painter = input;
    let x = reading_left(size);
    let width = reading_width(size) - 3;
    let top = size.rows - 1 - layout.height;
    for (i, row) in layout.rows.iter().skip(layout.first).take(layout.height).enumerate() {
        let prefix = if i == 0 && layout.first > 0 { " ↑ " }
            else if i + 1 == layout.height && layout.first + layout.height < layout.rows.len() { " ↓ " }
            else if i == 0 { " ▸ " } else { "   " };
        painter.put(x, top + i, prefix, painter.palette.accent, painter.palette.panel);
        let value = clipped(if placeholder == "" { row } else { placeholder }, width);
        painter.put(x + 3, top + i, value, painter.palette.ink, if layout.selected { painter.palette.selected } else { painter.palette.panel },
            false, width - display_width(value).unwrap());
    }
    return painter;
}

flow placeholder(demo: bool, left: string, right: string, status: string) -> string {
    if demo { return "./gui/run PATH  ·  open a live workspace"; }
    if left != "" || right != "" { return ""; }
    if std.text.starts_with(status, "INPUT REQUESTED") { return "▏ Your answer…"; }
    if std.text.starts_with(status, "READY") { return "▏ Message Nomo…"; }
    return "";
}

public flow editor(
    desk: Desk, size: Size, left: string, right: string, status: string, palette: Palette, completion: usize = 0, clear_guide: bool = false, layout: ComposerLayout = ComposerLayout.empty()
) -> Frame {
    if size.columns < 64 || size.rows < 18 {
        return Frame.empty();
    }
    var painter = Painter { palette, text = TextBuilder.new(), rows = Map.new() };
    if desk.picker == Picker.Folder || desk.picker == Picker.ModelName {
        let x = reading_left(size);
        painter = folder_editor(painter, desk.path, x, if desk.picker == Picker.ModelName { 12 } else { 8 }, reading_width(size));
    } else if desk.picker == Picker.Closed {
        if clear_guide || std.text.starts_with(left, "/") {
            painter = composer_guide(painter, desk, size, left, right, status, completion, layout.height);
        }
        painter = composer(painter, size, layout, placeholder(false, left, right, status));
    }
    return painter.finish();
}

flow folder_editor(input: Painter, path: string, x: usize, y: usize, width: usize) -> Painter {
    var painter = input;
    painter.put(x, y, fitted(path + "▏", width),
        input.palette.ink, input.palette.selected);
    return painter;
}
