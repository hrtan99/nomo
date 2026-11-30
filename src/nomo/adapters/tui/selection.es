module nomo.adapters.tui.selection;

import nomo.adapters.tui.view.{Frame, Point, Size};
import std.collections.Map;
import std.terminal.{MouseButton, MouseEvent, MouseKind, TerminalEvent, TerminalSession};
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
            if span.x + span.text.length <= left { continue; }
            let ascii = std.text.is_ascii(span.text);
            let columns = if ascii { span.text.length } else { display_width(span.text).unwrap() };
            if span.x + columns <= left || columns == 0 { continue; }
            let x = larger(span.x, left);
            let end = smaller(right + 1, span.x + columns);
            let part = if x == span.x && end == span.x + columns { span.text }
                else { cells(span.text, x - span.x, end - span.x) };
            restore.append(cursor(x, y) + span.style + part);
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

flow clipboard(text: string) -> bytes {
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

public type Pointer = {
    private anchor: Option<Point>,
    private end: Point,
    private frame: Option<Frame>,
    private painted: Option<Point>,
    private lines: Map<usize, Row>,
    private left: usize,
    private right: usize,
};

impl Pointer {
    public flow idle() -> Pointer {
        return Pointer { anchor = None(), end = Point { x = 0, y = 0 }, frame = None(), painted = None(), lines = Map.new(), left = 1, right = 1 };
    }

    public flow dragging(self) -> bool {
        return self.frame != None();
    }

    public flow interrupted(self, event: TerminalEvent) -> bool {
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

    public flow needs_frame(self, event: MouseEvent) -> bool {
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
        let stop = if y == last.y { smaller(self.right, last.x) } else { self.right };
        if start > stop { return (0, 0); }
        return (start - self.left, stop - self.left + 1);
    }

    flow row(self, y: usize) -> Row {
        return match self.lines.get(y) {
            Some(row) => row,
            None() => Row.read(self.frame.unwrap(), y, self.left, self.right),
        };
    }

    public flow paint(self, terminal: TerminalSession) -> Pointer {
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

    flow selected_text(self) -> string {
        let anchor = self.anchor.unwrap();
        var y = smaller(anchor.y, self.end.y);
        let last = larger(anchor.y, self.end.y);
        var output = TextBuilder.new();
        while y <= last {
            let (start, stop) = self.interval(self.end, y);
            let source = self.row(y);
            let row = source.through(smaller(source.width, stop));
            if start < stop && start < row.width {
                let a = row.boundary(start).byte_start;
                let b = row.boundary(smaller(stop, row.width)).byte_end;
                let part = get_byte_slice(row.text, [a, b)).unwrap();
                output.append(if y == last { part } else { std.text.trim_end(part) });
            }
            if y < last { output.append("\n"); }
            y = y + 1;
        }
        return output.build();
    }

    // Navigation only fires for a press and release without a drag.
    public flow mouse(self, terminal: TerminalSession, event: MouseEvent, size: Size, panels: bool, frame: Option<Frame>) -> (Pointer, bool, bool) {
        var pointer = self;
        let at = Point { x = smaller(size.columns, event.column + 1), y = smaller(size.rows, event.row + 1) };
        if event.kind == MouseKind.Down && event.button == Some(MouseButton.Left) {
            let next = Pointer.idle();
            return (next { anchor = Some(at), end = at }, false, false);
        }
        if pointer.anchor == None() || (event.kind != MouseKind.Drag && event.kind != MouseKind.Up)
            || (event.button != None() && event.button != Some(MouseButton.Left)) {
            return (pointer, false, false);
        }
        if frame != None() {
            let anchor = pointer.anchor.unwrap();
            let rail: usize = if size.columns >= 100 { 28 } else { 19 };
            let split = panels && size.columns >= 64 && size.rows >= 18 && anchor.y >= 3 && anchor.y < size.rows;
            pointer = pointer { frame, left = if split && anchor.x > rail { rail + 3 } else { 1 },
                right = if split && anchor.x < rail { rail - 1 } else { size.columns } };
        }
        if event.kind == MouseKind.Up {
            let dragged = pointer.dragging();
            let click = !dragged && pointer.anchor == Some(at);
            if dragged {
                pointer = pointer { end = at };
                let text = pointer.selected_text();
                if text != "" { std.terminal.write(terminal, clipboard(text)); }
            }
            return (Pointer.idle(), click, dragged);
        }
        return (pointer { end = at }, false, false);
    }
}
