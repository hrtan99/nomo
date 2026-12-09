module nomo.adapters.tui.render.canvas;

import nomo.adapters.tui.render.theme.Palette;
import nomo.adapters.tui.core.ports.Pane;
import nomo.adapters.tui.core.ports.Picker;
import std.text.TextBuilder;
import std.text.chars;
import std.text.display_width;
import std.text.expand_tabs;
import std.text.from_usize;

public type Size = {
    columns: usize,
    rows: usize
};

public type Point = {
    x: usize,
    y: usize
};

public type Span = { x: usize, text: string, style: string, erased: usize };

public alias ScreenRows = Array<Array<Span>>;
// The byte offsets run backwards from the end of the painted transcript.

public type PaintedRows = { data: bytes, offsets: Array<usize> };

impl PaintedRows {
    public flow slice(self, from: usize, until: usize) -> bytes {
        let count = self.offsets.length - 1;
        let start = self.data.length - self.offsets[count - from]?.unwrap();
        let end = self.data.length - self.offsets[count - until]?.unwrap();
        return self.data[start, end)?.unwrap();
    }

    public flow matching_rows(self, start: usize, previous: PaintedRows, other: usize, count: usize, backwards: bool = false) -> usize {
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

// A surface supplies only the touched rows. It owns content/style interpretation;
// Canvas owns geometry and the neutral source coordinates used by selection.
public type SourceSlice = { document: usize, raw: string, first: usize, last: usize };
impl SourceSlice {
    public flow text(self) -> string { return std.text.get_byte_slice(self.raw, [self.first, self.last)).unwrap(); }
}

public spec TextRows {
    flow id(self, index: usize) -> RowId ![];
    flow matches(self, index: usize, text: string) -> bool ![];
    flow columns(self, index: usize, x: usize) -> (usize, usize) ![];
    flow mapped_text(self, index: usize) -> Option<string> ![];
    flow source(self, index: usize, a: usize, b: usize) -> Option<SourceSlice> ![];
    flow spans(self, index: usize, x: usize) -> Array<Span> ![];
}

public type Viewport = {
    source: ? ~ TextRows,
    paint: Option<PaintedRows>,
    start: usize,
    count: usize,
    capacity: usize,
    x: usize,
    align_bottom: bool
};
impl Viewport {
    public flow top(self) -> usize { return if self.align_bottom { 5 + self.capacity - self.count } else { 5 }; }
}

public type RowId = { turn: usize, paragraph: usize, line: usize };

public type Surface = { project: string, session: string, pane: Pane, picker: Picker };

public type Frame = { surface: Option<Surface>, ansi: bytes, layers: Array<ScreenRows>, body: Option<Viewport> };

impl Frame {
    public flow empty() -> Frame { return Frame { surface = None(), ansi = "".utf8, layers = [], body = None() }; }

    public flow over(self, next: Frame) -> Frame {
        if next.layers.is_empty() { return self; }
        return self { ansi = self.ansi + next.ansi, layers = self.layers.extend(next.layers) };
    }

    // Selection needs the visible spans, without concatenating the terminal output.
    public flow with_layers(self, overlay: Frame, status: Frame) -> Frame {
        return self { layers = self.layers.extend(overlay.layers).extend(status.layers) };
    }

    public flow row_id(self, x: usize, y: usize) -> Option<RowId> {
        let view = match self.body { Some(value) => value, None() => { return None(); } };
        let top = view.top();
        if x < view.x || y < top || y - top >= view.count { return None(); }
        return Some(view.source.id(view.start + y - top));
    }

    // Terminal columns of the source text, excluding alignment and bubble padding.
    public flow text_columns(self, right: usize, y: usize) -> Option<(usize, usize)> {
        let view = match self.body { Some(value) => value, None() => { return None(); } };
        if !view.align_bottom || right < view.x || view.count == 0 || y < 5 || y - 5 >= view.capacity { return None(); }
        let top = view.top();
        if y < top || y - top >= view.count { return Some((view.x, view.x)); }
        return Some(view.source.columns(view.start + y - top, view.x));
    }

    // Markdown fragments only style this row. Hit testing can read its already
    // projected text directly until a shrinking selection needs the styles back.
    public flow mapped_text(self, left: usize, y: usize) -> Option<string> {
        let view = match self.body { Some(value) => value, None() => { return None(); } };
        let top = view.top();
        if left != view.x || y < top || y - top >= view.count { return None(); }
        return view.source.mapped_text(view.start + y - top);
    }

    public flow source_slice(self, left: usize, y: usize, a: usize, b: usize) -> Option<SourceSlice> {
        let view = match self.body { Some(value) => value, None() => { return None(); } };
        let top = view.top();
        if left != view.x || y < top || y - top >= view.count { return None(); }
        return view.source.source(view.start + y - top, a, b);
    }

    public flow visible_y(self, id: RowId, text: string) -> Option<usize> {
        let view = match self.body { Some(value) => value, None() => { return None(); } };
        var low = view.start;
        var high = low + view.count;
        while low < high {
            let mid = low + (high - low) / 2;
            let key = view.source.id(mid);
            if key == id { return if view.source.matches(mid, text) { Some(view.top() + mid - view.start) } else { None() }; }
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
            spans = spans.retain(span => span.x < view.x).extend(view.source.spans(view.start + y - top, view.x));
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

public flow escape() -> string {
    return "\u{1b}[";
}

// Text from the application is content, never terminal control sequences.

public flow printable(scalar: char) -> bool {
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

public flow plain(text: string) -> string {
    if !has_terminal_control(text) { return text; }
    let clean = string { scalars = chars(text).filter(printable).collect() };
    return if std.text.contains(clean, "\t") { expand_tabs(clean, 4).unwrap() } else { clean };
}

public flow measured_label(text: string, columns: usize) -> (string, usize) {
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

public flow cell_width(text: string) -> usize {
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

public flow fill_text(width: usize, glyph: char) -> string {
    return string { scalars = Array.repeat(width, glyph) };
}

public flow fitted(text: string, width: usize) -> string {
    let (value, cells) = measured_label(text, width);
    return value + fill_text(width - cells, ' ');
}

public flow key(at: Point) -> string {
    return from_usize(at.x) + ":" + from_usize(at.y);
}

public type Painter = {
    palette: Palette,
    prefix: bytes, text: TextBuilder,
    rows: ScreenRows
};

impl Painter {
    public flow finish(self) -> Frame {
        return Frame { surface = None(), ansi = self.prefix + self.text.build().utf8, layers = [self.rows], body = None() };
    }

    public flow append_bytes(var self, data: bytes) -> unit {
        self = self { prefix = self.prefix + self.text.build().utf8 + data, text = TextBuilder.new() };
    }

    public flow append(var self, value: string) -> unit {
        var text = self.text;
        text.append(value);
        self = self {
            text
        };
    }

    public flow put(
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

    public flow fill(self, x: usize, y: usize, width: usize, height: usize, surface: string) -> Painter {
        var painter = self;
        let line = fill_text(width, ' ');
        var row: usize = 0;
        while row < height {
            painter = painter.put(x, y + row, line, self.palette.ink, surface);
            row = row + 1;
        }
        return painter;
    }

    public flow horizontal(self, x: usize, y: usize, width: usize, color: string) -> Painter {
        return self.put(x, y, fill_text(width, '─'), color);
    }

    public flow vertical(self, x: usize, y: usize, height: usize, color: string) -> Painter {
        var painter = self;
        var row: usize = 0;
        while row < height {
            painter = painter.put(x, y + row, "│", color);
            row = row + 1;
        }
        return painter;
    }
}

public flow rail_width(size: Size) -> usize {
    return if size.columns >= 100 { 28 } else { 19 };
}

public flow reading_left(size: Size) -> usize {
    let edge = rail_width(size) + 3;
    let available = size.columns - edge;
    return edge + (if available > 100 { (available - 100) / 2 } else { 0 });
}

public flow reading_width(size: Size) -> usize {
    let available = size.columns - reading_left(size);
    return if available > 100 { 100 } else { available };
}

public flow rail_label(input: Painter, rail: usize, y: usize, label: string, key: string) -> Painter {
    var painter = input;
    let colors = painter.palette;
    painter = painter.put(3, y, label, colors.secondary, colors.panel, true);
    painter = painter.put(rail - key.length - 1, y, key, colors.quiet, colors.panel);
    return painter;
}

public flow tab(input: Painter, x: usize, label: string, active: bool) -> Painter {
    var painter = input;
    let colors = painter.palette;
    painter = painter.put(x, 1, label, if active { colors.accent } else { colors.secondary },
        if active { colors.selected } else { "49" }, active);
    if active { painter = painter.put(x, 2, fill_text(label.length, '━'), colors.accent); }
    return painter;
}

public flow logo(input: Painter, x: usize, y: usize, surface: string) -> Painter {
    var painter = input;
    painter = painter.put(x, y, "▛▀▜", painter.palette.brand, surface);
    painter = painter.put(x, y + 1, "▙ ▟", painter.palette.brand, surface);
    return painter;
}

public flow footer(input: Painter, size: Size, hint: string, exit_key: string) -> Painter {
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

// A worker can prepare a styled strip alongside its selectable row. Only the
// terminal owner writes the bytes. A theme change invalidates the saved ink.
