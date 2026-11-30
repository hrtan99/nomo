module nomo.adapters.tui.selection;

import nomo.adapters.tui.view.{DraftSlice, DraftSurface, Frame, Point, RowId, Screen, Size, Surface};
import std.collections.Map;
import std.terminal.{KeyCode, KeyKind, KeyModifier, MouseButton, MouseEvent, MouseKind, TerminalEvent, TerminalSession};
import std.text.{ColumnBias, TextBuilder, column_to_byte, display_width, from_usize, get_byte_slice, pad_end};

flow ordered(a: Point, b: Point) -> bool {
    return a.y < b.y || (a.y == b.y && a.x <= b.x);
}

flow smaller(a: usize, b: usize) -> usize {
    return if a < b { a } else { b };
}

flow larger(a: usize, b: usize) -> usize {
    return if a > b { a } else { b };
}

flow cursor(x: usize, y: usize) -> string {
    return "\u{1b}[" + from_usize(y) + ";" + from_usize(x) + "H";
}

// When a pane boundary cuts through a wide glyph, keep its physical columns
// as spaces. Following text must stay at its original screen position.
flow cells(text: string, start: usize, stop: usize) -> string {
    if start == stop { return ""; }
    let a = column_to_byte(text, start, ColumnBias.After).unwrap();
    let b = column_to_byte(text, stop, ColumnBias.Before).unwrap();
    if a > b { return pad_end("", stop - start, ' '); }
    let first = display_width(get_byte_slice(text, [0, a)).unwrap()).unwrap();
    let last = display_width(get_byte_slice(text, [0, b)).unwrap()).unwrap();
    return pad_end("", first - start, ' ') + get_byte_slice(text, [a, b)).unwrap() + pad_end("", stop - last, ' ');
}

type CellEdge = { byte_start: usize, byte_end: usize, column: usize };
type Row = { text: string, width: usize, ascii: bool, boundaries: Array<CellEdge>, tail: CellEdge, restore: string };

impl Row {
    flow boundary(self, column: usize) -> CellEdge {
        if self.ascii { return CellEdge { byte_start = column, byte_end = column, column }; }
        return self.boundaries.get(column).unwrap_or(self.tail);
    }

    // Extend the cell-to-byte index only as far as the pointer has visited.
    flow through(self, column: usize) -> Row {
        if self.ascii || self.boundaries.len() > column || self.tail.byte_end == self.text.length { return self; }
        var columns = self.boundaries;
        var edge = self.tail;
        let offset = edge.byte_end;
        let remaining = get_byte_slice(self.text, [offset, self.text.length)).unwrap();
        for (at, glyph) in std.text.unicode.grapheme_indices(remaining) {
            let width = display_width(glyph).unwrap();
            let index = offset + at;
            let end = index + glyph.length;
            if width == 0 {
                edge = edge { byte_end = end };
            } else {
                columns = columns.push(edge);
                if width == 2 { columns = columns.push(CellEdge { byte_start = index, byte_end = end, column = edge.column }); }
                edge = CellEdge { byte_start = end, byte_end = end, column = edge.column + width };
                if edge.column > column { break; }
            }
        }
        return self { boundaries = columns, tail = edge };
    }

