module nomo.adapters.tui.view;

import nomo.adapters.tui.state.{NodeKind, Node, Dashboard, Status, is_working, status_text};
import nomo.adapters.tui.theme.Palette;
import nomo.adapters.tui.markdown as md;
import nomo.adapters.tui.markdown_table as table;
import nomo.adapters.tui.text_layout.{SoftRow, bulk_wrap};
import nomo.adapters.tui.workspace.{Action, Desk, Pane, Picker, Turn, choices, navigate, duration_text};
import std.terminal.KeyCode;
import std.collections.Map;
import std.text.{
    TextBuilder,
    chars,
    display_width,
    expand_tabs,
    from_usize,
    replace,
    slice_columns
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
    value: Node,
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
alias ScreenRows = Array<Array<Span>>;
// The byte offsets run backwards from the end of the painted transcript.
type PaintedRows = { data: bytes, offsets: Array<usize> };
impl PaintedRows {
    flow slice(self, from: usize, until: usize) -> bytes {
        let count = self.offsets.length - 1;
        let start = self.data.length - self.offsets[count - from]?.unwrap();
        let end = self.data.length - self.offsets[count - until]?.unwrap();
        return self.data[start, end)?.unwrap();
    }

    flow matching_rows(self, start: usize, previous: PaintedRows, other: usize, count: usize, backwards: bool = false) -> usize {
        var low: usize = 0;
        var high = count;
        while low < high {
            let mid = low + (high - low + 1) / 2;
            let from = if backwards { count - mid } else { low };
            let until = if backwards { count - low } else { mid };
            if self.slice(start + from, start + until) == previous.slice(other + from, other + until) { low = mid; }
            else { high = mid - 1; }
        }
        return low;
    }
}
type Viewport = { turns: Array<Turn>, paint: Option<PaintedRows>, rows: Array<ChatRow>, start: usize, count: usize, capacity: usize, x: usize, activity: bool, palette: Palette };
impl Viewport {
    flow top(self) -> usize {
        return if self.activity { 5 } else { 5 + self.capacity - self.count };
    }
}

public type RowId = { turn: usize, paragraph: usize, line: usize };
public type Surface = { project: string, session: string, pane: Pane, picker: Picker };
public type Frame = { surface: Option<Surface>, ansi: bytes, private layers: Array<ScreenRows>, private body: Option<Viewport> };

impl Frame {
    public flow empty() -> Frame { return Frame { surface = None(), ansi = "".utf8, layers = [], body = None() }; }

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
        let top = view.top();
        if x < view.x || y < top || y - top >= view.count { return None(); }
        return Some(view.rows[view.start + y - top]?.unwrap().id);
    }

    // Terminal columns of the source text, excluding alignment and bubble padding.
    public flow text_columns(self, right: usize, y: usize) -> Option<(usize, usize)> {
        let view = match self.body { Some(value) => value, None() => { return None(); } };
        if view.activity || right < view.x || view.count == 0 || y < 5 || y - 5 >= view.capacity { return None(); }
        let top = view.top();
        if y < top || y - top >= view.count { return Some((view.x, view.x)); }
        let row = view.rows[view.start + y - top]?.unwrap();
        let x = view.x + row.indent;
        let columns = cell_width(row.text);
        let start = if row.end_padding > 0 { x + 1 } else { x };
        return Some((start, x + columns - row.end_padding));
    }

    // Markdown fragments only style this row. Hit testing can read its already
    // projected text directly until a shrinking selection needs the styles back.
    public flow markdown_text(self, left: usize, y: usize) -> Option<string> {
        let view = match self.body { Some(value) => value, None() => { return None(); } };
        let top = view.top();
        if left != view.x || y < top || y - top >= view.count { return None(); }
        let row = view.rows[view.start + y - top]?.unwrap();
        return if row.source != None() { Some(row.text) } else { None() };
    }

    public flow source_slice(self, left: usize, y: usize, a: usize, b: usize) -> Option<md.SelectionSlice> {
        let view = match self.body { Some(value) => value, None() => { return None(); } };
        let top = view.top();
        if left != view.x || y < top || y - top >= view.count { return None(); }
        let row = view.rows[view.start + y - top]?.unwrap();
        return row.source.and_then(source => view.turns.iter().find(turn => turn.id == row.id.turn).map(turn =>
            md.SelectionSlice { turn = turn.id, raw = turn.text, first = source.edge(a, false), last = source.edge(b, true) }));
    }

    public flow visible_y(self, id: RowId, text: string) -> Option<usize> {
        let view = match self.body { Some(value) => value, None() => { return None(); } };
        var low = view.start;
        var high = low + view.count;
        while low < high {
            let mid = low + (high - low) / 2;
            let row = view.rows[mid]?.unwrap();
            let key = row.id;
            if key == id { return if fill_text(row.indent, ' ') + row.text == text { Some(view.top() + mid - view.start) } else { None() }; }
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
        let top = view.top();
        if y >= top && y - top < view.count {
            let row = view.rows[view.start + y - top]?.unwrap();
            let color = row_color(row, view.activity, view.palette);
            let style = escape() + (if row.speaker { "0;1;" } else { "0;" }) + color + ";" + row_surface(row, view.palette) + "m";
            spans = spans.retain(span => span.x < view.x);
            match row.source {
                Some(source) => {
                    var x = view.x;
                    for part in source.fragments(row.text) {
                        spans = spans.push(Span { x, text = part.text, style = escape() + "0;" + md.color(part.ink, view.palette) + ";49m", erased = 0 });
                        x = x + cell_width(part.text);
                    }
                },
                None() => { spans = spans.push(Span { x = view.x + row.indent, text = row.text, style, erased = 0 }); },
            }
        }
        return spans;
    }
}

// The last paint of each layer is also the selection hit-test surface.
public type Screen = { base: Frame, editor: Frame, status: Frame, sidebar: Frame, phase: Frame };

impl Screen {
    public flow new(base: Frame) -> Screen {
        return Screen { base, editor = Frame.empty(), status = Frame.empty(), sidebar = Frame.empty(), phase = Frame.empty() };
    }

    public flow snapshot(self) -> Frame {
        return self.base.with_layers(self.editor, self.status).with_layers(self.sidebar, self.phase);
    }

    public flow panel_columns(self, at: Point, size: Size) -> (usize, usize) {
        if self.base.surface == None() || at.y < 3 || at.y >= size.rows { return (1, size.columns); }
        let rail = rail_width(size);
        if at.x < rail { return (1, rail - 1); }
        match self.base.body {
            Some(view) => {
                if at.x >= rail && at.y >= 5 && at.y - 5 < view.capacity { return (view.x, size.columns); }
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
        Status.UsingTool(_) => palette.accent,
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
        Status.UsingTool(_) => "●",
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

public flow has_terminal_control(text: string) -> bool {
    let bytes = text.utf8;
    var index: usize = 0;
    while index < bytes.length {
        let byte = bytes[index]?.unwrap();
        if byte < 32 || byte == 127 { return true; }
        if byte == 194 && bytes[index + 1]?.unwrap() <= 159 { return true; }
        if byte == 226 && bytes[index + 1]?.unwrap() == 128 {
            let last = bytes[index + 2]?.unwrap();
            if last == 168 || last == 169 { return true; }
        }
        index = index + 1;
    }
    return false;
}

flow plain(text: string) -> string {
    if !has_terminal_control(text) { return text; }
    let clean = string { scalars = chars(text).filter(printable).collect() };
    return if std.text.contains(clean, "\t") { expand_tabs(clean, 4).unwrap() } else { clean };
}

flow measured_label(text: string, columns: usize) -> (string, usize) {
    if columns == 0 { return ("", 0); }
    let clean = plain(text);
    if std.text.is_ascii(clean) {
        if clean.length <= columns { return (clean, clean.length); }
        return (std.text.get_byte_slice(clean, [0, columns - 1)).unwrap() + "…", columns);
    }
    var cells: usize = 0;
    var offset: usize = 0;
    var prefix_end: usize = 0;
    var prefix_width: usize = 0;
    for part in std.text.unicode.graphemes(clean) {
        cells = cells + cell_width(part);
        if cells > columns {
            return (std.text.get_byte_slice(clean, [0, prefix_end)).unwrap() + "…", prefix_width + 1);
        }
        offset = offset + part.length;
        if cells < columns { prefix_end = offset; prefix_width = cells; }
    }
    return (clean, cells);
}

// Called on printable terminal content. ASCII occupies exactly one cell per byte.
flow cell_width(text: string) -> usize {
    return if std.text.is_ascii(text) { text.length } else { display_width(text).unwrap() };
}

public flow clipped(text: string, columns: usize) -> string {
    if text.length <= columns {
        let clean = plain(text);
        if clean.length <= columns { return clean; }
    }
    let (value, _) = measured_label(text, columns);
    return value;
}

flow fill_text(width: usize, glyph: char) -> string {
    return string { scalars = Array.repeat(width, glyph) };
}

flow fitted(text: string, width: usize) -> string {
    let (value, cells) = measured_label(text, width);
    return value + fill_text(width - cells, ' ');
}

flow key(at: Point) -> string {
    return from_usize(at.x) + ":" + from_usize(at.y);
}

type Painter = {
    palette: Palette,
    prefix: bytes, text: TextBuilder,
    rows: ScreenRows
};

impl Painter {
    flow finish(self) -> Frame {
        return Frame { surface = None(), ansi = self.prefix + self.text.build().utf8, layers = [self.rows], body = None() };
    }

    flow append_bytes(var self, data: bytes) -> unit {
        self = self { prefix = self.prefix + self.text.build().utf8 + data, text = TextBuilder.new() };
    }

    flow append(var self, value: string) -> unit {
        var text = self.text;
        text.append(value);
        self = self {
            text
        };
    }

    flow put(
        self,
        x: usize,
        y: usize,
        text: string,
        color: string,
        surface: string = "49",
        bold: bool = false,
        erased: usize = 0
    ) -> Painter {
        let style = escape() + "0;" + color + ";" + surface + "m" + (if bold { escape() + "1m" } else { "" });
        let span = Span { x, text, style, erased };
        let rows = match self.rows.get(y) {
            Some(row) => self.rows.set(y, row.push(span))?.unwrap(),
            None() => self.rows.extend(Array.repeat(y - self.rows.len(), [])).push([span]),
        };
        var output = self.text;
        output.append(escape() + from_usize(y) + ";" + from_usize(x) + "H" + style + text);
        if erased > 0 { output.append(escape() + from_usize(erased) + "X"); }
        return self { rows, text = output };
    }

    flow fill(self, x: usize, y: usize, width: usize, height: usize, surface: string) -> Painter {
        var painter = self;
        let line = fill_text(width, ' ');
        var row: usize = 0;
        while row < height {
            painter = painter.put(x, y + row, line, self.palette.ink, surface);
            row = row + 1;
        }
        return painter;
    }

    flow horizontal(self, x: usize, y: usize, width: usize, color: string) -> Painter {
        return self.put(x, y, fill_text(width, '─'), color);
    }

    flow vertical(self, x: usize, y: usize, height: usize, color: string) -> Painter {
        var painter = self;
        var row: usize = 0;
        while row < height {
            painter = painter.put(x, y + row, "│", color);
            row = row + 1;
        }
        return painter;
    }
}

// Dependency layers, not hard-coded agent identities or input-array positions.
// A cycle has no dependency rank; its remaining nodes share an unranked lane.
flow layers(state: Dashboard) -> Array<Layer> {
    var placed: Array<Layer> = [];
    var remaining = state.nodes;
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
    for (index, item) in state.nodes.iter().enumerate() {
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
    painter = painter.put(3, y, label, colors.secondary, colors.panel, true);
    painter = painter.put(rail - key.length - 1, y, key, colors.quiet, colors.panel);
    return painter;
}

flow tab(input: Painter, x: usize, label: string, active: bool) -> Painter {
    var painter = input;
    let colors = painter.palette;
    painter = painter.put(x, 1, label, if active { colors.accent } else { colors.secondary },
        if active { colors.selected } else { "49" }, active);
    if active { painter = painter.put(x, 2, fill_text(label.length, '━'), colors.accent); }
    return painter;
}

flow logo(input: Painter, x: usize, y: usize, surface: string) -> Painter {
    var painter = input;
    painter = painter.put(x, y, "▛▀▜", painter.palette.brand, surface);
    painter = painter.put(x, y + 1, "▙ ▟", painter.palette.brand, surface);
    return painter;
}

public flow shell_background(state: Dashboard, size: Size, palette: Palette) -> Frame {
    if size.columns < 64 || size.rows < 18 { return Frame.empty(); }
    var painter = Painter { palette, prefix = "".utf8, text = TextBuilder.new(), rows = [] };
    painter.append(escape() + "0;49m" + escape() + "2J");
    let rail = rail_width(size);
    if palette.panel == "49" { painter = painter.vertical(rail, 3, size.rows - 3, palette.rule); }
    else { painter = painter.fill(1, 1, rail - 1, size.rows, palette.panel); }
    painter = logo(painter, 2, 1, palette.panel);
    painter = painter.put(7, 1, "n o m o", palette.ink, palette.panel, true);
    painter = painter.horizontal(rail, 2, size.columns - rail + 1, palette.rule);
    let mode = if state.demo { "Demo" } else { "Live" };
    painter = painter.put(size.columns - 6, 1, mode, palette.quiet);
    painter = rail_label(painter, rail, 4, "Project", "Ctrl+O");
    let parts = std.text.split(state.project, "/");
    let folder = parts.iter().last().unwrap_or(state.project);
    painter = painter.put(3, 5, clipped(if folder == "" { state.project } else { folder }, rail - 5), palette.ink, palette.panel, true);
    painter = rail_label(painter, rail, 7, "Sessions", "Ctrl+S");
    painter = painter.put(3, 8, "+ New", palette.accent, palette.panel);
    painter = painter.put(rail - 7, 8, "Ctrl+N", palette.quiet, palette.panel);
    painter = rail_label(painter, rail, size.rows - 2, "Activity", "Ctrl+L");
    return painter.finish();
}

flow shell(state: Dashboard, desk: Desk, size: Size, palette: Palette, background: Option<Frame>) -> Painter {
    let base = match background { Some(value) => value, None() => shell_background(state, size, palette) };
    var painter = Painter { palette, prefix = base.ansi, text = TextBuilder.new(), rows = base.layers[0]?.unwrap() };
    let rail = rail_width(size);
    let x = rail + 3;
    painter = tab(painter, x, " Conversation ", desk.pane == Pane.Chat);
    painter = tab(painter, x + 15, " Agents ", desk.pane == Pane.Graph);
    if size.columns >= 86 {
        painter = tab(painter, x + 24, " Activity ", desk.pane == Pane.Activity);
    }
    let count = size.rows - 13;
    let active = desk.sessions.iter().position(item => item.id == desk.session).unwrap_or(0);
    let first = if active >= count { active + 1 - count } else { 0 };
    for (index, item) in desk.sessions.iter().enumerate().skip(first).take(count) {
        let chosen = item.id == desk.session;
        let surface = if chosen { palette.selected } else { palette.panel };
        let line = (if chosen { "▎ " } else { "  " }) + fitted(item.title, rail - 8);
        painter = painter.put(2, 10 + index - first, line,
            if chosen { palette.accent } else { palette.secondary }, surface, chosen);
        if chosen { painter = painter.put(rail - 3, 10 + index - first, "✎", palette.quiet, surface); }
    }
    return painter;
}

flow footer(input: Painter, size: Size, hint: string, exit_key: string) -> Painter {
    var painter = input;
    let colors = painter.palette;
    let x = rail_width(size) + 3;
    let end = size.columns - exit_key.length - 2;
    var left = x;
    for action in std.text.split_iter(hint, "   ") {
        let width = cell_width(action);
        if left + width > end { break; }
        if action == "Drag to copy" {
            painter = painter.put(left, size.rows, action, colors.quiet);
        } else {
            match std.text.split_once(action, " ") {
                Some((key, label)) => {
                    painter = painter.put(left, size.rows, key, colors.accent, colors.panel);
                    painter = painter.put(left + cell_width(key) + 1, size.rows, label, colors.secondary);
                },
                None() => { painter = painter.put(left, size.rows, action, colors.secondary); },
            }
        }
        left = left + width + 3;
    }
    painter = painter.put(size.columns - exit_key.length, size.rows, exit_key, colors.secondary, colors.panel);
    return painter;
}

flow node_label(node: Node) -> string {
    return match node.kind { NodeKind.Agent => node.label, NodeKind.Tool(id) => node.label + "  #" + from_usize(id + 1) };
}

flow node_status(node: Node) -> string {
    return match node.kind {
        NodeKind.Agent => status_text(node.status),
        NodeKind.Tool(_) => match node.status {
            Status.Working => "running", Status.Complete => "returned", Status.Waiting => "no result", _ => status_text(node.status),
        },
    };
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
    let border = fill_text(card.width - 2, '─');
    let middle = (if chosen { "┃" } else { "│" }) + fill_text(card.width - 2, ' ') + "│";
    painter = painter.put(card.at.x, card.at.y, "╭" + border + "╮", accent, surface);
    painter = painter.put(card.at.x, card.at.y + 5, "╰" + border + "╯", accent, surface);
    for dy in [1, 2, 3, 4] {
        painter = painter.put(card.at.x, card.at.y + dy, middle, accent, surface);
    }
    painter = painter.put(
        card.at.x + 2,
        card.at.y + 1,
        clipped(node_label(card.value), card.width - 4),
        palette.ink,
        surface,
        chosen
    );
    painter = painter.put(card.at.x + 2, card.at.y + 2, clipped(card.value.model, card.width - 4), palette.secondary, surface);
    painter = painter.put(
        card.at.x + 2,
        card.at.y + 3,
        status_glyph(card.value.status),
        status_color(palette, card.value.status),
        surface
    );
    painter = painter.put(
        card.at.x + 4,
        card.at.y
            + 3,
        clipped(node_status(card.value), card.width - 5),
        status_color(palette, card.value.status),
        surface
    );
    match card.value.context_percent {
        Some(value) => {
            let maximum = card.width - 14;
            let filled = maximum * value / 100;
            painter = painter.put(card.at.x + 2, card.at.y + 4, "ctx", palette.quiet, surface);
            painter = painter.put(card.at.x + 6, card.at.y + 4, fill_text(maximum, '━'), palette.rule, surface);
            painter = painter.put(
                card.at.x + 6,
                card.at.y + 4,
                fill_text(filled, '━'),
                if chosen {
                    palette.accent
                } else {
                    palette.jade
                },
                surface
            );
            painter = painter.put(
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
    painter = painter.horizontal(x, top - 1, size.columns - x, palette.rule);

    painter = painter.put(split + 2, top, "Latest output", palette.quiet);
    match state.nodes.iter().find(item => item.id == selected) {
        Some(item) => {
            painter = painter.put(x, top, match item.kind { NodeKind.Agent => "Agent details", NodeKind.Tool(_) => "Tool details" }, palette.quiet);
            painter = painter.put(x, top + 2, clipped(node_label(item), left_width), palette.ink, "49", true);
            painter = painter.put(x, top + 3, clipped(item.task, left_width), palette.secondary);
            match item.status {
                Status.UsingTool(label) => { painter = painter.put(x, top + 4, clipped("Tool · " + label, left_width), palette.accent); },
                _ => (),
            }
            if item.branch != "" { painter = painter.put(x, top + 5, clipped(item.branch, left_width), palette.accent); }
            let skip = if item.output.len() > 3 { item.output.len() - 3 } else { 0 };
            for (index, line) in item.output.iter().skip(skip).enumerate() {
                painter = painter.put(split + 2, top + 2 + index, "│", palette.rule);
                painter = painter.put(split + 4, top + 2 + index, clipped(line, size.columns - split - 4), palette.secondary);
            }
            if item.output.is_empty() { painter = painter.put(split + 2, top + 2, "Awaiting output", palette.secondary); }
        },
        None() => (),
    }
    return painter;
}

public flow tool_capacity(size: Size) -> usize {
    if size.columns < 64 || size.rows < 18 { return 0; }
    return if size.columns < 100 || size.rows < 32 { (size.rows - 8) / 2 - 1 } else { (size.rows - 16) / 7 };
}

// A live conversation has one agent and a lane of calls. Position only the cards in view.
flow tool_cards(state: Dashboard, desk: Desk, size: Size, selected: string) -> Array<Card> {
    let count = state.nodes.len() - 1;
    let lanes: usize = if count == 0 { 1 } else { 2 };
    let lane = (size.columns - 33 - (lanes - 1) * 8) / lanes;
    let width = std.math.min(34, lane);
    let x = 32 + (lane - width) / 2;
    let height = size.rows - 16;
    let root = state.nodes.get(0).unwrap();
    var result = [Card { value = root { model = desk.model }, at = Point { x, y = 3 + height / 2 }, width, ordinal = 1 }];
    let shown = std.math.min(count, tool_capacity(size));
    let focus = state.nodes.iter().position(node => node.id == selected).unwrap_or(0);
    let skip = if focus > shown { focus - shown } else { 0 };
    for (i, node) in state.nodes.iter().skip(1 + skip).take(shown).enumerate() {
        result = result.push(Card { value = node, at = Point { x = x + lane + 8, y = 3 + height * (i * 2 + 1) / (shown * 2) },
            width, ordinal = skip + i + 2 });
    }
    return result;
}

// The visible edges share a vertical trunk. Paint each straight run once.
flow tool_routes(input: Painter, visible: Array<Card>) -> (Painter, Array<Trail>) {
    var painter = input;
    var trails: Array<Trail> = [];
    if visible.len() <= 1 { return (painter, trails); }
    let root = visible.get(0).unwrap();
    let first = visible.get(1).unwrap();
    let last = visible.get(visible.len() - 1).unwrap();
    let start = root.at.x + root.width;
    let origin = root.at.y + 2;
    let end = first.at.x - 1;
    let middle = (start + end) / 2;
    let top = std.math.min(first.at.y + 2, origin);
    let bottom = std.math.max(last.at.y + 2, origin);
    let color = painter.palette.rule;
    let branch = fill_text(end - middle - 1, '─') + "›";
    painter = painter.horizontal(start, origin, middle - start, color);
    var junctions: Map<usize, string> = Map.new();
    var y = top;
    while y <= bottom {
        let child = visible.iter().skip(1).any(card => card.at.y + 2 == y);
        let glyph = wire_glyph(Wire { at = Point { x = middle, y }, tip = false,
            left = y == origin, right = child, up = y > top, down = y < bottom });
        painter = painter.put(middle, y, glyph, color);
        junctions = junctions.insert(y, glyph);
        y = y + 1;
    }
    for target in visible.iter().skip(1) {
        painter = painter.put(middle + 1, target.at.y + 2, branch, color);
        if is_working(target.value.status) && is_working(root.value.status) {
            let cells = route(root, target).iter().map(at => Cell { at,
                glyph = if at.x == middle { junctions.get(at.y).unwrap() } else if at.x == end { "›" } else { "─" } }).collect();
            trails = trails.push(Trail { cells, phase = target.ordinal * 3 });
        }
    }
    return (painter, trails);
}

flow dependency_routes(input: Painter, state: Dashboard, visible: Array<Card>) -> (Painter, Array<Trail>) {
    var painter = input;
    let palette = input.palette;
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
                if is_working(target.value.status) { moving = moving.push(points); }
            },
            _ => (),
        }
    }
    for wire in grid.values() {
        painter = painter.put(wire.at.x, wire.at.y, wire_glyph(wire), palette.rule);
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
    return (painter, trails);
}

public flow compose(state: Dashboard, desk: Desk, size: Size, selected: string, palette: Palette, interactive: bool = false, background: Option<Frame> = None()) -> Scene {
    if size.columns < 100 || size.rows < 32 {
        return compact(state, desk, size, selected, palette, background);
    }
    var painter = shell(state, desk { pane = Pane.Graph }, size, palette, background);
    let x = rail_width(size) + 3;
    painter = painter.put(x, 4, "Agent topology", palette.ink, "49", true);
    let active = state.nodes.retain(item => is_working(item.status)).len();
    let detail = (if state.demo { from_usize(state.nodes.len()) + " nodes" } else { from_usize(state.nodes.len() - 1) + " tool calls" })
        + "  ·  " + from_usize(active) + " working";
    painter = painter.put(size.columns - display_width(detail).unwrap(), 4, detail, palette.secondary);
    let visible = if state.demo { cards(state, size, selected) } else { tool_cards(state, desk, size, selected) };
    let (wires, trails) = if state.demo { dependency_routes(painter, state, visible) } else { tool_routes(painter, visible) };
    painter = wires;
    for card in visible {
        if visible.len() == 1 && card.value.id == selected { continue; }
        painter = draw_card(painter, card, "");
    }
    if !state.demo && state.nodes.len() == 1 {
        painter = painter.put(x, size.rows - 10, if desk.tool_before > 0 { "Loading tool history…" } else { "No tool calls yet" }, palette.secondary);
    } else if visible.len() < state.nodes.len() {
        painter = painter.put(x, size.rows - 10, from_usize(state.nodes.len() - visible.len()) + " more nodes", palette.secondary);
    }
    painter = footer(painter, size,
        if interactive && state.demo { "Tab back   ↑↓ select   Drag to copy   space pause   ? keys" }
        else if interactive { "Tab conversation   ↑↓ select   Drag to copy" } else { "--agent ID   select" },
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
        prefix = "".utf8, text = TextBuilder.new(), rows = []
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
            if !is_working(card.value.status) {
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

impl Scene {
    public flow animated(self) -> bool { return !self.trails.is_empty() || !self.pulses.is_empty(); }
}

public flow animate(scene: Scene, tick: usize) -> Frame {
    let palette = scene.palette;
    var painter = Painter {
        palette,
        prefix = "".utf8, text = TextBuilder.new(), rows = []
    };
    // Restore all trails before painting any new particles, including crossings.
    if tick > 0 {
        for trail in scene.trails {
            let previous = head(trail, tick - 1);
            for offset in [0, 1, 2] {
                if previous >= offset {
                    match trail.cells.get(previous - offset) {
                        Some(cell) => {
                            painter = painter.put(cell.at.x, cell.at.y, cell.glyph, palette.rule);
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
                        painter = painter.put(cell.at.x, cell.at.y, if offset == 0 {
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
        painter = painter.put(pulse.at.x, pulse.at.y, "●", palette.breath.get(level).unwrap(), pulse.surface);
    }
    return painter.finish();
}

flow compact(state: Dashboard, desk: Desk, size: Size, selected: string, palette: Palette, background: Option<Frame>) -> Scene {
    var painter = Painter {
        palette,
        prefix = "".utf8, text = TextBuilder.new(), rows = []
    };
    painter.append(escape() + "0;49m" + escape() + "2J");
    var pulses: Array<Pulse> = [];
    if size.columns < 64 || size.rows < 18 {
        painter = painter.put(1, 1, clipped("NOMO · enlarge terminal to 64 × 18", size.columns), palette.accent);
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
    painter = shell(state, desk { pane = Pane.Graph }, size, palette, background);
    let x = rail_width(size) + 3;
    let available = size.columns - x;
    let split = x + (if available > 65 { 23 } else { 16 });
    let detail = split + 2;
    let width = size.columns - detail;
    let capacity = (size.rows - 8) / 2;
    let focus = state.nodes.iter().position(item => item.id == selected).unwrap_or(0);
    let first = if focus >= capacity { focus + 1 - capacity } else { 0 };
    painter = painter.put(x, 4, "Agent topology", palette.ink, "49", true);
    painter = painter.vertical(split, 6, size.rows - 8, palette.rule);
    for (index, item) in state.nodes.iter().enumerate().skip(first).take(capacity) {
        let y = 6 + (index - first) * 2;
        let chosen = item.id == selected;
        let surface = if chosen { palette.selected } else { "49" };
        painter = painter.put(x, y, status_glyph(item.status), status_color(palette, item.status), surface);
        painter = painter.put(x + 2, y, fitted(node_label(item), split - x - 3),
            if chosen { palette.accent } else { palette.secondary }, surface, chosen);
        match item.status {
            Status.UsingTool(label) => { painter = painter.put(x + 2, y + 1, clipped(label, split - x - 3), palette.accent, surface); },
            _ => (),
        }
    }
    match state.nodes.iter().find(item => item.id == selected) {
        Some(item) => {
            painter = painter.put(detail, 6, clipped(node_label(item), width), palette.ink, "49", true);
            painter = painter.put(detail, 7, clipped(item.model, width), palette.quiet);
            painter = painter.put(detail, 9, status_glyph(item.status), status_color(palette, item.status));
            painter = painter.put(detail + 2, 9, clipped(node_status(item), width - 1), status_color(palette, item.status));
            painter = painter.put(detail, 10, clipped(item.task, width), palette.secondary);
            let parents: Array<string> = state.links.retain(link => link.target == selected).iter().map(link => link.source).collect();
            if !parents.is_empty() {
                painter = painter.put(detail, 11, clipped("From " + std.text.join(parents, ", "), width), palette.quiet);
            }
            painter = painter.put(detail, 13, "Latest output", palette.quiet);
            let shown = size.rows - 15;
            let skip = if item.output.len() > shown { item.output.len() - shown } else { 0 };
            for (index, line) in item.output.iter().skip(skip).enumerate() {
                painter = painter.put(detail, 14 + index, clipped(line, width), palette.secondary);
            }
            if is_working(item.status) {
                pulses = [Pulse { at = Point { x = detail, y = 9 }, surface = "49", phase = 0 }];
            }
        },
        None() => (),
    }
    painter = footer(painter, size,
        if state.demo { "Tab back   ↑↓ select   Drag to copy   space pause" } else { "Tab conversation   ↑↓ select" },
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
        prefix = "".utf8, text = TextBuilder.new(), rows = []
    };
    let width = if size.columns > 70 {
        62
    } else {
        size.columns - 4
    };
    painter = painter.fill(3, 3, width, 12, palette.selected);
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
        painter = painter.put(5, 4 + index, clipped(line, width - 4), palette.ink, palette.selected);
    }
    return painter.finish();
}

// Terminal column layout. Keep the measured width with the row so prompt
// padding does not need a second Unicode pass.
type MeasuredLine = { text: string, cells: usize, paragraph: usize, offset: usize };
type GlyphSize = { bytes: usize, cells: usize };

// Ordinary bases can be measured independently when adjacent to another
// ordinary base. All other scalars need grapheme segmentation with context.
type Base = { bytes: usize, cells: usize, scalar: u128 };

flow base_size(input: bytes, at: usize, first: u8) -> Base ![Error<std.runtime.error.IndexError>] {
    let lead = first.bits;
    if lead < 128 {
        return Base { bytes = 1, cells = if lead >= 32 && lead < 127 { 1 } else { 0 }, scalar = lead };
    }
    if lead >= 240 { return Base { bytes = 4, cells = 0, scalar = 0 }; }
    let second = input[at + 1].bits - 128;
    if lead < 224 {
        let scalar = (lead - 192) * 64 + second;
        return Base { bytes = 2, cells = if lead == 195 || scalar == 183 { 1 } else { 0 }, scalar };
    }
    let scalar = (lead - 224) * 4096 + second * 64 + input[at + 2].bits - 128;
    let wide = (scalar >= 19968 && scalar <= 40959) || (scalar >= 12288 && scalar <= 12319)
        || (scalar >= 65281 && scalar <= 65376);
    return Base { bytes = 3, cells = if wide { 2 } else if scalar >= 8208 && scalar <= 8230 { 1 } else { 0 }, scalar };
}

flow span_text(text: string, input: bytes, first: usize, end: usize) -> string {
    if first == 0 && end == input.length && end == text.length { return text; }
    return std.codec.text.utf8_decode(input[first, end)?.unwrap(), std.codec.text.Strict).unwrap();
}

flow measure_clusters(text: string) -> Option<Array<GlyphSize>> {
    var sizes: Array<GlyphSize> = [];
    var previous = "";
    var cells: usize = 0;
    for part in std.text.unicode.graphemes(text) {
        if part != previous {
            cells = match display_width(part) { Ok(n) => n, Err(_) => { return None(); } };
            previous = part;
        }
        sizes = sizes.push(GlyphSize { bytes = part.length, cells });
    }
    return Some(sizes);
}

type MeasuredBreak = { at: usize, end: usize, cells: usize };
type MeasuredWindow = { rows: Array<MeasuredBreak>, glyphs: Map<bytes, Array<GlyphSize>> };
flow measure_window(text: string, input: bytes, first: usize, end: usize, columns: usize, prose: bool, wrap_words: Option<bool>,
    preceding: Map<bytes, Array<GlyphSize>>) -> Option<MeasuredWindow> ![Error<std.runtime.error.IndexError>] {
    if first == end {
        return Some(MeasuredWindow { rows = [MeasuredBreak { at = first, end, cells = 0 }], glyphs = Map.new() });
    }
    let words = wrap_words.unwrap_or(prose && input[first] != 32);
    var rows: Array<MeasuredBreak> = [];
    var offset = first;
    var start = first;
    var used: usize = 0;
    var space_end = first;
    var before_space: usize = 0;
    var groups: Map<bytes, Array<GlyphSize>> = Map.new();
    var pending: Array<GlyphSize> = [];
    var index: usize = 0;
    var next = base_size(input, first, input[first]);
    while offset < end {
        var glyph = GlyphSize { bytes = next.bytes, cells = next.cells };
        if index == pending.len() {
            let after = offset + glyph.bytes;
            if after < end { next = base_size(input, after, input[after]); }
            if glyph.cells == 0 || (after < end && next.cells == 0) {
                // Two adjacent ordinary bases always have a grapheme break
                // between them. Include the base on each side of a complex run.
                var stop = after;
                var prior = glyph.cells;
                while stop < end {
                    if prior != 0 && next.cells != 0 { break; }
                    prior = next.cells;
                    stop = stop + next.bytes;
                    if stop < end { next = base_size(input, stop, input[stop]); }
                }
                let key = input[offset, stop);
                pending = match groups.get(key) {
                    Some(sizes) => sizes,
                    None() => {
                        let measured = match preceding.get(key) {
                            Some(cached) => Some(cached),
                            None() => measure_clusters(span_text(text, input, offset, stop)),
                        };
                        let sizes = match measured {
                            Some(sizes) => sizes,
                            None() => { return None(); },
                        };
                        groups = groups.insert(key, sizes);
                        sizes
                    },
                };
                index = 0;
            }
        }
        if index < pending.len() {
            glyph = pending[index];
            index = index + 1;
        }
        let space = glyph.bytes == 1 && input[offset] == 32;
        if used + glyph.cells > columns {
            if prose && space {
                rows = rows.push(MeasuredBreak { at = start, end = offset, cells = used });
                offset = offset + 1;
                start = offset;
                used = 0;
                continue;
            }
            if words && space_end > start {
                rows = rows.push(MeasuredBreak { at = start, end = space_end - 1, cells = before_space });
                start = space_end;
                used = used - before_space - 1;
            } else {
                rows = rows.push(MeasuredBreak { at = start, end = offset, cells = used });
                start = offset;
                used = 0;
            }
        }
        offset = offset + glyph.bytes;
        if words && space { space_end = offset; before_space = used; }
        used = used + glyph.cells;
    }
    return Some(MeasuredWindow { rows = rows.push(MeasuredBreak { at = start, end = end, cells = used }), glyphs = groups });
}

flow layout_rows(text: string, input: bytes, columns: usize, prose: bool, wrap_words: Option<bool> = None()) -> Option<Array<MeasuredLine>> {
    return measure_window(text, input, 0, input.length, columns, prose, wrap_words, Map.new())?.unwrap().map(window =>
        window.rows.iter().map(row => MeasuredLine {
            text = span_text(text, input, row.at, row.end), cells = row.cells, paragraph = 0, offset = row.at
        }).collect()
    );
}

type FittedRow = { text: string, end: usize, next: usize, cells: usize, inspected: usize };

// A soft break needs at most the first overflowing glyph. Remember how far
// the decision looked so identical input windows may reuse the complete row.
flow fit_bases(input: bytes, start: usize, columns: usize, prose: bool, words: bool, materialize: bool = true) -> Option<FittedRow> ![Error<std.runtime.error.IndexError>] {
    let end = input.length;
    var at = start;
    var used: usize = 0;
    var space_end = start;
    var before_space: usize = 0;
    var scalars: Array<char> = [];
    var before_word: Array<char> = [];
    while at < end {
        let byte = input[at];
        if byte == 10 { return Some(FittedRow { text = string { scalars }, end = at, next = at + 1, cells = used, inspected = at + 1 }); }
        var width: usize = 1;
        var length: usize = 1;
        var code = byte.bits;
        if byte < 32 || byte >= 127 {
            let glyph = base_size(input, at, byte);
            if glyph.cells == 0 { return None(); }
            width = glyph.cells;
            length = glyph.bytes;
            code = glyph.scalar;
        }
        if used + width > columns {
            var inspected = at + length;
            if prose && byte == 32 {
                if inspected < end {
                    let following = base_size(input, inspected, input[inspected]);
                    if following.cells == 0 { return None(); }
                    inspected = inspected + following.bytes;
                }
                return Some(FittedRow { text = string { scalars }, end = at, next = at + 1, cells = used, inspected });
            }
            return if words && space_end > start {
                Some(FittedRow { text = string { scalars = before_word }, end = space_end - 1, next = space_end, cells = before_space, inspected })
            } else {
                Some(FittedRow { text = string { scalars }, end = at, next = at, cells = used, inspected })
            };
        }
        if words && byte == 32 { space_end = at + 1; before_space = used; before_word = scalars; }
        if materialize { scalars = scalars.push(char { bits = code }); }
        used = used + width;
        at = at + length;
    }
    return Some(FittedRow { text = string { scalars }, end, next = end, cells = used, inspected = end });
}

type SavedLine = { prefix: bytes, line: MeasuredLine, advance: usize, words: bool };

flow regular_rows(input: bytes, columns: usize, prose: bool, row_limit: Option<usize> = None()) -> Option<Array<MeasuredLine>> {
    let end = input.length;
    var words = prose && end > 0 && input[0]?.unwrap() != 32;
    var paragraph: usize = 0;
    let window = columns * 4 + 8;
    let cacheable = end > window;
    let budget = row_limit.unwrap_or(usize.maximum());
    var saved: Array<Option<SavedLine>> = if cacheable { Array.repeat(256, None()) } else { [] };
    var rows: Array<MeasuredLine> = [];
    var start: usize = 0;
    while true {
        if rows.len() / 4 >= budget { return None(); }
        let key: usize = if cacheable && start < end { usize { bits = input[start]?.unwrap().bits } } else { 0 };
        if cacheable && start < end {
            match saved[key]?.unwrap() {
                Some(hit) => {
                    if hit.words == words && hit.prefix.length < end - start && input[start, start + hit.prefix.length)?.unwrap() == hit.prefix {
                        rows = rows.push(hit.line { paragraph, offset = start });
                        start = start + hit.advance;
                        continue;
                    }
                },
                None() => (),
            }
        }
        let fit = match fit_bases(input, start, columns, prose, words)?.unwrap() {
            Some(value) => value,
            None() => { return None(); },
        };
        let line = MeasuredLine { text = fit.text, cells = fit.cells, paragraph, offset = start };
        rows = rows.push(line);
        if fit.end == end { return Some(rows); }
        if fit.next == start { return None(); }
        let newline = input[fit.end]?.unwrap() == 10;
        if cacheable && !newline && fit.inspected < end && fit.inspected - start <= window {
            saved = saved.set(key, Some(SavedLine { prefix = input[start, fit.inspected)?.unwrap(), line, advance = fit.next - start, words }))?.unwrap();
        }
        start = fit.next;
        if newline { paragraph = start; words = prose && start < end && input[start]?.unwrap() != 32; }
    }
    return Some(rows);
}

flow paragraph_rows(source: string, input: bytes, columns: usize, prose: bool) -> Array<MeasuredLine> {
    match regular_rows(input, columns, prose) {
        Some(rows) => { return rows; },
        None() => (),
    }
    return match layout_rows(source, input, columns, prose) {
        Some(rows) => rows,
        None() => {
            let clean = plain(span_text(source, input, 0, input.length));
            layout_rows(clean, clean.utf8, columns, prose).unwrap()
        },
    };
}

flow wrap_line(raw: string, columns: usize, prose: bool) -> Array<string> {
    return paragraph_rows(raw, raw.utf8, columns, prose).iter().map(line => line.text).collect();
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

flow body_rows(turn: Turn, paragraph: usize, input: bytes, width: usize) -> Array<ChatRow> {
    let user = turn.role == "user";
    let measure = if user { prompt_width(turn, width) } else { width };
    if !user && input.length <= measure {
        let clean = plain(span_text(turn.text, input, 0, input.length));
        if clean.length <= measure {
            return [ChatRow { paint = None(), source = None(), id = RowId { turn = turn.id, paragraph, line = 0 }, text = clean, end_padding = 0,
                indent = 0, speaker = false, role = turn.role }];
        }
    }
    let wrapped = paragraph_rows(turn.text, input, measure, true);
    return chat_rows(turn, paragraph, width, measure, wrapped);
}

type TableStrip = { text: TextBuilder, pieces: Array<md.Piece>, first: usize };
impl TableStrip {
    flow new(first: usize) -> TableStrip { return TableStrip { text = TextBuilder.new(), pieces = [], first }; }
    flow put(var self, value: string, first: usize, content: usize, last: usize, ink: md.Ink, replaced: bool) -> unit {
        if value == "" { return; }
        let at = self.text.len_bytes();
        var builder = self.text;
        builder.append(value);
        let piece = md.Piece { at, end = at + value.length, text = value, first, content, last, ink, replaced };
        self = self { text = builder, pieces = self.pieces.push(piece) };
    }
    flow decor(var self, value: string, first: usize, last: usize) -> unit {
        self.put(value, first, first, last, md.Ink.Fence, true);
    }
    flow finish(self, turn: Turn, entry: md.Entry, line: usize, last: usize) -> ChatRow {
        let text = self.text.build();
        let source = md.SourceRow { base = entry.at, raw_start = self.first, start = 0, visible_size = text.length,
            raw_size = last, pieces = self.pieces, ink = md.Ink.Body };
        return ChatRow { text, source = Some(source), paint = None(), id = RowId { turn = turn.id, paragraph = entry.at + 1, line },
            end_padding = 0, indent = 0, speaker = false, role = turn.role };
    }
}

flow table_border(turn: Turn, entry: md.Entry, line: usize, first: usize, last: usize,
    sizes: Array<usize>, left: string, joint: string, right: string) -> ChatRow {
    var strip = TableStrip.new(first);
    let spans = sizes.iter().map(n => fill_text(n + 2, '─')).collect();
    strip.decor(left + std.text.join(spans, joint) + right, first, last);
    return strip.finish(turn, entry, line, last);
}

// Advance through the cells in source order even when one cell needs several
// screen rows. A selection spanning a soft break is still one Markdown range.
flow table_rows(turn: Turn, entry: md.Entry, raw: string, width: usize, kind: table.RowKind, columns: Array<table.Column>, last_row: bool) -> Array<ChatRow> {
    let fitted = table.widths(columns, width);
    let stacked = fitted.is_empty();
    let sizes = if stacked { [width - 4] } else { fitted };
    if kind == table.RowKind.Rule {
        return if last_row { [table_border(turn, entry, 0, 0, raw.length, sizes, "└", "┴", "┘")] }
            else { [table_border(turn, entry, 0, 0, raw.length, sizes, "├", "┼", "┤")] };
    }
    let input = raw.utf8;
    let cells = table.cells(input, 0, raw.length)?.unwrap();
    var rows: Array<ChatRow> = [];
    if kind == table.RowKind.Header {
        rows = rows.push(table_border(turn, entry, 0, 0, 0, sizes, "┌", "┬", "┐"));
    }
    var strip = TableStrip.new(0);
    var previous: usize = 0;
    for (i, column) in columns.iter().enumerate() {
        let cell = cells.get(i).unwrap_or(table.Cell { first = raw.length, last = raw.length });
        let room = sizes[if stacked { 0 } else { i }]?.unwrap();
        let ink = if kind == table.RowKind.Header { md.Ink.Strong } else { md.Ink.Body };
        let value = span_text(raw, input, cell.first, cell.last);
        let inline = md.project(value, md.Block.Inline);
        let lines = paragraph_rows(inline.text, inline.text.utf8, room, false);
        // Pad wrapped strips with complete empty cells so that every rail
        // stays at the same terminal column. Decorations own no source bytes.
        let wraps = !stacked && lines.length > 1;
        let before = if wraps { std.text.join(sizes.iter().take(i).map(n => "│" + fill_text(n + 2, ' ')).collect(), "") } else { "" };
        let after = if wraps { std.text.join(sizes.iter().skip(i + 1).map(n => "│" + fill_text(n + 2, ' ')).collect(), "") } else { "" };
        var piece_index: usize = 0;
        for (n, body) in lines.iter().enumerate() {
            if (stacked && i > 0 && n == 0) || n > 0 {
                strip.decor(after + "│", previous, previous);
                rows = rows.push(strip.finish(turn, entry, rows.length, previous));
                strip = TableStrip.new(previous);
                strip.decor(before, previous, previous);
            }
            strip.decor("│ ", previous, if n == 0 { cell.first } else { previous });
            let padding = room - body.cells;
            let left = if stacked || column.alignment == table.Alignment.Left { 0 }
                else if column.alignment == table.Alignment.Center { padding / 2 } else { padding };
            let at = body.offset;
            let end = at + body.text.length;
            let start = if n == 0 { cell.first } else { previous };
            strip.decor(fill_text(left, ' '), start, start);
            if inline.pieces.is_empty() {
                strip.put(body.text, cell.first + at, cell.first + at, cell.first + end, ink, false);
                previous = cell.first + end;
            } else {
                while piece_index < inline.pieces.length {
                    let p = inline.pieces[piece_index]?.unwrap();
                    if p.at >= end { break; }
                    let a = std.math.max(at, p.at);
                    let b = std.math.min(end, p.end);
                    let first = cell.first + if a == p.at { p.first } else { p.content + a - p.at };
                    let content = cell.first + p.content + (a - p.at);
                    let last = cell.first + if b == p.end { p.last } else { p.content + b - p.at };
                    let part = if a == p.at && b == p.end { p.text } else { std.text.get_byte_slice(body.text, [a - at, b - at)).unwrap() };
                    strip.put(part, first, content, last, if p.ink == md.Ink.Body { ink } else { p.ink }, p.replaced);
                    previous = last;
                    if b < p.end { break; }
                    piece_index = piece_index + 1;
                }
            }
            if body.text == "" { previous = start; }
            strip.decor(fill_text(padding - left + 1, ' '), previous, previous);
        }
        previous = cell.last;
    }
    strip.decor("│", previous, raw.length);
    rows = rows.push(strip.finish(turn, entry, rows.length, raw.length));
    if last_row { rows = rows.push(table_border(turn, entry, rows.length, raw.length, raw.length, sizes, "└", "┴", "┘")); }
    return rows;
}

flow markdown_rows(turn: Turn, entry: md.Entry, end: usize, width: usize, input: bytes, following: Option<md.Entry> = None(), openers: Array<usize> = []) -> Array<ChatRow> {
    let stop = if end > entry.at && input[end - 1]?.unwrap() == 13 { end - 1 } else { end };
    let source_size = stop - entry.at;
    let raw = span_text(turn.text, input, entry.at, stop);
    let safe = if entry.controls { markdown_safe(raw) } else { raw };
    return match entry.block {
        md.Block.Table(kind, columns) => table_rows(turn, entry, safe, width, kind, columns, !following.map(is_table).unwrap_or(false)),
        _ => projected_rows(turn, entry, source_size, width, md.project(safe, entry.block, openers)),
    };
}

flow paragraph_width(width: usize, ink: md.Ink) -> usize {
    return if ink == md.Ink.Quote && width > 2 { width - 2 } else { width };
}

flow projected_rows(turn: Turn, entry: md.Entry, source_size: usize, width: usize, paragraph: md.Line) -> Array<ChatRow> {
    let text = paragraph.text;
    let columns = paragraph_width(width, paragraph.ink);
    if text.length <= columns {
        let body = MeasuredLine { text, offset = 0, cells = 0, paragraph = 0 };
        return [styled_row(turn, entry, source_size, text.length, paragraph.ink, body, 0, paragraph.pieces)];
    }
    let lines = paragraph_rows(text, text.utf8, columns, entry.block == md.Block.Prose || paragraph.ink == md.Ink.Quote);
    var rows: Array<ChatRow> = [];
    var index: usize = 0;
    for (line, body) in lines.iter().enumerate() {
        let (row, next) = markdown_row(turn, entry, source_size, paragraph, body, line, index);
        rows = rows.push(row);
        index = next;
    }
    return rows;
}

// Publish complete visual rows from an already resolved inline prefix. Keep
// the unfinished row until its word and grapheme boundaries are known.
flow opening_rows(turn: Turn, input: bytes, width: usize, start: usize, end: usize,
    block: md.Entry, capacity: usize, scanned: usize) -> Array<ChatRow> {
    if end == start || capacity == 0 { return []; }
    var stop = std.math.min(scanned, start + width * std.math.min(capacity + 2, 6));
    while stop > start && stop < end && input[stop]?.unwrap() >= 128 && input[stop]?.unwrap() < 192 { stop = stop - 1; }
    if stop < end {
        while stop > start {
            let byte = input[stop - 1]?.unwrap();
            if byte != 42 && byte != 95 && byte != 96 && byte != 92 { break; }
            stop = stop - 1;
        }
    }
    if stop == start { return []; }
    let rows: Array<ChatRow> = if stop == end {
        markdown_rows(turn, block, end, width, input)
    } else {
        if block.block == md.Block.Opening || block.block == md.Block.Closing { return []; }
        let raw = span_text(turn.text, input, start, stop);
        let (line, consumed) = md.prefix(if block.controls { markdown_safe(raw) } else { raw }, block.block);
        if line.text == "" { return []; }
        let partial = projected_rows(turn, block, consumed, width, line);
        partial.iter().take(partial.length - 1).collect()
    };
    return rows.iter().take(capacity).map(row => row { id = row.id { line = usize.maximum() / 2 + row.id.line } }).collect();
}

flow markdown_row(turn: Turn, entry: md.Entry, source_size: usize, paragraph: md.Line, body: MeasuredLine, line: usize, cursor: usize) -> (ChatRow, usize) {
    let text = paragraph.text;
    var index = cursor;
    let stop = body.offset + body.text.length;
    while index < paragraph.pieces.length && paragraph.pieces[index]?.unwrap().end <= body.offset { index = index + 1; }
    var pieces: Array<md.Piece> = [];
    var i = index;
    while i < paragraph.pieces.length {
        let part = paragraph.pieces[i]?.unwrap();
        if part.at >= stop { break; }
        pieces = pieces.push(if part.at < body.offset || part.end > stop { part { text = "" } } else { part });
        i = i + 1;
    }
    return (styled_row(turn, entry, source_size, text.length, paragraph.ink, body, line, pieces), index);
}

flow styled_row(turn: Turn, entry: md.Entry, source_size: usize, visible: usize, ink: md.Ink, body: MeasuredLine, line: usize, pieces: Array<md.Piece>) -> ChatRow {
    let source = md.SourceRow { base = entry.at, raw_start = 0, start = body.offset, visible_size = visible,
        raw_size = source_size, ink, pieces };
    return ChatRow { paint = None(), source = Some(source), id = RowId { turn = turn.id, paragraph = entry.at + 1, line },
        text = if ink == md.Ink.Quote { "│ " + body.text } else { body.text }, end_padding = 0, indent = 0, speaker = false, role = turn.role };
}

// The worker indexes soft breaks. Only rows requested by the terminal get a
// string, styled spans and a source selection map.
type IndexedParagraph = { line: md.PagedLine, bytes: bytes, breaks: Array<SoftRow> };
flow paragraph_text(turn: Turn, entry: md.Entry, end: usize) -> string {
    if !entry.controls && entry.at == 0 && end == turn.text.length { return turn.text; }
    let input = turn.text.utf8;
    var text = TextBuilder.new();
    var start = entry.at;
    while start < end {
        var stop = std.math.min(end, start + 256);
        while stop < end && input[stop]?.unwrap() >= 128 && input[stop]?.unwrap() < 192 { stop = stop + 1; }
        let part = span_text(turn.text, input, start, stop);
        text.append(if entry.controls { markdown_safe(part) } else { part });
        start = stop;
        if start < end { perform std.task.Async.yield(); }
    }
    return text.build();
}

// Keep the parsed text and its style pages out of the per-row cursor.
flow wrap_until(text: string, input: bytes, width: usize, prose: bool,
    first: usize, previous: Array<SoftRow>, limit: usize) -> (Array<SoftRow>, usize) {
    let (breaks, at) = wrap_content(text, input, width, prose, first, previous, limit)?.unwrap();
    // A space overflowing the last column starts a final empty visual row.
    // Preserve that break even if it coincides with a worker page boundary.
    if at == input.length && breaks.length < limit && !breaks.is_empty()
        && breaks[breaks.length - 1]?.unwrap().end < at {
        return (breaks.push(SoftRow { at, end = at }), at);
    }
    return (breaks, at);
}

flow wrap_content(text: string, input: bytes, width: usize, prose: bool,
    first: usize, previous: Array<SoftRow>, limit: usize) -> (Array<SoftRow>, usize) ![Error<std.runtime.error.IndexError>] {
    if first == input.length && !previous.is_empty() { return (previous, first); }
    let words = prose && input.get(0).unwrap_or(0) != 32;
    var at = first;
    var breaks = previous;
    let initial_window = std.math.max(512, width * 8);
    var window = initial_window;
    var preceding: Map<bytes, Array<GlyphSize>> = Map.new();
    match bulk_wrap(input, first, previous, limit, width, prose, words) {
        Some(page) => { return page; },
        None() => (),
    }
    while breaks.length < limit {
        match fit_bases(input, at, width, prose, words, false) {
            Some(fit) => { breaks = breaks.push(SoftRow { at, end = fit.end }); at = fit.next; },
            None() => {
                var stop = std.math.min(input.length, at + window);
                while stop < input.length && input[stop] >= 128 && input[stop] < 192 { stop = stop + 1; }
                let measured = measure_window(text, input, at, stop, width, prose, Some(words), preceding).unwrap();
                let lines = measured.rows;
                preceding = measured.glyphs;
                // Overflow has already fixed the preceding rows. Keep one more
                // if the window ends inside a potentially extending grapheme.
                let trailing: usize = if stop == input.length { 0 } else {
                    var last = stop - 1;
                    while input[last] >= 128 && input[last] < 192 { last = last - 1; }
                    if base_size(input, last, input[last]).cells > 0
                        && base_size(input, stop, input[stop]).cells > 0 { 1 } else { 2 }
                };
                let count = if lines.length > trailing { lines.length - trailing } else { 0 };
                if count == 0 {
                    window = window * 2;
                    perform std.task.Async.yield();
                    continue;
                }
                let take = std.math.min(count, limit - breaks.length);
                for line in lines.iter().take(take) {
                    breaks = breaks.push(SoftRow { at = line.at, end = line.end });
                }
                at = lines[take]?.ok().map(row => row.at).unwrap_or(stop);
            },
        }
        if at == input.length { break; }
        window = initial_window;
        perform std.task.Async.yield();
    }
    return (breaks, at);
}

type ParagraphInput = { turn: Turn, entry: md.Entry, end: usize, width: usize, colors: Palette };
public agent ParagraphJob = {
    private input: ParagraphInput, private started: bool, private row_count: Option<usize>, private opening: Array<ChatRow>, private resume_at: usize, private result: Option<IndexedParagraph>
};
flow paragraph_job(turn: Turn, entry: md.Entry, end: usize, width: usize, colors: Palette) -> ParagraphJob {
    return ParagraphJob { input = ParagraphInput { turn, entry, end, width, colors }, started = false, row_count = None(), opening = [], resume_at = 0, result = None() };
}
impl ParagraphJob {
    public flow claim(var self) -> bool {
        if self.started { return false; }
        self.started = true;
        return true;
    }
    flow source(self) -> ParagraphInput { return self.input; }
    flow publish_opening(var self, paragraph: IndexedParagraph, next: usize, rows: Array<ChatRow>) -> unit {
        self.result = Some(paragraph);
        self.opening = rows;
        self.resume_at = next;
    }
    flow resume_point(self) -> (usize, Array<SoftRow>) {
        return (self.resume_at, self.result.map(index => index.breaks).unwrap_or([]));
    }
    flow available(self) -> usize { return self.opening.length; }
    flow finish(var self, paragraph: IndexedParagraph) -> unit {
        self.result = Some(paragraph);
        self.row_count = Some(paragraph.breaks.length);
        self.opening = [];
    }
    flow count(self) -> Option<usize> { return self.row_count; }
    flow page(self, first: usize, last: usize) -> Array<ChatRow> {
        if self.row_count == None() {
            if first == 0 && last == self.opening.length { return self.opening; }
            return self.opening[first, last)?.unwrap().iter().collect();
        }
        return paragraph_page(self.input, self.result.unwrap(), first, last);
    }
    flow waiting(self) -> bool { return self.row_count == None(); }
}
flow paragraph_page(work: ParagraphInput, paragraph: IndexedParagraph, first: usize, last: usize) -> Array<ChatRow> {
    if first == last { return []; }
    let line = paragraph.line;
    let turn = work.turn { text = "" };
    var page = line.first_page(paragraph.breaks[first]?.unwrap().at);
    var rows: Array<ChatRow> = [];
    var i = first;
    while i < last {
        let row = paragraph.breaks[i]?.unwrap();
        var text = TextBuilder.new();
        var visible: Array<md.Piece> = [];
        while page < line.pages.length {
            let parts = line.pages[page]?.unwrap();
            for part in parts {
                if part.at >= row.end { break; }
                if part.end > row.at {
                    let value = if part.at < row.at || part.end > row.end {
                        part { text = span_text(line.text, paragraph.bytes, std.math.max(row.at, part.at), std.math.min(row.end, part.end)) }
                    } else { part };
                    text.append(value.text);
                    visible = visible.push(value);
                }
            }
            if line.ends[page]?.unwrap() > row.end { break; }
            page = page + 1;
        }
        let body = MeasuredLine { cells = 0, paragraph = 0, offset = row.at,
            text = if visible.is_empty() { span_text(line.text, paragraph.bytes, row.at, row.end) } else { text.build() } };
        rows = rows.push(styled_row(turn, work.entry, work.end - work.entry.at, line.text.length, line.ink, body, i, visible));
        i = i + 1;
    }
    return rows;
}

type ParagraphPage = { job: ParagraphJob, remaining: Option<usize>, preview: usize, published: bool };

flow format_paragraph(job: ParagraphJob, trace: bool, session: string, notify: () -> unit ![]) -> unit {
    let work = job.source();
    let raw = paragraph_text(work.turn, work.entry, work.end);
    let prose = work.entry.block == md.Block.Prose || work.entry.block == md.Block.QuoteContinuation;
    let line = md.paged(raw, work.entry.block, work.width * 14, prefix => {
        let bytes = prefix.text.utf8;
        let (opening, _) = wrap_until(prefix.text, bytes, paragraph_width(work.width, prefix.ink), prose, 0, [], 14);
        // The last two rows may gain a word or the rest of a grapheme when
        // the next page arrives. Reuse the confirmed breaks in the final view.
        if opening.length > 2 {
            let count = opening.length - 2;
            let breaks = opening.iter().take(count).collect();
            let paragraph = IndexedParagraph { line = prefix, bytes, breaks };
            // Prepare selectable rows before publishing. The terminal owner can
            // adopt them without shaping a complete opening during its input poll.
            var rows: Array<ChatRow> = [];
            while rows.length < count {
                let end = std.math.min(rows.length + 2, count);
                rows = rows.extend(prepare_styles(paragraph_page(work, paragraph, rows.length, end), work.colors));
                if end < count { perform std.task.Async.yield(); }
            }
            job.publish_opening(paragraph, opening[count]?.unwrap().at, rows);
            notify();
        }
    });
    if trace { nomo.adapters.tui.terminal.timing("markdown.parsed", session); }
    let (resume_at, breaks) = job.resume_point();
    let bytes = line.text.utf8;
    let (all, _) = wrap_until(line.text, bytes, paragraph_width(work.width, line.ink), prose, resume_at, breaks, usize.maximum());
    job.finish(IndexedParagraph { line, bytes, breaks = all });
}

// Preserve source byte coordinates while making terminal controls inert.
flow markdown_safe(raw: string) -> string {
    if !has_terminal_control(raw) { return raw; }
    return string { scalars = chars(raw).map(c => {
        let n = c.to_u32();
        if n < 32 || n == 127 { return ' '; }
        if n < 160 && n >= 128 { return '·'; }
        if n == 8232 || n == 8233 { return '␤'; }
        return c;
    }).collect() };
}

flow chat_rows(turn: Turn, first: usize, width: usize, measure: usize, wrapped: Array<MeasuredLine>) -> Array<ChatRow> {
    let user = turn.role == "user";
    let indent = if user { width - measure - 2 } else { 0 };
    var rows: Array<ChatRow> = [];
    var previous: usize = 0;
    var line: usize = 0;
    for body in wrapped {
        if previous != body.paragraph { previous = body.paragraph; line = 0; }
        let end_padding = if user { measure - body.cells + 1 } else { 0 };
        let text = if user { " " + body.text + fill_text(end_padding, ' ') } else { body.text };
        rows = rows.push(ChatRow { paint = None(), source = None(), id = RowId { turn = turn.id, paragraph = first + body.paragraph, line },
            text, end_padding, indent, speaker = false, role = turn.role });
        line = line + 1;
    }
    return rows;
}

flow wrapped(lines: Array<string>, columns: usize) -> Array<string> {
    var result: Array<string> = [];
    for raw in lines.iter().flat_map(raw => std.text.split_iter(raw, "\n")) {
        result = result.extend(wrap_line(raw, columns, false));
    }
    return result;
}

// Reserve a line for the official Host prompt and its line editor in the current conversation.
public flow approval_width(size: Size) -> usize {
    return if size.columns >= 64 { reading_width(size) } else if size.columns > 0 { size.columns } else { 1 };
}

public flow approval_rows(lines: Array<string>, size: Size) -> Array<string> {
    return wrapped(lines, approval_width(size));
}

public flow approval_panel(rows: Array<string>, first: usize, capacity: usize, size: Size, colors: Palette, hint: string = "", previous_height: usize = 0) -> bytes {
    let wide = size.columns >= 64;
    let x = if wide { reading_left(size) } else { 1 };
    let width = if wide { reading_width(size) } else { size.columns };
    let visible = rows.iter().skip(first).take(capacity).collect();
    // The saved cursor belongs to the answer field. The Host relay writes its
    // reason and instructions on the two rows above that field.
    let answer = if size.rows > 3 { size.rows - 2 } else { size.rows };
    let top = if answer > visible.len() + 3 { answer - visible.len() - 3 } else { 1 };
    var painter = Painter { palette = colors, prefix = "".utf8, text = TextBuilder.new(), rows = [] };
    let previous = if answer > previous_height + 3 { answer - previous_height - 3 } else { 1 };
    let clear = if previous < top { previous } else { top };
    painter = painter.fill(x, clear, width, answer - clear + 1, "49");
    painter = painter.put(x, top, clipped("Approval requested", width), colors.accent, "49", true);
    for (index, line) in visible.iter().enumerate() {
        painter = painter.put(x, top + 1 + index, line, colors.ink);
    }
    if hint != "" {
        painter = painter.put(x, answer, clipped(hint, width), colors.accent);
    } else if first + visible.len() < rows.len() {
        painter = painter.put(x, answer, clipped("Enter for more   Esc to answer", width), colors.accent);
    } else if answer > 1 && width > 3 {
        painter = painter.put(x + 3, answer - 1, clipped("Preparing prompt…", width - 3), colors.secondary);
    }
    return painter.finish().ansi + (escape() + from_usize(answer) + ";" + from_usize(x + 3)
        + "H\u{1b}[0m\u{1b}7").utf8;
}

type RowPaint = { ink: string, ansi: string };
type ChatRow = { paint: Option<RowPaint>, source: Option<md.SourceRow>, id: RowId, text: string, end_padding: usize, indent: usize, speaker: bool, role: string };
// A worker can prepare a styled strip alongside its selectable row. Only the
// terminal owner writes the bytes. A theme change invalidates the saved ink.
flow markdown_ansi(source: md.SourceRow, text: string, colors: Palette) -> string {
    if source.pieces.is_empty() && source.ink != md.Ink.Quote { return escape() + "0;" + md.color(source.ink, colors) + ";49m" + text; }
    var ansi = TextBuilder.new();
    for part in source.fragments(text) {
        ansi.append(escape() + "0;" + md.color(part.ink, colors) + ";49m" + part.text);
    }
    return ansi.build();
}

flow prepare_styles(rows: Array<ChatRow>, colors: Palette) -> Array<ChatRow> {
    return rows.iter().map(row => row { paint = row.source.map(source =>
        RowPaint { ink = colors.ink, ansi = markdown_ansi(source, row.text, colors) }) }).collect();
}
// A newly saved prompt changes the transcript but leaves the preceding
// answer intact. Reuse its index and paragraph job across those snapshots.
type WrappedBlock = { entry: md.Entry, width: usize, job: ParagraphJob };
type MarkdownMemo = { session: string, turn: usize, text: string, index: md.Indexer, wrapped: Option<WrappedBlock> };
impl MarkdownMemo {
    flow matches(self, session: string, turn: Turn) -> bool {
        return self.session == session && self.turn == turn.id && self.text == turn.text;
    }
}
// The worker publishes selectable opening rows while scanning for later
// paragraphs. Both the first Markdown projection and the index stay off the input loop.
agent IndexJob = {
    turn: Turn, width: usize, capacity: usize, colors: Palette, started: bool, ready: bool,
    opening: Array<ChatRow>, index: md.Indexer, streamed: bool, page: Option<LinePage>
};
impl IndexJob {
    flow claim(var self) -> bool {
        if self.started { return false; }
        self.started = true;
        return true;
    }
    flow waiting(self) -> bool { return !self.ready && self.opening.is_empty(); }
    flow take_opening(var self) -> Array<ChatRow> {
        let rows = self.opening;
        self.opening = [];
        return rows;
    }
    flow result(self) -> Option<md.Indexer> { return if self.ready { Some(self.index) } else { None() }; }
    flow source(self) -> (Turn, usize, usize, Palette, bool) { return (self.turn, self.width, self.capacity, self.colors, self.streamed); }
    flow publish(var self, rows: Array<ChatRow>) -> unit { self.opening = rows; }
    flow complete(var self, index: md.Indexer, page: Option<LinePage>) -> unit { self.index = index; self.page = page; self.ready = true; }
    flow formatted(self) -> Option<LinePage> { return self.page; }
}

flow format_index(job: IndexJob, notify: () -> unit ![]) -> unit {
    let (turn, width, capacity, colors, streamed) = job.source();
    let input = turn.text.utf8;
    let budget: usize = if streamed && input.length <= 2048 { input.length } else { 512 };
    var index = md.Indexer.empty().advance(input, budget);
    if !streamed && capacity > 0 {
        let first = index.opening(input);
        let end = index.entries.get(1).map(line => line.at - 1)
            .unwrap_or(if index.entries.is_empty() { input.length } else { index.start - 1 });
        let scanned = std.math.min(index.offset, end);
        // A header acquires its column widths from the following delimiter
        // and body. Keep the existing frame until those rows are classified.
        if first.block != md.Block.Prose || !table.has_divider(input, 0, scanned)?.unwrap() {
            let rows = opening_rows(turn, input, width, 0, end, first, capacity, scanned);
            job.publish(prepare_styles(rows, colors));
            notify();
        }
    }
    while index.offset < input.length {
        perform std.task.Async.yield();
        index = index.advance(input, 512);
    }
    var tables = index.table_scan();
    while tables.next < tables.entries.length {
        tables = tables.advance(input);
        if tables.next < tables.entries.length { perform std.task.Async.yield(); }
    }
    index = index.indexed(tables);
    // The streamed preview is already on screen. Prepare the visible short
    // paragraphs in this worker and hand them over in a single frame.
    let page = if streamed && capacity > 0 {
        Some(shape_lines(LinePageInput { turn, entries = index.entries, remaining = index.entries.length,
            end = input.length, width, capacity, colors }))
    } else { None() };
    job.complete(index, page);
}

// Shape a group of short paragraphs away from the terminal input loop. The
// result uses the same row IDs and source ranges as an individually shaped line.
type LinePage = { rows: Array<ChatRow>, remaining: usize, end: usize };
type LinePageInput = { turn: Turn, entries: Array<md.Entry>, remaining: usize, end: usize, width: usize, capacity: usize, colors: Palette };
agent LinePageJob = { input: LinePageInput, started: bool, result: Option<LinePage> };
impl LinePageJob {
    flow claim(var self) -> bool {
        if self.started { return false; }
        self.started = true;
        return true;
    }
    flow waiting(self) -> bool { return self.result == None(); }
    flow page(self) -> Option<LinePage> { return self.result; }
    flow request(self) -> LinePageInput { return self.input; }
    flow finish(var self, page: LinePage) -> unit { self.result = Some(page); }
}
flow is_table(entry: md.Entry) -> bool { return match entry.block { md.Block.Table(_, _) => true, _ => false }; }
flow shape_lines(work: LinePageInput) -> LinePage {
    let input = work.turn.text.utf8;
    var remaining = work.remaining;
    var end = work.end;
    var rows: Array<ChatRow> = [];
    let openers = md.inline_openers();
    var slice_end = end;
    var slice_rows: usize = 0;
    while remaining > 0 && rows.length < work.capacity {
        let entry = work.entries[remaining - 1]?.unwrap();
        if end - entry.at > 256 && !is_table(entry) { break; }
        let paragraph = markdown_rows(work.turn, entry, end, work.width, input, work.entries.get(remaining), openers);
        rows = rows.extend(prepare_styles(paragraph, work.colors).reverse());
        remaining = remaining - 1;
        end = if remaining > 0 { entry.at - 1 } else { 0 };
        if remaining > 0 && rows.length < work.capacity && (slice_end - end >= 512 || rows.length - slice_rows >= 12 || is_table(entry)) {
            perform std.task.Async.yield();
            slice_end = end;
            slice_rows = rows.length;
        }
    }
    return LinePage { rows, remaining, end };
}

public enum LayoutJob { Index(IndexJob), Wrap(ParagraphJob), Lines(LinePageJob) }
impl LayoutJob {
    public flow claim(self) -> bool {
        return match self { LayoutJob.Index(job) => job.claim(), LayoutJob.Wrap(job) => job.claim(), LayoutJob.Lines(job) => job.claim() };
    }
    public flow run(self, trace: bool, session: string, notify: () -> unit ![] = () => ()) -> unit {
        let stage = if trace {
            match self { LayoutJob.Index(_) => "markdown.index", LayoutJob.Wrap(_) => "markdown.paragraph", LayoutJob.Lines(_) => "markdown.lines" }
        } else { "" };
        if trace { nomo.adapters.tui.terminal.timing(stage + ".start", session); }
        match self {
            LayoutJob.Index(job) => format_index(job, notify),
            LayoutJob.Wrap(job) => format_paragraph(job, trace, session, notify),
            LayoutJob.Lines(job) => {
                let page = shape_lines(job.request());
                job.finish(page);
            },
        }
        notify();
        if trace { nomo.adapters.tui.terminal.timing(stage + ".end", session); }
    }
}

type TranscriptRows = {
    memo: Option<MarkdownMemo>, index_preview: usize, indexing: Option<IndexJob>, line_page: Option<LinePageJob>, markdown: Array<md.Entry>, large: Option<ParagraphPage>,
    rows: Array<ChatRow>,
    remaining_turns: usize,
    // Next paragraph end in chat (UTF-8 bytes), or next log entry in Activity.
    cursor: Option<usize>,
    paragraphs: Array<usize>,
    remaining_paragraphs: usize,
};

type TranscriptPrefix = { turns: usize, layout: TranscriptRows };
type RowTail = { keep: usize, rows: Array<ChatRow>, memo: Option<MarkdownMemo> };

flow includes_stream(text: string, prefix: string) -> bool {
    if prefix.length > text.length { return false; }
    return text.utf8[0, prefix.length)?.unwrap() == prefix.utf8;
}

public type TranscriptCache = {
    private catching_up: bool,
    private turns: Array<Turn>,
    private pending: string,
    private lines: Array<string>,
    private partial: string,
    private activity: bool,
    private columns: usize,
    private ink: string,
    private layout: TranscriptRows,
    private paint: PaintedRows,
};

// The conversation worker prepares the first saved viewport while the terminal
// owner continues to accept input. A resize or edit reprojects it normally.
public type HistoryView = { size: Size, colors: Palette, utc_offset: i128 };
impl HistoryView {
    public flow prepare(self, frame: nomo.application.conversation.ports.WorkspaceSnapshot) -> TranscriptCache {
        let empty = nomo.adapters.tui.workspace.empty();
        let desk = empty { session = frame.session, utc_offset = self.utc_offset,
            turns = frame.messages.iter().map(nomo.adapters.tui.workspace.turn).collect() };
        return TranscriptCache.empty().project(desk, self.size, 0, [], "", self.colors, 1, true);
    }
}

impl TranscriptCache {
    public flow layout_job(self) -> Option<LayoutJob> {
        match self.layout.indexing { Some(job) => { return Some(LayoutJob.Index(job)); }, None() => () }
        match self.layout.line_page { Some(job) => { return Some(LayoutJob.Lines(job)); }, None() => () }
        return self.layout.large.map(page => LayoutJob.Wrap(page.job));
    }
    public flow waiting(self) -> bool {
        match self.layout.indexing { Some(job) => { return job.waiting(); }, None() => () }
        match self.layout.line_page { Some(job) => { return job.waiting(); }, None() => () }
        return self.layout.large.map(page => page.job.waiting() && (page.published || page.job.available() == 0)).unwrap_or(false);
    }

    flow previewing(self) -> bool { return self.layout.large.map(page => page.preview > 0).unwrap_or(false); }
    public flow needs_rows(self, size: Size, scroll: usize, height: usize) -> bool {
        return size.columns >= 64 && size.rows >= 18 && (self.catching_up || ((self.layout.remaining_turns > 0 || self.layout.cursor != None())
            && (self.layout.index_preview > 0 || self.previewing() || self.layout.rows.length < size.rows - 8 - height + scroll)));
    }

    public flow empty() -> TranscriptCache {
        return TranscriptCache {
            catching_up = false, turns = [], pending = "", lines = [], partial = "", activity = false,
            columns = 0, ink = "", layout = TranscriptRows { memo = None(), index_preview = 0, indexing = None(), line_page = None(), markdown = [], large = None(), rows = [], paragraphs = [], remaining_paragraphs = 0, remaining_turns = 0, cursor = None() },
            paint = PaintedRows { data = "".utf8, offsets = [0] },
        };
    }

    // A new prompt or stream delta changes the tail. Reuse the already laid
    // out history up to the first changed turn, including its scroll cursor.
    flow shared_prefix(self, turns: Array<Turn>) -> Option<TranscriptPrefix> {
        let limit = std.math.min(self.turns.length, turns.length);
        var count: usize = 0;
        while count < limit && self.turns[count]?.unwrap() == turns[count]?.unwrap() { count = count + 1; }
        let old = self.layout;
        if count == 0 || old.remaining_turns > count || (old.remaining_turns == count && old.cursor != None()) {
            return None();
        }
        let last = turns[count - 1]?.unwrap().id;
        let end = if count == self.turns.length && self.pending == "" { old.rows.length }
            else { old.rows.iter().position(row => row.id.turn > last).unwrap_or(old.rows.length) };
        let layout = if end == old.rows.length { old } else { old { rows = old.rows.iter().take(end).collect() } };
        return Some(TranscriptPrefix { turns = count, layout });
    }

    // A newline fixes every preceding line break. Rewrap the last paragraph
    // (including its last grapheme) and any new paragraphs, retaining row IDs.
    flow streaming_tail(self, desk: Desk, width: usize) -> Option<RowTail> {
        let count = desk.turns.length;
        let rows = self.layout.rows;
        if count == 0 || count != self.turns.length || rows.length < 2 || self.pending != "" || desk.pending != "" { return None(); }
        let turn = desk.turns[count - 1]?.unwrap();
        let old = self.turns[count - 1]?.unwrap();
        let updated = old { text = turn.text };
        let commit = old.role == "streaming" && turn.role == "assistant";
        if !commit && (turn.role != "streaming" || turn != updated) { return None(); }
        if !includes_stream(turn.text, old.text) { return None(); }
        var index: usize = 0;
        while index + 1 < count {
            if self.turns[index]?.unwrap() != desk.turns[index]?.unwrap() { return None(); }
            index = index + 1;
        }
        let cached = match self.layout.memo {
            Some(hit) => hit,
            None() => { return None(); },
        };
        if !cached.matches(desk.session, old) || self.layout_job() != None() { return None(); }
        let bytes = turn.text.utf8;
        var document = cached.index;
        var dirty = document.entries.length;
        if turn.text != old.text {
            if bytes.length - document.start > 2048 { return None(); }
            let (next, first) = document.appended(bytes);
            document = next;
            dirty = first;
        }
        let paragraph = document.entries.get(dirty).map(entry => entry.at + 1).unwrap_or(old.text.length + 2);
        if self.layout.remaining_turns == count - 1 && self.layout.cursor.map(end => end + 1 >= paragraph).unwrap_or(false) {
            return None();
        }
        var keep = rows.length;
        while keep > 0 {
            let row = rows[keep - 1]?.unwrap();
            if row.id.turn != old.id || (!commit && row.id.paragraph < paragraph) { break; }
            keep = keep - 1;
        }
        var changed: Array<ChatRow> = [];
        if commit {
            for row in rows.iter().skip(keep) {
                if row.id.paragraph >= paragraph { break; }
                changed = changed.push(if row.speaker { heading(turn, width, desk.utc_offset) }
                    else { row { role = turn.role, id = row.id { turn = turn.id } } });
            }
        }
        let openers = md.inline_openers();
        while dirty < document.entries.length {
            let entry = document.entries[dirty]?.unwrap();
            let following = document.entries.get(dirty + 1);
            let end = following.map(item => item.at - 1).unwrap_or(bytes.length);
            changed = changed.extend(markdown_rows(turn, entry, end, width, bytes, following, openers));
            dirty = dirty + 1;
        }
        let memo = cached { text = turn.text, turn = turn.id, index = document, wrapped = None() };
        return Some(RowTail { keep, rows = changed.push(separator(turn)), memo = Some(memo) });
    }

    public flow project(self, latest: Desk, size: Size, scroll: usize, lines: Array<string>,
        partial: string, colors: Palette, height: usize = 1, incremental: bool = false) -> TranscriptCache {
        if size.columns < 64 || size.rows < 18 || latest.pane == Pane.Graph || latest.picker != Picker.Closed {
            return self;
        }
        let activity = latest.pane == Pane.Activity;
        let compatible = self.columns == size.columns && self.activity == activity && self.ink == colors.ink;
        let needed = size.rows - 8 - height + scroll;
        // Finish the visible page already in flight. All intervening deltas are
        // present in the latest turn when the next projection catches up.
        let defer = compatible && !activity && self.layout_job() != None()
            && (self.layout.rows.length < needed || self.layout.index_preview > 0 || self.previewing())
            && self.turns.length == latest.turns.length && self.pending == latest.pending
            && match (self.turns.iter().last(), latest.turns.iter().last()) {
                (Some(old), Some(turn)) => old.role == "streaming" && turn.role == "streaming"
                    && old.id == turn.id && old.sent_at == turn.sent_at && turn.text.length > old.text.length && includes_stream(turn.text, old.text)
                    && self.turns[0, self.turns.length - 1)?.unwrap() == latest.turns[0, latest.turns.length - 1)?.unwrap(),
                _ => false,
            };
        let desk = if defer { latest { turns = self.turns } } else { latest };
        let same_turns = compatible && !activity && self.turns == desk.turns;
        let same = if activity { compatible && self.lines == lines && self.partial == partial }
            else { same_turns && self.pending == desk.pending };
        let replacing = same && self.previewing() && !self.waiting();
        if same && !replacing && self.layout.index_preview == 0 && ((self.layout.remaining_turns == 0 && self.layout.cursor == None()) || self.layout.rows.length >= needed) {
            return self { catching_up = defer };
        }
        let x = reading_left(size);
        let width = reading_width(size);
        let prose_width = if width > 94 { 94 } else { width };
        let append_prompt = same_turns && self.pending == "" && desk.pending != "" && desk.pending.length <= needed * width
            && ((self.layout.remaining_turns == 0 && self.layout.cursor == None()) || self.layout.rows.length >= needed);
        let tail: Option<RowTail> = if append_prompt {
            Some(RowTail { keep = self.layout.rows.length, memo = self.layout.memo, rows = turn_rows(pending_turn(desk), prose_width, desk.utc_offset) })
        } else if incremental && compatible && !same && !activity { self.streaming_tail(desk, prose_width) } else { None() };
        let layout = if tail != None() {
            let change = tail.unwrap();
            let previous = self.layout;
            let kept = if change.keep == previous.rows.length { previous.rows } else { previous.rows.iter().take(change.keep).collect() };
            previous { memo = change.memo, rows = kept.extend(change.rows) }
        } else if activity {
            activity_rows(lines, partial, width, needed, if same { Some(self.layout) } else { None() })
        } else {
            let prefix = if incremental && compatible && !same { self.shared_prefix(desk.turns) } else { None() };
            let was_streaming = !same && compatible && match (self.turns.iter().last(), desk.turns.iter().last()) {
                (Some(old), Some(next)) => old.role == "streaming" && next.role == "assistant" && includes_stream(next.text, old.text),
                _ => false,
            };
            transcript(desk, prose_width, needed, colors, if same { Some(self.layout) } else { None() }, incremental, self.layout.memo, prefix, was_streaming)
        };
        let changed_preview = replacing || (self.layout.index_preview > 0 && layout.index_preview == 0);
        if same && !changed_preview && layout.rows.length == self.layout.rows.length {
            return self { layout, catching_up = defer };
        }
        // Every row starts on a UTF-8 boundary. Scroll with a single byte slice
        // and keep the sidebar, title, input field and status line on screen.
        let next_line = escape() + "0;49m" + escape() + "K" + escape() + "1E" + escape() + from_usize(x) + "G";
        var paint = TextBuilder.new();
        // Extending the viewport upwards only adds a prefix. Existing rows
        // already have terminal bytes and byte offsets, including their styles.
        let prepend = same && !append_prompt && !changed_preview;
        let prefix_count = if prepend { layout.rows.length - self.layout.rows.length } else { 0 };
        let rows: Array<ChatRow> = match tail { Some(change) => change.rows, None() => layout.rows };
        let count = if prepend { prefix_count } else { rows.length };
        var starts: Array<usize> = [];
        let prose_style = escape() + "0;" + colors.ink + ";49m";
        for row in rows[0, count)?.unwrap() {
            starts = starts.push(paint.len_bytes());
            if !row.speaker && (row.role == "assistant" || row.role == "streaming") {
                match row.source {
                    Some(source) => {
                        match row.paint {
                            Some(saved) => paint.append(if saved.ink == colors.ink { saved.ansi } else { markdown_ansi(source, row.text, colors) }),
                            None() => paint.append(markdown_ansi(source, row.text, colors)),
                        }
                        paint.append(next_line);
                    },
                    None() => paint.append(prose_style + row.text + next_line),
                }
            } else {
                let color = row_color(row, activity, colors);
                if row.indent > 0 {
                    paint.append(escape() + "0;49m" + fill_text(row.indent, ' '));
                }
                paint.append(escape() + (if row.speaker { "0;1;" } else { "0;" }) + color + ";" + row_surface(row, colors) + "m" + row.text + next_line);
            }
        }
        let fresh = paint.build().utf8;
        let bottom = if prepend { self.paint.data.length } else { 0 };
        let distances = starts.reverse().iter().map(start => bottom + fresh.length - start).collect();
        var offsets: Array<usize> = if prepend { self.paint.offsets } else { [0] };
        offsets = offsets.extend(distances);
        var data = if prepend { fresh + self.paint.data } else { fresh };
        match tail {
            Some(change) => {
                let cut = self.layout.rows.length - change.keep;
                let removed = self.paint.offsets[cut]?.unwrap();
                data = self.paint.slice(0, change.keep) + fresh;
                offsets = offsets.extend(self.paint.offsets.iter().skip(cut + 1).map(offset => fresh.length + (offset - removed)).collect());
            },
            None() => (),
        }
        return TranscriptCache {
            catching_up = defer, turns = desk.turns, pending = desk.pending, lines, partial, activity, columns = size.columns,
            ink = colors.ink, layout, paint = PaintedRows { data, offsets },
        };
    }

    // Opening is read-only until the worker publishes the authoritative snapshot.
    public flow opening(self, desk: Desk, id: string) -> Desk {
        let title = desk.sessions.iter().find(item => item.id == id).map(item => item.title).unwrap_or(id);
        return desk { session = id, title, turns = self.turns, pending = "", earlier = 0, tool_before = -1, graph_node = "nomo", unresolved = [] };
    }

    public flow prepend(self, turns: Array<Turn>, added: usize) -> TranscriptCache {
        let previous = self.layout;
        return self { turns, layout = previous { remaining_turns = previous.remaining_turns + added } };
    }

    // A streamed answer is already readable. Keep that projection, including its
    // selection coordinates, until the same answer has a complete Markdown viewport.
    public flow display(self, previous: TranscriptCache, size: Size, scroll: usize, height: usize) -> TranscriptCache {
        if !self.needs_rows(size, scroll, height) || self.columns != previous.columns || self.ink != previous.ink {
            return self;
        }
        let stream = match previous.turns.iter().last() {
            Some(turn) => turn,
            None() => { return self; },
        };
        if stream.role == "streaming" && self.turns.iter().any(turn =>
            turn.role == "assistant" && includes_stream(turn.text, stream.text)
                && !previous.turns.iter().any(old => old.id == turn.id)) { return previous; }
        if stream.role == "streaming" && self.turns.iter().last().map(turn => turn.role == "streaming" && turn.id == stream.id
                && turn.sent_at == stream.sent_at && includes_stream(turn.text, stream.text)).unwrap_or(false)
            && !self.layout.rows.iter().any(row => row.id.turn == stream.id && row.source != None())
            && previous.layout.rows.iter().any(row => row.id.turn == stream.id && row.source != None()) { return previous; }
        return self;
    }

    public flow needs_earlier(self, size: Size, scroll: usize, height: usize) -> bool {
        return size.columns >= 64 && size.rows >= 18 && (self.layout.remaining_turns == 0 && self.layout.cursor == None())
            && self.layout.rows.length < size.rows - 8 - height + scroll;
    }

    public flow limit(self, size: Size, requested: usize, height: usize) -> usize {
        if size.rows < 18 || size.columns < 64 { return 0; }
        let capacity = size.rows - 8 - height;
        let max_scroll = if self.layout.rows.length > capacity { self.layout.rows.length - capacity } else { 0 };
        return if requested > max_scroll { max_scroll } else { requested };
    }

    flow window(self, size: Size, scroll: usize, height: usize) -> (usize, usize) {
        let end = self.layout.rows.length - self.limit(size, scroll, height);
        let start = if end > size.rows - 8 - height { end - (size.rows - 8 - height) } else { 0 };
        return (start, end);
    }

    flow painted_rows(self, start: usize, end: usize, x: usize, y: usize) -> bytes {
        let home = escape() + from_usize(y) + ";" + from_usize(x) + "H";
        return home.utf8 + self.paint.slice(start, end);
    }

    public flow viewport(self, size: Size, scroll: usize, palette: Palette, base: Frame, height: usize, extending: bool = false, updated: bool = false) -> (bytes, Frame) {
        let (start, end) = self.window(size, scroll, height);
        let x = reading_left(size);
        let view = Viewport { turns = self.turns, paint = Some(self.paint), rows = self.layout.rows, start, count = end - start, capacity = size.rows - 8 - height, x, activity = self.activity, palette };
        // Earlier rows are prepended above a stable bottom anchor. Write only the exposed strip.
        let stop = match base.body {
            Some(previous) => if extending && !view.activity && previous.x == x && previous.capacity == view.capacity
                && previous.count <= view.count && (previous.count == 0 ||
                    previous.paint.map(paint => paint.slice(previous.start, previous.start + previous.count) == self.paint.slice(end - previous.count, end)).unwrap_or(false)) {
                    start + view.count - previous.count
                } else { end },
            None() => end,
        };
        let unchanged = match base.body {
            Some(prior) => if (updated || extending) && prior.x == x && prior.top() == view.top() && prior.capacity == view.capacity {
                prior.paint.map(paint => self.paint.matching_rows(start, paint, prior.start, std.math.min(stop - start, prior.count))).unwrap_or(0)
            } else { 0 },
            None() => 0,
        };
        let first = start + unchanged;
        let suffix = match base.body {
            Some(prior) => if updated && first < stop && stop == end && prior.count == view.count
                && prior.x == x && prior.top() == view.top() && prior.capacity == view.capacity {
                prior.paint.map(paint => self.paint.matching_rows(first, paint, prior.start + unchanged, stop - first, true)).unwrap_or(0)
            } else { 0 },
            None() => 0,
        };
        let output = if first == stop - suffix { "".utf8 }
            else { self.painted_rows(first, stop - suffix, x, view.top() + unchanged) };
        let clear = match base.body {
            Some(previous) => if !view.activity && previous.x == x && previous.capacity == view.capacity && previous.top() < view.top() {
                var cleared = TextBuilder.new();
                var y = previous.top();
                while y < view.top() {
                    cleared.append(escape() + from_usize(y) + ";" + from_usize(x) + "H" + escape() + "0;49m" + escape() + "K");
                    y = y + 1;
                }
                cleared.build().utf8
            } else { "".utf8 },
            None() => "".utf8,
        };
        return (clear + output, base { body = Some(view) });
    }
}

// Use the log entry and wrapped row as stable selection coordinates. Walking
// backwards lets the first frame stop once the viewport is full.
flow activity_rows(lines: Array<string>, partial: string, width: usize, needed: usize,
    previous: Option<TranscriptRows> = None()) -> TranscriptRows {
    var layout = previous.unwrap_or(TranscriptRows { memo = None(), index_preview = 0, indexing = None(), line_page = None(), markdown = [], large = None(), rows = [], paragraphs = [], remaining_paragraphs = 0, remaining_turns = 0, cursor = Some(lines.len()) });
    while layout.rows.length < needed && layout.cursor != None() {
        let index = layout.cursor.unwrap();
        let text = if index == lines.len() { partial } else { lines.get(index).unwrap() };
        let rows = wrapped([text], width).iter().enumerate().map(pair => {
            let (line, body) = pair;
            return ChatRow { paint = None(), source = None(), id = RowId { turn = 0, paragraph = index, line }, text = body, end_padding = 0, indent = 0,
                speaker = false, role = "" };
        }).collect();
        layout = layout { rows = rows.extend(layout.rows), cursor = if index == 0 { None() } else { Some(index - 1) } };
    }
    return layout;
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
    return Turn { reply_to = None(), id = desk.turns.iter().last().map(item => item.id + 1).unwrap_or(0),
        role = "user", text = desk.pending, sent_at = desk.pending_at, elapsed = None() };
}

flow heading(turn: Turn, width: usize, offset: i128) -> ChatRow {
    let speaker = match turn.role {
        "team" => "◇  Team delegated",
        "agent" => "◇  Specialist",
        "team_result" => "◇  Team returned",
        "observation_call" => "↳  Tool requested",
        "tool_call" => "↳  Tool requested",
        "tool" => "↳  Tool returned",
        "tool_error" => "×  Tool error",
        "error" => "×  Model error",
        "operation_error" => "×  Request stopped",
        "notice" => "◇  Workspace reopened",
        "assistant" => "◆  Nomo",
        "streaming" => "◆  Nomo · Streaming",
        _ => "›  You",
    };
    let reference = if turn.role == "user" { " #" + std.text.from_usize(turn.id + 1) } else {
        turn.reply_to.map(id => "  ↳ #" + std.text.from_usize(id + 1)).unwrap_or("")
    };
    let label = speaker + reference + "  ·  " + match turn.sent_at {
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
        paint = None(), source = None(), text, end_padding = 0, indent = if bubble < latest { bubble } else { latest },
        id = RowId { turn = turn.id, paragraph = 0, line = 0 }, speaker = true, role = turn.role,
    };
}

flow separator(turn: Turn) -> ChatRow {
    return ChatRow { paint = None(), source = None(), id = RowId { turn = turn.id, paragraph = turn.text.length + 2, line = 0 }, text = "", end_padding = 0, indent = 0, speaker = false, role = turn.role };
}

// Byte offsets are sufficient for paragraph indexing. Only accepted visual
// rows are decoded into strings; earlier transcript blocks remain unread.
flow paragraph_starts(input: bytes, end: usize, block_size: usize) -> Array<usize> {
    var stop = end;
    var window = block_size;
    while true {
        let start = if stop > window { stop - window } else { 0 };
        var starts: Array<usize> = if start == 0 { [0] } else { [] };
        var at = start;
        while at < stop {
            let byte = input[at]?.unwrap();
            at = at + 1;
            if byte == 10 { starts = starts.push(at); }
        }
        if !starts.is_empty() { return starts; }
        stop = start;
        window = std.math.min(stop, window * 2);
    }
    return [0];
}

// Fuse paragraph discovery and wrapping when the turn fits the requested
// projection. Dense logs and very large turns retain the backwards cursor.
flow whole_body(turn: Turn, input: bytes, width: usize, needed: usize) -> Option<Array<ChatRow>> {
    let measure = if turn.role == "user" { prompt_width(turn, width) } else { width };
    if input.length / (measure * 4) > needed { return None(); }
    return regular_rows(input, measure, true, Some(needed)).map(lines => chat_rows(turn, 1, width, measure, lines));
}

flow turn_rows(turn: Turn, width: usize, offset: i128) -> Array<ChatRow> {
    var rows = [heading(turn, width, offset)];
    let input = turn.text.utf8;
    match whole_body(turn, input, width, input.length + 1) {
        Some(all) => { return rows.extend(all).push(separator(turn)); },
        None() => (),
    }
    let starts = paragraph_starts(input, input.length, input.length);
    for (index, start) in starts.iter().enumerate() {
        let end = starts.get(index + 1).map(next => next - 1).unwrap_or(input.length);
        rows = rows.extend(body_rows(turn, start + 1, input[start, end)?.unwrap(), width));
    }
    return rows.push(separator(turn));
}

flow transcript(desk: Desk, width: usize, needed: usize, colors: Palette, previous: Option<TranscriptRows> = None(), incremental: bool = false, remembered: Option<MarkdownMemo> = None(), prefix: Option<TranscriptPrefix> = None(), was_streaming: bool = false) -> TranscriptRows {
    let turns = if desk.pending == "" { desk.turns } else { desk.turns.push(pending_turn(desk)) };
    var saved = previous.unwrap_or(TranscriptRows { memo = remembered, index_preview = 0, indexing = None(), line_page = None(), markdown = [], large = None(), rows = [], paragraphs = [], remaining_paragraphs = 0,
        remaining_turns = turns.length, cursor = None() });
    match saved.large {
        Some(page) => if page.preview > 0 && (!page.job.waiting() || (!page.published && page.job.available() > 0)) {
            saved = saved { rows = saved.rows.iter().skip(page.preview).collect(), large = Some(page { preview = 0 }) };
        } else { () },
        None() => (),
    }
    var remaining_turns = saved.remaining_turns;
    var cursor = saved.cursor;
    var paragraphs = saved.paragraphs;
    var markdown = saved.markdown;
    var indexing = saved.indexing;
    var line_page = saved.line_page;
    var index_preview = saved.index_preview;
    var large = saved.large;
    var memo = saved.memo;
    var remaining_paragraphs = saved.remaining_paragraphs;
    var added: Array<ChatRow> = [];
    var formatted_bytes: usize = 0;
    var openers: Array<usize> = [];
    var input = if cursor != None() { turns[remaining_turns]?.unwrap().text.utf8 } else { "".utf8 };
    // Walk backwards into a new prefix. Join it to the existing rows once per frame.
    while (index_preview > 0 || saved.rows.length + added.length < needed) && (remaining_turns > 0 || cursor != None()) {
        var scanned: Option<md.Indexer> = None();
        var prepared: Option<LinePage> = None();
        var opening_count: usize = 0;
        if cursor == None() {
            match prefix {
                Some(common) => if remaining_turns == common.turns {
                    let old = common.layout;
                    return old { memo = match memo { Some(_) => memo, None() => old.memo }, rows = old.rows.extend(added.reverse()) };
                } else { () },
                None() => (),
            }
            remaining_turns = remaining_turns - 1;
            let turn = turns[remaining_turns]?.unwrap();
            input = turn.text.utf8;
            added = added.push(separator(turn));
            let remaining = needed - (saved.rows.length + added.length - 1);
            markdown = [];
            if turn.role == "assistant" || turn.role == "streaming" {
                match memo.filter(hit => hit.matches(desk.session, turn)) {
                    Some(hit) => { markdown = hit.index.entries; remaining_paragraphs = markdown.length; },
                    None() => if incremental && input.length > (if turn.role == "streaming" { 2048 } else { 512 }) {
                        let capacity = needed - (added.length + saved.rows.length);
                        indexing = Some(IndexJob { turn, width, capacity, colors, streamed = was_streaming && remaining_turns + 1 == turns.length, page = None(), started = false, ready = false, opening = [], index = md.Indexer.empty() });
                    } else { scanned = Some(md.Indexer.empty().advance(input, input.length).with_tables(input)); },
                }
            } else {
                match whole_body(turn, input, width, remaining) {
                    Some(all) => {
                        added = added.extend(all.reverse()).push(heading(turn, width, desk.utc_offset));
                        continue;
                    },
                    None() => (),
                }
            }
            cursor = Some(input.length);
        }
        let turn = turns[remaining_turns]?.unwrap();
        match indexing {
            Some(job) => {
                let opening = job.take_opening();
                if !opening.is_empty() {
                    added = added.extend(opening.reverse());
                    index_preview = opening.length;
                    break;
                }
                scanned = job.result();
                if scanned == None() { break; }
                prepared = job.formatted();
                indexing = None();
            },
            None() => (),
        }
        match scanned {
            Some(next) => {
                if index_preview > 0 {
                    // A single long line is handed to the wrap worker next.
                    // Its first visible rows already have exact source ranges.
                    if next.entries.length == 1 && incremental && input.length >= 2048 {
                        opening_count = index_preview;
                    } else {
                        saved = saved { rows = saved.rows.iter().skip(index_preview).collect() };
                    }
                    index_preview = 0;
                }
                markdown = next.entries;
                if input.length >= 1024 || turn.role == "streaming" {
                    memo = Some(MarkdownMemo { session = desk.session, turn = turn.id, text = turn.text, index = next, wrapped = None() });
                }
                remaining_paragraphs = markdown.length;
                match prepared {
                    Some(page) => {
                        added = added.extend(page.rows);
                        remaining_paragraphs = page.remaining;
                        if page.remaining == 0 {
                            cursor = None();
                            added = added.push(heading(turn, width, desk.utc_offset));
                            continue;
                        }
                        cursor = Some(page.end);
                    },
                    None() => (),
                }
                if opening_count == 0 && saved.rows.length + added.length >= needed { break; }
            },
            None() => (),
        }
        let end = cursor.unwrap();
        if remaining_paragraphs == 0 {
            paragraphs = paragraph_starts(input, end, 2048);
            remaining_paragraphs = paragraphs.length;
        }
        let item = remaining_paragraphs - 1;
        let entry = markdown.get(item);
        let start = match entry { Some(line) => line.at, None() => paragraphs[item]?.unwrap() };
        let paging = incremental && ((turn.role == "assistant" && input.length >= 1024) || (turn.role == "streaming" && input.length > 2048));
        match line_page {
            Some(job) => {
                match job.page() {
                    Some(page) => {
                        added = added.extend(page.rows);
                        remaining_paragraphs = page.remaining;
                        cursor = if page.remaining == 0 { None() } else { Some(page.end) };
                        if page.remaining == 0 { added = added.push(heading(turn, width, desk.utc_offset)); }
                        line_page = None();
                    },
                    None() => (),
                }
                break;
            },
            None() => (),
        }
        let occupied = saved.rows.length + added.length;
        if paging && entry != None() && ((end - start <= 256 && remaining_paragraphs >= 4
            && saved.rows.length >= 4 && needed >= occupied + 4) || (is_table(entry.unwrap()) && needed > occupied)) {
            line_page = Some(LinePageJob { started = false, result = None(),
                input = LinePageInput { turn, entries = markdown, remaining = remaining_paragraphs, end, width, colors,
                    capacity = std.math.min(needed - occupied, 10) } });
            break;
        }
        // Share a paint across short paragraphs. Check the next paragraph
        // before starting it so a long line gets its own input-loop slice.
        if paging && formatted_bytes > 0 && formatted_bytes + (end - start) > 256 { break; }
        if incremental && entry != None() && !is_table(entry.unwrap()) && end - start >= 2048 {
            let work = match large {
                Some(page) => page,
                None() => {
                    let stop = if input[end - 1]?.unwrap() == 13 { end - 1 } else { end };
                    let block = entry.unwrap();
                    let document = memo.unwrap();
                    let job = match document.wrapped.filter(hit => hit.width == width && hit.entry == block) {
                        Some(hit) => hit.job,
                        None() => paragraph_job(turn, block, stop, width, colors),
                    };
                    memo = Some(document { wrapped = Some(WrappedBlock { entry = block, width, job }) });
                    let opening = if opening_count == 0 && job.waiting() && job.available() == 0 {
                        opening_rows(turn, input, width, start, stop, block, needed - saved.rows.length - added.length, stop)
                    } else { [] };
                    added = added.extend(opening.reverse());
                    ParagraphPage { job, remaining = None(), preview = opening_count + opening.length, published = false }
                },
            };
            let count = match work.job.count() {
                Some(value) => value,
                None() => {
                    let available = work.job.available();
                    if !work.published && available > 0 {
                        let limit = std.math.min(available, needed - saved.rows.length - added.length);
                        added = added.extend(work.job.page(0, limit).reverse());
                        large = Some(work { preview = limit, published = true });
                    } else { large = Some(work); }
                    break;
                },
            };
            let last = work.remaining.unwrap_or(count);
            let take = std.math.min(last, std.math.min(4, needed - saved.rows.length - added.length));
            let first = last - take;
            added = added.extend(work.job.page(first, last).reverse());
            if first > 0 { large = Some(work { remaining = Some(first) }); break; }
            large = None();
        } else {
            let body = match entry {
                Some(line) => {
                    if openers.is_empty() && turn.role == "streaming" { openers = md.inline_openers(); }
                    markdown_rows(turn, line, end, width, input, markdown.get(item + 1), openers)
                },
                None() => body_rows(turn, start + 1, input[start, end)?.unwrap(), width),
            };
            added = added.extend(body.reverse());
        }
        remaining_paragraphs = item;
        cursor = if start == 0 { None() } else { Some(start - 1) };
        if start == 0 { added = added.push(heading(turn, width, desk.utc_offset)); }
        if paging {
            formatted_bytes = formatted_bytes + (end - start) + 1;
            if start == 0 || formatted_bytes >= 256 || added.length >= 4 { break; }
        }
    }
    return TranscriptRows { memo, index_preview, indexing, line_page, markdown, large, rows = added.reverse().extend(saved.rows), remaining_turns, cursor, paragraphs, remaining_paragraphs };
}

flow picker_view(input: Painter, desk: Desk, x: usize, top: usize, width: usize, height: usize) -> Painter {
    var painter = input;
    let colors = input.palette;
    let folder = desk.picker == Picker.Folder;
    let recovery = desk.picker == Picker.Recovery;
    let model = desk.picker == Picker.Models || desk.picker == Picker.ModelName;
    let custom = desk.picker == Picker.ModelName;
    let rename = desk.picker == Picker.Rename;
    let title = if rename { "Rename conversation" } else if desk.picker == Picker.Files { "Mention a project file" } else if model { "Choose model" } else if recovery { "Recover previous turn" } else if folder { "Open folder" }
        else if desk.picker == Picker.Projects { "Choose project" } else { "Choose session" };
    painter = painter.put(x, top, title, colors.ink, "49", true);
    let inset: usize = if recovery || model || desk.picker == Picker.Files { 6 } else { 2 };
    if model {
        painter = painter.put(x, top + 1, clipped(desk.service, width), colors.secondary);
        painter = painter.put(x, top + 2, clipped("Current: " + desk.model, width), colors.jade);
        painter = painter.put(x, top + 3, clipped("Changes this conversation. Finish live jobs before switching.", width), colors.secondary);
        if !custom {
            painter = folder_editor(painter, "Filter: " + desk.path, x, top + 4, width);
        }
    }
    if desk.picker == Picker.Files {
        painter = painter.put(x, top + 1, clipped(desk.directory, width), colors.secondary);
        painter = folder_editor(painter, "Filter: " + desk.path, x, top + 3, width);
        if desk.file_error != "" { painter = painter.put(x, top + 2, clipped(desk.file_error, width), colors.failed); }
        else if choices(desk).is_empty() { painter = painter.put(x, top + inset, "No matching files", colors.quiet); }
    }
    if recovery {
        painter = painter.put(x, top + 1, clipped("A previous request or command has no saved completion.", width), colors.secondary);
        painter = painter.put(x, top + 2, clipped("Inspect Activity /runs for unfinished tool work.", width), colors.secondary);
        painter = painter.put(x, top + 3, clipped("Enter closes this record. The outcome stays unknown.", width), colors.accent);
        painter = painter.put(x, top + 4, clipped("Your draft stays here. Enter again to send it later.", width), colors.secondary);
    }
    if folder || custom || rename {
        painter = painter.put(x, top + (if custom { 6 } else { 2 }), if rename { "Title" } else if custom { "Model ID" } else { "Folder path" }, colors.secondary);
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
            painter = painter.put(x, top + inset + index - first, fitted(line, width), colors.ink, surface, selected);
        }
    }
    painter = painter.put(x, top + height - 1, clipped(if recovery { "Enter close record   Esc cancel" }
        else if rename { "Enter save   Ctrl+U clear   Esc cancel" }
        else if custom { "Enter use ID   Esc cancel" }
        else if model { "↑↓ select   Enter switch   Esc cancel" }
        else if folder { "Enter open   Esc cancel" } else { "↑↓ select   Enter open   Esc cancel" }, width), colors.accent);
    return painter;
}

// Static terminal cells and their selection spans share a lifetime. A change
// to the transcript or editor can reuse both without measuring the rail again.
type ChromeKey = {
    project: string, demo: bool, session: string, title: string, sessions: Array<nomo.adapters.tui.workspace.Choice>,
    pane: Pane, size: Size, palette: Palette
};
public type ConversationChrome = { private key: ChromeKey, private header: Frame, private hint: string, frame: Frame };

impl ConversationChrome {
    // The mounted shell still contains the title, rail, and tabs. Only a
    // changed shortcut hint needs repainting before the transcript and editor.
    public flow mounted(self, old: ConversationChrome, base: Frame, height: usize) -> Option<Frame> {
        let size = self.key.size;
        if self.key != old.key || !base.surface.map(surface => surface.project == self.key.project
            && surface.session == self.key.session && surface.pane == Pane.Chat && surface.picker == Picker.Closed).unwrap_or(false)
            || !base.body.map(view => view.count > 0 && view.capacity == size.rows - 8 - height).unwrap_or(false) {
            return None();
        }
        let output = if self.hint == old.hint { "".utf8 } else {
            let clear = escape() + from_usize(size.rows) + ";" + from_usize(rail_width(size) + 3) + "H" + escape() + "0;49m" + escape() + "K";
            clear.utf8 + self.frame.ansi[self.header.ansi.length, self.frame.ansi.length)?.unwrap()
        };
        return Some(self.frame { ansi = output });
    }
}

flow conversation_header(state: Dashboard, desk: Desk, size: Size, palette: Palette, background: Option<Frame>) -> Frame {
    var painter = shell(state, desk, size, palette, background);
    let x = reading_left(size);
    let width = reading_width(size);
    let activity = desk.pane == Pane.Activity;
    let title = if activity { "Run activity" } else { desk.title };
    let (meta, meta_width) = measured_label(desk.session, width / 3);
    painter = painter.put(x, 3, clipped(title, width - meta_width - 5), palette.ink, "49", true);
    if !activity { painter = painter.put(x + width - meta_width - 4, 3, "✎", palette.quiet); }
    painter = painter.put(x + width - meta_width, 3, meta, palette.quiet);
    return painter.finish();
}

public flow conversation_chrome(state: Dashboard, desk: Desk, size: Size, palette: Palette,
    status: string, background: Option<Frame>, previous: Option<ConversationChrome> = None()) -> ConversationChrome {
    let key = ChromeKey { project = state.project, demo = state.demo, session = desk.session,
        title = desk.title, sessions = desk.sessions, pane = desk.pane, size, palette };
    let hint = if state.demo { "Tab switch view   Drag to copy" }
        else if std.text.starts_with(status, "INPUT REQUESTED") { "Enter answer   Drag to copy" }
        else if std.text.contains(status, "Thinking") { "Enter send   Esc stop   Drag to copy" }
        else { "Enter send   / commands   @ files   Drag to copy" };
    let header = match previous.filter(saved => saved.key == key) {
        Some(saved) => {
            if saved.hint == hint { return saved; }
            saved.header
        },
        None() => conversation_header(state, desk, size, palette, background),
    };
    let painter = Painter { palette, prefix = header.ansi, text = TextBuilder.new(), rows = header.layers[0]?.unwrap() };
    let frame = footer(painter, size, hint, if state.demo { "q quit" } else { "Ctrl+Q quit" }).finish();
    return ConversationChrome { key, header, hint, frame };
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
    transcript_cache: Option<TranscriptCache> = None(), completion: usize = 0, layout: ComposerLayout = ComposerLayout.empty(), background: Option<Frame> = None(), loading: bool = false, prepared: Option<Frame> = None(), mounted: Option<Frame> = None()
) -> Frame {
    if size.columns < 64 || size.rows < 18 {
        return compact(state, desk, size, "nomo", palette, background).background;
    }
    let x = reading_left(size);
    let width = reading_width(size);
    let activity = desk.pane == Pane.Activity;
    let surface = Some(Surface { project = state.project, session = desk.session, pane = desk.pane, picker = desk.picker });
    if desk.picker != Picker.Closed {
        let painter = picker_view(shell(state, desk, size, palette, background), desk, x, 5, width, size.rows - 6);
        let frame = painter.finish();
        return frame { surface };
    }
    let chrome = match prepared { Some(frame) => frame, None() => conversation_chrome(state, desk, size, palette, status, background).frame };
    var painter = Painter { palette, prefix = chrome.ansi, text = TextBuilder.new(), rows = chrome.layers[0]?.unwrap() };
    let top: usize = 5;
    let capacity = size.rows - top - 3 - layout.height;
    let rows = match transcript_cache {
        Some(cache) => cache.layout.rows,
        None() => if activity { activity_rows(lines, partial, width, capacity + scroll).rows }
            else { transcript(desk, if width > 94 { 94 } else { width }, capacity + scroll, palette).rows },
    };
    let max_scroll = if rows.len() > capacity { rows.len() - capacity } else { 0 };
    let offset = if scroll > max_scroll { max_scroll } else { scroll };
    let end = rows.len() - offset;
    let start = if end > capacity {
        end - capacity
    } else {
        0
    };
    let view = Viewport { turns = transcript_cache.map(cache => cache.turns).unwrap_or(desk.turns), paint = transcript_cache.map(cache => cache.paint), rows, start, count = end - start, capacity, x, activity, palette };
    if rows.is_empty() && !activity && desk.queued.is_empty() && desk.pending == "" {
        if loading {
            painter = painter.put(x, top + capacity - 1, "Loading conversation…", palette.quiet);
        } else {
            let intro = top + capacity / 3;
            painter = logo(painter, x + 2, intro - 2, "49");
            painter = painter.put(x + 2, intro + 1, clipped("What would you like to work on?", width - 2), palette.ink, "49", true);
        }
    }
    match transcript_cache {
        Some(cache) => {
            let output = match mounted {
                Some(base) => {
                    let (delta, _) = cache.viewport(size, scroll, palette, base, layout.height, false, true);
                    delta
                },
                None() => cache.painted_rows(start, end, x, view.top()),
            };
            painter.append_bytes(output);
        },
        None() => {
            for (index, row) in rows.iter().skip(start).take(end - start).enumerate() {
                match row.source {
                    Some(source) => {
                        var column = x;
                        for part in source.fragments(row.text) {
                            painter = painter.put(column, view.top() + index, part.text, md.color(part.ink, palette));
                            column = column + cell_width(part.text);
                        }
                    },
                    None() => { painter = painter.put(x + row.indent, view.top() + index, row.text, row_color(row, activity, palette), row_surface(row, palette), row.speaker); },
                }
            }
        },
    }
    painter = composer_guide(painter, desk, size, left, right, status, completion, layout.height);
    let label = if std.text.starts_with(status, "READY") && !desk.unresolved.is_empty() {
        "RECOVERY REQUIRED  ·  Ctrl+R"
    } else { status };
    painter = input_status(painter, desk, size, label, layout.height);
    painter = composer(painter, size, layout, placeholder(state.demo, left, right, status));
    let frame = painter.finish();
    return frame { surface, body = Some(view) };
}

// Coordinates here are painter cells (one based), shared by live and demo input.
public flow point(desk: Desk, size: Size, x: usize, y: usize, ready: bool, height: usize = 1, browsing: bool = false) -> (Desk, Action) {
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
        if y == 7 { return navigate(desk, KeyCode.Char('s'), true, ready, browsing); }
        if y == 8 { return navigate(desk, KeyCode.Char('n'), true, ready, browsing); }
        if y == size.rows - 2 { return navigate(desk, KeyCode.Char('l'), true, ready); }
        let count = size.rows - 13;
        let active = desk.sessions.iter().position(item => item.id == desk.session).unwrap_or(0);
        let first = if active >= count { active + 1 - count } else { 0 };
        if (ready || browsing) && y >= 10 && y < 10 + count {
            match desk.sessions.get(first + y - 10) {
                Some(item) => {
                    if item.id == desk.session && x >= rail - 3 { return navigate(desk, KeyCode.Function(2), false, ready, browsing); }
                    return (desk { picker = Picker.Closed, pane = Pane.Chat }, Action.Resume(item.id));
                },
                None() => (),
            }
        }
    } else if x >= reading_left(size) && x < reading_left(size) + reading_width(size) && desk.picker != Picker.Closed {
        if desk.picker == Picker.Folder || desk.picker == Picker.ModelName || desk.picker == Picker.Rename {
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
    } else if desk.pane == Pane.Chat && desk.picker == Picker.Closed && y == 3 && x >= reading_left(size) && x < reading_left(size) + reading_width(size) {
        return navigate(desk, KeyCode.Function(2), false, ready, browsing);
    } else if desk.pane == Pane.Chat && desk.picker == Picker.Closed && y == size.rows - 2 - height
        && x >= reading_left(size) + reading_width(size) - model_width(size) && x < reading_left(size) + reading_width(size) {
        return navigate(desk, KeyCode.Char('p'), true, ready, browsing);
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
        let focus = state.nodes.iter().position(item => item.id == scene.selected).unwrap_or(0);
        let first = if focus >= capacity { focus + 1 - capacity } else { 0 };
        if x >= left && x < split && y >= 6 && y < 6 + capacity * 2 {
            return state.nodes.get(first + (y - 6) / 2).map(item => item.id);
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

flow input_status(input: Painter, desk: Desk, size: Size, status: string, height: usize, draw_model: bool = true) -> Painter {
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
    let y = size.rows - 2 - height;
    let surface = if answering { "49" } else { palette.panel };
    painter = painter.put(x, y, "", color, surface, false, width - control);
    painter = painter.put(x, y, clipped(caption, width - control), color, surface);
    if draw_model && control > 0 {
        let hint = if control >= 29 { " ▾ Ctrl+P" } else { " ▾" };
        painter = painter.put(x + width - control, size.rows - 2 - height,
            " Model " + fitted(desk.model, control - 7 - (if control >= 29 { 9 } else { 2 })) + hint, palette.accent, palette.selected);
    }
    return painter;
}

public flow turn_phase(size: Size, phase: string, palette: Palette) -> Frame {
    if size.columns < 64 || size.rows < 18 { return Frame.empty(); }
    let painter = Painter { palette, prefix = "".utf8, text = TextBuilder.new(), rows = [] };
    let width = reading_width(size);
    let label = clipped(phase, width);
    return painter.put(reading_left(size), 4, label, palette.accent, "49", false, width - display_width(label).unwrap()).finish();
}

public flow progress(desk: Desk, size: Size, status: string, palette: Palette, height: usize = 1) -> Frame {
    if size.columns < 64 || size.rows < 18 { return Frame.empty(); }
    let painter = Painter { palette, prefix = "".utf8, text = TextBuilder.new(), rows = [] };
    return input_status(painter, desk, size, status, height, false).finish();
}

public flow sidebar_progress(desk: Desk, size: Size, tick: usize, palette: Palette) -> Frame {
    if size.columns < 64 || size.rows < 18 { return Frame.empty(); }
    let rail = rail_width(size);
    let count = size.rows - 13;
    let active = desk.sessions.iter().position(item => item.id == desk.session).unwrap_or(0);
    let first = if active >= count { active + 1 - count } else { 0 };
    let frames = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];
    var painter = Painter { palette, prefix = "".utf8, text = TextBuilder.new(), rows = [] };
    for (index, item) in desk.sessions.iter().enumerate().skip(first).take(count) {
        let chosen = item.id == desk.session;
        let glyph = if desk.running.iter().any(id => id == item.id) { frames.get(tick % frames.len()).unwrap() } else { " " };
        painter = painter.put(rail - 5, 10 + index - first, glyph, palette.accent, if chosen { palette.selected } else { palette.panel });
    }
    return painter.finish();
}

flow composer_guide(input: Painter, desk: Desk, size: Size, left: string, right: string, status: string, selection: usize, height: usize) -> Painter {
    var painter = input;
    let x = reading_left(size);
    let width = reading_width(size);
    let matches = if std.text.starts_with(status, "READY") { nomo.adapters.tui.workspace.completions(left, right) } else { [] };
    if matches.is_empty() && !desk.queued.is_empty() {
        let verb = if desk.queue_paused { "Held" } else { "Queued" };
        let first = plain(replace(desk.queued.get(0).unwrap(), "\n", " "));
        painter = painter.put(x, size.rows - 3 - height, fitted(verb + " " + from_usize(desk.queued.len()) + "   ↑ edit   " + first, width),
            painter.palette.accent, painter.palette.panel);
    } else if matches.is_empty() {
        painter = painter.horizontal(x, size.rows - 3 - height, width, painter.palette.rule);
    } else {
        let index = selection % matches.len();
        let name = matches.get(index).unwrap();
        let count = from_usize(index + 1) + "/" + from_usize(matches.len());
        painter = painter.put(x, size.rows - 3 - height, fitted("› " + name + "   " + count + "   ↑↓ choose   Tab complete", width),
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
public type ComposerLayout = { rows: Array<string>, height: usize, first: usize, selected: bool, caret: Point };

impl ComposerLayout {
    public flow empty() -> ComposerLayout {
        return ComposerLayout { rows = [""], height = 1, first = 0, selected = false, caret = Point { x = 0, y = 0 } };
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
        let prefix = draft_rows(line, width);
        let active = if tail == "" { prefix } else { draft_rows(line + tail, width) };
        let last = prefix.len() - 1;
        let column = display_width(prefix.get(last).unwrap()).unwrap();
        // A wide next glyph can wrap even when the preceding row has one cell left.
        let wrapped = last + 1 < active.len() && column == display_width(active.get(last).unwrap()).unwrap();
        let caret = if wrapped { Point { x = 0, y = rows.len() + last + 1 } }
            else { Point { x = column, y = rows.len() + last } };
        rows = rows.extend(active);
        if after != "" || tail != right {
            for part in std.text.split_iter(after, "\n") { rows = rows.extend(draft_rows(part, width)); }
        }
        let height = std.math.min(rows.len(), std.math.min(8, size.rows / 3));
        return ComposerLayout { rows, height, caret, selected = false, first = if caret.y >= height { caret.y + 1 - height } else { 0 } };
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
    // Mouse positions use the same text columns as the renderer. Tabs and wide glyphs stay indivisible.
    flow byte_at(self, size: Size, point: Point, end_edge: bool, printable_ascii: bool) -> usize {
        let width = reading_width(size) - 3;
        let first_column = reading_left(size) + 3;
        let wanted_row = self.layout.first + point.y - (size.rows - 1 - self.layout.height);
        let wanted_column = if point.x < first_column { 0 } else { point.x - first_column };
        if printable_ascii {
            let position = wanted_row * width + std.math.min(wanted_column, width);
            return std.math.min(position, self.left.length + self.right.length);
        }
        var byte: usize = 0;
        var row: usize = 0;
        var column: usize = 0;
        var logical_column: usize = 0;
        for glyph in std.text.unicode.graphemes(self.left + self.right) {
            let next = byte + glyph.length;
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
        painter = painter.put(x, top + i, prefix, painter.palette.accent, painter.palette.panel);
        let value = if placeholder != "" { clipped(placeholder, width) } else { row };
        let cells = display_width(value).unwrap();
        let surface = if layout.selected { painter.palette.selected } else { painter.palette.panel };
        painter = painter.put(x + 3, top + i, value, painter.palette.ink, surface, false, width - cells + 1);
    }
    return painter;
}

// Restored after every painted layer, including selection overlays. The terminal
// animates the insertion bar itself while the application sleeps.
public flow input_cursor(desk: Desk, size: Size, layout: ComposerLayout, editing: bool) -> bytes {
    if !editing || size.columns < 64 || size.rows < 18 || desk.pane == Pane.Graph || desk.picker != Picker.Closed
        || layout.caret.y < layout.first || layout.caret.y >= layout.first + layout.height {
        return "\u{1b}[?25l".utf8;
    }
    let y = size.rows - 1 - layout.height + (layout.caret.y - layout.first);
    let x = reading_left(size) + 3 + layout.caret.x;
    return ("\u{1b}[" + std.text.from_usize(y) + ";" + std.text.from_usize(x) + "H\u{1b}[?25h").utf8;
}

flow placeholder(demo: bool, left: string, right: string, status: string) -> string {
    if demo { return "./gui/run PATH  ·  open a live workspace"; }
    if left != "" || right != "" { return ""; }
    if std.text.starts_with(status, "INPUT REQUESTED") { return " Your answer…"; }
    if std.text.starts_with(status, "READY") { return " Message Nomo…"; }
    return "";
}

public flow editor(
    desk: Desk, size: Size, left: string, right: string, status: string, palette: Palette, completion: usize = 0, clear_guide: bool = false, layout: ComposerLayout = ComposerLayout.empty()
) -> Frame {
    if size.columns < 64 || size.rows < 18 {
        return Frame.empty();
    }
    var painter = Painter { palette, prefix = "".utf8, text = TextBuilder.new(), rows = [] };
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
    painter = painter.put(x, y, fitted(path + "▏", width),
        input.palette.ink, input.palette.selected);
    return painter;
}