    // Only touched rows are materialized. Most conversation rows have a single
    // span in this panel, so their text can be used directly.
    flow read(frame: Frame, y: usize, left: usize, right: usize) -> Row {
        var text = "";
        var width: usize = 0;
        var restore = TextBuilder.new();
        for span in frame.spans(y) {
            if span.x > right { continue; }
            // A rendered span occupies at most one column per UTF-8 byte.
            if span.x + span.text.length + span.erased <= left { continue; }
            let ascii = std.text.is_ascii(span.text);
            let columns = if ascii { span.text.length } else { display_width(span.text).unwrap() };
            let span_end = span.x + columns + span.erased;
            if span_end <= left || span_end == span.x { continue; }
            let x = larger(span.x, left);
            let end = smaller(right + 1, span_end);
            let text_end = smaller(end, span.x + columns);
            let printed = if x == span.x && text_end == span.x + columns { span.text }
                else if x >= text_end { "" } else { cells(span.text, x - span.x, text_end - span.x) };
            let erased = end - larger(x, text_end);
            restore.append(cursor(x, y) + span.style + printed + (if erased > 0 { "\u{1b}[" + from_usize(erased) + "X" } else { "" }));
            let part = if erased > 0 { printed + pad_end("", erased, ' ') } else { printed };
            let start = x - left;
            if start >= width {
                text = text + (if start > width { pad_end("", start - width, ' ') } else { "" }) + part;
            } else {
                text = cells(text, 0, start) + part + cells(text, smaller(width, end - left), width);
            }
            width = larger(width, end - left);
        }
        return Row { text, width, ascii = std.text.is_ascii(text), boundaries = [],
            tail = CellEdge { byte_start = 0, byte_end = 0, column = 0 }, restore = restore.build() };
    }
}

public flow clipboard(text: string) -> bytes {
    let alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/".utf8;
    let data = text.utf8;
    var encoded = std.bytes.BytesBuilder.new();
    encoded.append("\u{1b}]52;;".utf8);
    var i: usize = 0;
    while i < data.length {
        let a = data.get(i).unwrap();
        let b = data.get(i + 1).unwrap_or(0);
        let c = data.get(i + 2).unwrap_or(0);
        encoded.append(bytes { data = [
            alphabet.get(a / 4).unwrap(), alphabet.get(a % 4 * 16 + b / 16).unwrap(),
            if i + 1 < data.length { alphabet.get(b % 16 * 4 + c / 64).unwrap() } else { 61 },
            if i + 2 < data.length { alphabet.get(c % 64).unwrap() } else { 61 },
        ] });
        i = i + 3;
    }
    encoded.append("\u{1b}\\".utf8);
    return encoded.build();
}

type Pointer = {
    private anchor: Option<Point>,
    private end: Point,
    private frame: Option<Frame>,
    private painted: Option<Point>,
    private lines: Map<usize, Row>,
    private left: usize,
    private right: usize,
    private draft: bool,
};

impl Pointer {
    flow idle() -> Pointer {
        return Pointer { anchor = None(), end = Point { x = 0, y = 0 }, frame = None(), painted = None(), lines = Map.new(), left = 1, right = 1, draft = false };
    }

    flow dragging(self) -> bool {
        return self.frame != None();
    }

    flow interrupted(self, event: TerminalEvent) -> bool {
        if self.anchor == None() { return false; }
        return match event {
            TerminalEvent.Mouse(mouse) => match mouse.kind { MouseKind.Scroll { columns, rows } => true, _ => false },
            TerminalEvent.Key(_) => true,
            TerminalEvent.Resize(_) => true,
            TerminalEvent.Focus(false) => true,
            TerminalEvent.Paste(_) => true,
            _ => false,
        };
    }

    flow needs_frame(self, event: MouseEvent) -> bool {
        return self.anchor != None() && !self.dragging() && (event.kind == MouseKind.Drag || event.kind == MouseKind.Up)
            && (self.end.x != event.column + 1 || self.end.y != event.row + 1);
    }

    flow interval(self, end: Point, y: usize) -> (usize, usize) {
        let anchor = self.anchor.unwrap();
        let forward = ordered(anchor, end);
        let first = if forward { anchor } else { end };
        let last = if forward { end } else { anchor };
        if y < first.y || y > last.y { return (0, 0); }
        let start = if y == first.y { larger(self.left, first.x) } else { self.left };
        // Draft coordinates denote insertion points. The last point is the
        // boundary immediately after the selected text in either direction.
        let stop = if y == last.y { smaller(self.right + 1, if self.draft { last.x } else { last.x + 1 }) } else { self.right + 1 };
        if start >= stop { return (0, 0); }
        return (start - self.left, stop - self.left);
    }

    flow row(self, y: usize) -> Row {
        return match self.lines.get(y) {
            Some(row) => row,
            None() => Row.read(self.frame.unwrap(), y, self.left, self.right),
        };
    }

    flow paint(self, terminal: TerminalSession) -> Pointer {
        if !self.dragging() || self.painted == Some(self.end) { return self; }
        var next = self;
        let previous = self.painted.unwrap_or(self.anchor.unwrap());
        var y = smaller(previous.y, self.end.y);
        var output = TextBuilder.new();
        while y <= larger(previous.y, self.end.y) {
            let (old_start, old_stop) = if self.painted != None() { self.interval(previous, y) } else { (0, 0) };
            let (start, stop) = self.interval(self.end, y);
            if start != old_start || stop != old_stop {
                let source = next.row(y);
                let row = source.through(smaller(source.width, stop));
                next = next { lines = next.lines.insert(y, row) };
                let shrank = old_stop > old_start && (start > old_start || stop < old_stop);
                if shrank && row.width > 0 {
                    output.append(cursor(self.left, y) + "\u{1b}[0m\u{1b}[" + from_usize(row.width) + "X" + row.restore);
                }
                let from = if !shrank && old_stop > old_start && start == old_start { old_stop } else { start };
                let until = smaller(row.width, if !shrank && old_stop > old_start && start < old_start { old_start } else { stop });
                if from < until {
                    let first = row.boundary(from);
                    let last = row.boundary(until);
                    output.append(cursor(self.left + first.column, y) + "\u{1b}[0;7m"
                        + get_byte_slice(row.text, [first.byte_start, last.byte_end)).unwrap() + "\u{1b}[0m");
                }
            }
            y = y + 1;
        }
        if !output.is_empty() {
            std.terminal.write(terminal, output.build().utf8);
            std.terminal.flush(terminal);
        }
        return next { painted = Some(self.end) };
    }

    flow finish(self) -> (string, Array<Mark>) {
        var marks: Array<Mark> = [];
        let frame = self.frame.unwrap();
        let anchor = self.anchor.unwrap();
        var y = smaller(anchor.y, self.end.y);
        let last = larger(anchor.y, self.end.y);
        var output = TextBuilder.new();
        while y <= last {
            let (start, stop) = self.interval(self.end, y);
            let source = self.row(y);
            let row = source.through(smaller(source.width, stop));
            if start < stop && start < row.width {
                let first = row.boundary(start);
                let a = first.byte_start;
                let b = row.boundary(smaller(stop, row.width)).byte_end;
                let part = get_byte_slice(row.text, [a, b)).unwrap();
                marks = marks.push(Mark { id = frame.row_id(self.left, y), y, x = self.left + first.column,
                    left = self.left, right = self.right, original = row.text, text = part });
                output.append(if y == last { part } else { std.text.trim_end(part) });
            }
            if y < last { output.append("\n"); }
            y = y + 1;
        }
        return (output.build(), marks);
    }
}

type Mark = {
    id: Option<RowId>, y: usize, x: usize, left: usize, right: usize,
    original: string, text: string,
};

type Range = { text: string, draft: Option<DraftSlice>, surface: Option<Surface>, marks: Array<Mark> };

impl Range {
    flow overlay(self, frame: Frame, erase: bool) -> bytes {
        if self.surface != frame.surface { return "".utf8; }
        var output = TextBuilder.new();
        for mark in self.marks {
            let projected = match mark.id { Some(id) => frame.visible_y(id, mark.original), None() => Some(mark.y) };
            if projected == None() { continue; }
            let y = projected.unwrap();
            if erase || mark.id == None() {
                let row = Row.read(frame, y, mark.left, mark.right);
                if row.text != mark.original { continue; }
                if erase {
                    output.append(cursor(mark.left, y) + "\u{1b}[0m\u{1b}[" + from_usize(row.width) + "X" + row.restore + "\u{1b}[0m");
                    continue;
                }
            }
            output.append(cursor(mark.x, y) + "\u{1b}[0;7m" + mark.text + "\u{1b}[0m");
        }
        return output.build().utf8;
    }
}

flow left_drag(event: TerminalEvent) -> bool {
    return match event {
        TerminalEvent.Mouse(mouse) => mouse.kind == std.terminal.MouseKind.Drag
            && (mouse.button == Some(std.terminal.MouseButton.Left) || mouse.button == None()),
        _ => false,
    };
}

// Once the gesture is established, only the final endpoint in a frame matters.
// Press, release, wheel, and other input always keep their place in the queue.
flow superseded_drag(event: TerminalEvent, following: Option<TerminalEvent>) -> bool {
    return left_drag(event) && match following { Some(next) => left_drag(next), None() => false };
}

flow native_mode(active: bool, event: TerminalEvent, redo: bool) -> (bool, bool) {
    return match event {
        TerminalEvent.Key(key) => {
            let ctrl = key.modifiers.contains(KeyModifier.Ctrl);
            if key.kind == KeyKind.Release { (active, active) }
            else if ctrl && key.code == KeyCode.Char('g') { (!active, true) }
            else if ctrl && key.code == KeyCode.Char('y') && (active || !redo) { (!active, true) }
            else if active && key.code == KeyCode.Escape { (false, true) }
            else if ctrl && (key.code == KeyCode.Char('c') || key.code == KeyCode.Char('q')) { (false, false) }
            else { (active, active) }
        },
        TerminalEvent.Resize(_) => (false, false),
        TerminalEvent.Paste(_) => (false, false),
        _ => (active, active),
    };
}

public type Selection = { private pointer: Pointer, private retained: Option<Range>, private native: bool };
public type SelectionInput = { state: Selection, consumed: bool, click: bool, redraw: bool, cut: Option<DraftSlice> };

impl Selection {
    public flow empty() -> Selection {
        return Selection { pointer = Pointer.idle(), retained = None(), native = false };
    }

    // Like xterm.js, releasing the mouse ends tracking but keeps the selection.
    public flow input(self, terminal: TerminalSession, event: TerminalEvent, following: Option<TerminalEvent>,
        size: Size, screen: Screen, redo: bool = false, draft: Option<DraftSurface> = None()) -> SelectionInput {
        let (native, consumed) = native_mode(self.native, event, redo);
        var result = SelectionInput { state = self, consumed, click = false, redraw = false, cut = None() };
        if native != self.native {
            if native && self.retained != None() {
                std.terminal.write(terminal, self.retained.unwrap().overlay(screen.snapshot(), true));
            }
            nomo.adapters.tui.terminal.mouse(terminal, !native);
            if native {
                let hint = "Select text: drag, then copy. Esc to return";
                let visible = get_byte_slice(hint, [0, smaller(hint.length, size.columns))).unwrap();
                std.terminal.write(terminal, (cursor(1, size.rows) + "\u{1b}[0m\u{1b}[2K" + visible).utf8);
            }
            std.terminal.flush(terminal);
            let empty = Selection.empty();
            return result { state = empty { native }, redraw = !native };
        }
        if consumed { return result; }
        if self.retained != None() && self.retained.unwrap().surface == screen.base.surface {
            let range = self.retained.unwrap();
            match event {
                TerminalEvent.Key(key) => {
                    let edit_key = key.kind != KeyKind.Release
                        && (key.modifiers.contains(KeyModifier.Ctrl) || key.modifiers.contains(KeyModifier.Super));
                    if edit_key && (key.code == KeyCode.Char('c') || key.code == KeyCode.Char('C')) {
                        std.terminal.write(terminal, clipboard(range.text));
                        return result { consumed = true };
                    }
                    if edit_key && (key.code == KeyCode.Char('x') || key.code == KeyCode.Char('X')) {
                        if range.draft == None() { return result { consumed = true }; }
                        return result { consumed = true, cut = range.draft, state = Selection.empty() };
                    }
                },
                _ => (),
            }
        }
        if self.pointer.dragging() && superseded_drag(event, following) {
            return result { consumed = true };
        }
        let press = match event {
            TerminalEvent.Mouse(mouse) => mouse.kind == MouseKind.Down && mouse.button == Some(MouseButton.Left),
            _ => false,
        };
        let clears = match event {
            TerminalEvent.Key(key) => key.kind != KeyKind.Release && key.code != KeyCode.PageUp && key.code != KeyCode.PageDown,
            TerminalEvent.Resize(_) => true,
            TerminalEvent.Paste(_) => true,
            _ => press,
        };
        if clears && self.retained != None() {
            if press {
                std.terminal.write(terminal, self.retained.unwrap().overlay(screen.snapshot(), true));
            }
            let escape = match event { TerminalEvent.Key(key) => key.code == KeyCode.Escape, _ => false };
            result = result { state = Selection.empty(), consumed = escape, redraw = !press };
        }
        if self.pointer.interrupted(event) {
            return result { state = Selection.empty(), redraw = self.pointer.dragging() || result.redraw };
        }
        let mouse = match event { TerminalEvent.Mouse(value) => value, _ => { return result; } };
        let at = Point { x = smaller(size.columns, mouse.column + 1), y = smaller(size.rows, mouse.row + 1) };
        var pointer = self.pointer;
        if press {
            pointer = Pointer.idle();
            let in_draft = match draft { Some(editor) => editor.layout.contains(size, at.x, at.y), None() => false };
            let next = pointer { anchor = Some(at), end = at, draft = in_draft };
            return result { state = self { pointer = next, retained = None() } };
        }
        if pointer.anchor == None() || (mouse.kind != MouseKind.Drag && mouse.kind != MouseKind.Up)
            || (mouse.button != None() && mouse.button != Some(MouseButton.Left)) { return result; }
        if pointer.needs_frame(mouse) {
            let (left, right) = screen.panel_columns(pointer.anchor.unwrap(), size);
            pointer = pointer { frame = Some(screen.snapshot()), left, right };
        }
        pointer = pointer { end = at };
        if mouse.kind == MouseKind.Drag { return result { state = self { pointer } }; }
        if !pointer.dragging() {
            return result { state = Selection.empty(), click = pointer.anchor == Some(at) };
        }
        let anchor = pointer.anchor.unwrap();
        let forward = ordered(anchor, at);
        let slice = match draft {
            Some(editor) => editor.selection(size, if forward { anchor } else { at }, if forward { at } else { anchor }),
            None() => None(),
        };
        if slice != None() {
            let source = slice.unwrap().text;
            if source != "" {
                std.terminal.write(terminal, clipboard(source));
                std.terminal.flush(terminal);
            }
            pointer = pointer.paint(terminal);
        }
        let (displayed, marks) = pointer.finish();
        let text = match slice {
            Some(value) => value.text,
            None() => {
                if displayed != "" { std.terminal.write(terminal, clipboard(displayed)); }
                displayed
            },
        };
        let range = Range { text, draft = slice, surface = pointer.frame.unwrap().surface, marks };
        return result { state = self { pointer = Pointer.idle(), retained = Some(range) }, redraw = slice == None() };
    }

    public flow finish_input(self, terminal: TerminalSession) -> (Selection, bool) {
        if self.native { return (self, true); }
        if !self.pointer.dragging() { return (self, false); }
        let pointer = self.pointer.paint(terminal);
        return (self { pointer }, true);
    }

    public flow present(self, terminal: TerminalSession, output: bytes, screen: Screen) -> unit {
        let data = match self.retained {
            Some(range) => output + range.overlay(screen.snapshot(), false),
            None() => output,
        };
        std.terminal.write(terminal, data);
    }
}
