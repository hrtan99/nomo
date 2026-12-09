module nomo.adapters.tui.components.selection;

import std.text.ColumnBias;
import nomo.adapters.tui.components.composer.DraftSlice;
import nomo.adapters.tui.components.composer.DraftSurface;
import nomo.adapters.tui.render.canvas.Frame;
import std.terminal.KeyCode;
import std.terminal.KeyKind;
import std.terminal.KeyModifier;
import std.collections.Map;
import std.terminal.MouseButton;
import std.terminal.MouseEvent;
import std.terminal.MouseKind;
import nomo.adapters.tui.render.canvas.Point;
import nomo.adapters.tui.render.canvas.RowId;
import nomo.adapters.tui.render.canvas.Screen;
import nomo.adapters.tui.render.canvas.Size;
import nomo.adapters.tui.render.canvas.SourceSlice;
import nomo.adapters.tui.render.canvas.Surface;
import std.terminal.TerminalEvent;
import std.text.TextBuilder;
import std.text.column_to_byte;
import std.text.display_width;
import std.text.from_usize;
import std.text.get_byte_slice;
import std.text.pad_end;

public flow ordered(a: Point, b: Point) -> bool {
    return a.y < b.y || (a.y == b.y && a.x <= b.x);
}

public flow smaller(a: usize, b: usize) -> usize {
    return if a < b { a } else { b };
}

public flow larger(a: usize, b: usize) -> usize {
    return if a > b { a } else { b };
}

public flow cursor(x: usize, y: usize) -> string {
    return "\u{1b}[" + from_usize(y) + ";" + from_usize(x) + "H";
}

// When a pane boundary cuts through a wide glyph, keep its physical columns
// as spaces. Following text must stay at its original screen position.

public flow cells(text: string, start: usize, stop: usize) -> string {
    if start == stop { return ""; }
    let a = column_to_byte(text, start, ColumnBias.After).unwrap();
    let b = column_to_byte(text, stop, ColumnBias.Before).unwrap();
    if a > b { return pad_end("", stop - start, ' '); }
    let first = display_width(get_byte_slice(text, [0, a)).unwrap()).unwrap();
    let last = display_width(get_byte_slice(text, [0, b)).unwrap()).unwrap();
    return pad_end("", first - start, ' ') + get_byte_slice(text, [a, b)).unwrap() + pad_end("", stop - last, ' ');
}

public type CellEdge = { byte_start: usize, byte_end: usize, column: usize };

public type Row = { text: string, width: usize, ascii: bool, selectable: Option<(usize, usize)>, boundaries: Array<CellEdge>, tail: CellEdge, restore: string };

impl Row {
    public flow boundary(self, column: usize) -> CellEdge {
        if self.ascii { return CellEdge { byte_start = column, byte_end = column, column }; }
        return self.boundaries.get(column).unwrap_or(self.tail);
    }

    // Extend the cell-to-byte index only as far as the pointer has visited.
    public flow through(self, column: usize) -> Row {
        if self.ascii || self.boundaries.len() > column || self.tail.byte_end == self.text.length { return self; }
        var columns = self.boundaries;
        var edge = self.tail;
        let offset = edge.byte_end;
        let remaining = get_byte_slice(self.text, [offset, self.text.length)).unwrap();
        for (at, glyph) in std.text.unicode.grapheme_indices(remaining) {
            // All row text has already passed display_width. Its one-byte glyphs occupy one cell.
            let width = if glyph.length == 1 { 1 } else { display_width(glyph).unwrap() };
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
    public flow read(frame: Frame, y: usize, left: usize, right: usize, styles: bool = false) -> Row {
        let origin = CellEdge { byte_start = 0, byte_end = 0, column = 0 };
        if !styles {
            match frame.mapped_text(left, y) {
                Some(text) => {
                    let ascii = std.text.is_ascii(text);
                    let width = if ascii { text.length } else { display_width(text).unwrap() };
                    if width <= right - left + 1 {
                        return Row { text, width, ascii, selectable = Some((left, left + width)), boundaries = [], tail = origin, restore = "" };
                    }
                },
                None() => (),
            }
        }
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
        return Row { text, width, ascii = std.text.is_ascii(text),
            selectable = if styles { None() } else { frame.text_columns(right, y) }, boundaries = [],
            tail = origin, restore = restore.build() };
    }
}

// OSC 52 is one terminal packet. Prepare it in bounded pieces between input
// dispatches and publish it atomically so a redraw cannot interrupt the sequence.
// Copy after painting the selection. A headless Host delegates to the user's
// terminal. Remember its unavailable backend for subsequent copies.

public type Pointer = {
    anchor: Option<Point>,
    end: Point,
    frame: Option<Frame>,
    painted: Option<Point>,
    lines: Map<usize, Row>,
    left: usize,
    right: usize,
    draft: bool,
};

impl Pointer {
    public flow idle() -> Pointer {
        return Pointer { anchor = None(), end = Point { x = 0, y = 0 }, frame = None(), painted = None(), lines = Map.new(), left = 1, right = 1, draft = false };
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

    public flow interval(self, end: Point, y: usize, row: Row) -> (usize, usize) {
        let anchor = self.anchor.unwrap();
        let forward = ordered(anchor, end);
        let first = if forward { anchor } else { end };
        let last = if forward { end } else { anchor };
        if y < first.y || y > last.y { return (0, 0); }
        let start = if y == first.y { larger(self.left, first.x) } else { self.left };
        // Draft coordinates denote insertion points. The last point is the
        // boundary immediately after the selected text in either direction.
        let stop = if y == last.y { smaller(self.right + 1, if self.draft { last.x } else { last.x + 1 }) } else { self.right + 1 };
        let (left, right) = row.selectable.unwrap_or((self.left, self.right + 1));
        let from = larger(start, left);
        let until = smaller(stop, right);
        if from >= until { return (0, 0); }
        return (from - self.left, until - self.left);
    }

    public flow row(self, y: usize) -> Row {
        return match self.lines.get(y) {
            Some(row) => row,
            None() => Row.read(self.frame.unwrap(), y, self.left, self.right),
        };
    }

    public flow paint(self) -> (Pointer, bytes) {
        if !self.dragging() || self.painted == Some(self.end) { return (self, "".utf8); }
        var next = self;
        let previous = self.painted.unwrap_or(self.anchor.unwrap());
        var y = smaller(previous.y, self.end.y);
        var output = TextBuilder.new();
        while y <= larger(previous.y, self.end.y) {
            let source = next.row(y);
            let (old_start, old_stop) = if self.painted != None() { self.interval(previous, y, source) } else { (0, 0) };
            let (start, stop) = self.interval(self.end, y, source);
            if start != old_start || stop != old_stop {
                let row = source.through(smaller(source.width, stop));
                next = next { lines = next.lines.insert(y, row) };
                let shrank = old_stop > old_start && (start > old_start || stop < old_stop);
                if shrank && row.width > 0 {
                    let restore = if row.restore == "" { Row.read(self.frame.unwrap(), y, self.left, self.right, true).restore } else { row.restore };
                    output.append(cursor(self.left, y) + "\u{1b}[0m\u{1b}[" + from_usize(row.width) + "X" + restore);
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
        let patch = if output.is_empty() { "".utf8 } else { ("\u{1b}[?25l" + output.build()).utf8 };
        return (next { painted = Some(self.end) }, patch);
    }

    public flow finish(self) -> (string, Array<Mark>) {
        var marks: Array<Mark> = [];
        let frame = self.frame.unwrap();
        let anchor = self.anchor.unwrap();
        var y = smaller(anchor.y, self.end.y);
        let last = larger(anchor.y, self.end.y);
        var output = TextBuilder.new();
        var previous: Option<usize> = None();
        var pending: Option<SourceSlice> = None();
        while y <= last {
            let source = self.row(y);
            let (start, stop) = self.interval(self.end, y, source);
            let row = source.through(smaller(source.width, stop));
            if start < stop && start < row.width {
                let first = row.boundary(start);
                let a = first.byte_start;
                let b = row.boundary(smaller(stop, row.width)).byte_end;
                let part = get_byte_slice(row.text, [a, b)).unwrap();
                marks = marks.push(Mark { id = frame.row_id(self.left, y), y, x = self.left + first.column,
                    left = self.left, right = self.right, original = row.text, text = part });
                let source_range = frame.source_slice(self.left, y, a, b);
                match (pending, source_range) {
                    (Some(old), Some(next)) => {
                        if old.document == next.document {
                            pending = Some(old { last = next.last });
                            previous = Some(y);
                            y = y + 1;
                            continue;
                        }
                    },
                    _ => (),
                }
                match pending {
                    Some(segment) => output.append(segment.text()),
                    None() => (),
                }
                if previous != None() { output.append(pad_end("", y - previous.unwrap(), '\n')); }
                pending = source_range;
                previous = Some(y);
                if pending == None() {
                    output.append(if y == last || row.selectable != None() { part } else { std.text.trim_end(part) });
                }
            }
            y = y + 1;
        }
        match pending {
            Some(segment) => output.append(segment.text()),
            None() => (),
        }
        return (output.build(), marks);
    }
}

public type Mark = {
    id: Option<RowId>, y: usize, x: usize, left: usize, right: usize,
    original: string, text: string,
};

public type Range = { text: string, draft: Option<DraftSlice>, surface: Option<Surface>, marks: Array<Mark> };

impl Range {
    public flow overlay(self, frame: Frame, erase: bool) -> bytes {
        if self.surface != frame.surface { return "".utf8; }
        var output = TextBuilder.new();
        for mark in self.marks {
            let projected = match mark.id { Some(id) => frame.visible_y(id, mark.original), None() => Some(mark.y) };
            if projected == None() { continue; }
            let y = projected.unwrap();
            if erase || mark.id == None() {
                let row = Row.read(frame, y, mark.left, mark.right, erase);
                // A themed panel can paint extra padding after the same label.
                // Compare the label for re-highlighting, keeping the copied text verbatim.
                if row.text != mark.original && (mark.id != None()
                    || std.text.trim_end(row.text) != std.text.trim_end(mark.original)) { continue; }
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

public flow left_drag(event: TerminalEvent) -> bool {
    return match event {
        TerminalEvent.Mouse(mouse) => mouse.kind == std.terminal.MouseKind.Drag
            && (mouse.button == Some(std.terminal.MouseButton.Left) || mouse.button == None()),
        _ => false,
    };
}

// Once the gesture is established, only the final endpoint in a frame matters.
// Press, release, wheel, and other input always keep their place in the queue.

public flow superseded_drag(event: TerminalEvent, following: Option<TerminalEvent>) -> bool {
    return left_drag(event) && match following { Some(next) => left_drag(next), None() => false };
}

public flow native_mode(active: bool, event: TerminalEvent) -> (bool, bool) {
    return match event {
        TerminalEvent.Key(key) => {
            let ctrl = key.modifiers.contains(KeyModifier.Ctrl);
            if key.kind == KeyKind.Release { (active, active) }
            else if ctrl && key.code == KeyCode.Char('g') { (!active, true) }
            else if active && key.code == KeyCode.Escape { (false, true) }
            else { (false, false) }
        },
        TerminalEvent.Resize(_) => (false, false),
        TerminalEvent.Paste(_) => (false, false),
        _ => (active, active),
    };
}

public type Selection = { pointer: Pointer, retained: Option<Range>, native: bool };

public type SelectionInput = { state: Selection, consumed: bool, click: bool, redraw: bool, copied: Option<string>, cut: Option<DraftSlice>, paste_over: Option<DraftSlice>, output: bytes, mouse: Option<bool> };

impl Selection {
    public flow empty() -> Selection {
        return Selection { pointer = Pointer.idle(), retained = None(), native = false };
    }

    public flow accepts_scroll(self) -> bool {
        return !self.native && self.pointer.anchor == None();
    }

    public flow holds_frame(self) -> bool {
        return self.native || self.pointer.dragging();
    }

    // Like xterm.js, releasing the mouse ends tracking but keeps the selection.
    public flow input(self, event: TerminalEvent, following: Option<TerminalEvent>,
        size: Size, screen: Screen, draft: Option<DraftSurface> = None()) -> SelectionInput {
        let (native, consumed) = native_mode(self.native, event);
        var result = SelectionInput { state = self, consumed, click = false, redraw = false, copied = None(), cut = None(), paste_over = None(), output = "".utf8, mouse = None() };
        if native != self.native {
            if native && self.retained != None() {
                result = result { output = result.output + self.retained.unwrap().overlay(screen.snapshot(), true) };
            }
            result = result { mouse = Some(!native) };
            if native {
                let hint = "Select text: drag, then copy. Esc to return";
                let visible = get_byte_slice(hint, [0, smaller(hint.length, size.columns))).unwrap();
                result = result { output = result.output + ("\u{1b}[?25l" + cursor(1, size.rows) + "\u{1b}[0m\u{1b}[2K" + visible).utf8 };
            }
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
                        return result { consumed = true, copied = Some(range.text) };
                    }
                    if edit_key && (key.code == KeyCode.Char('x') || key.code == KeyCode.Char('X')) {
                        if range.draft == None() { return result { consumed = true }; }
                        return result { consumed = true, cut = range.draft, state = Selection.empty() };
                    }
                },
                TerminalEvent.Paste(_) => { result = result { paste_over = range.draft }; },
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
                result = result { output = result.output + self.retained.unwrap().overlay(screen.snapshot(), true) };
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
        // The drag owns this frame through release. Paint the final endpoint
        // once and use those same rows for both the highlight and the copy.
        let (painted, patch) = pointer.paint();
        pointer = painted;
        result = result { output = result.output + patch };
        let (displayed, marks) = pointer.finish();
        let text = match slice {
            Some(value) => value.text,
            None() => displayed,
        };
        let range = Range { text, draft = slice, surface = pointer.frame.unwrap().surface, marks };
        return result { state = self { pointer = Pointer.idle(), retained = Some(range) },
            copied = if text == "" { None() } else { Some(text) } };
    }

    public flow finish_input(self) -> (Selection, bool, bytes) {
        if self.native { return (self, true, "".utf8); }
        if !self.pointer.dragging() { return (self, false, "".utf8); }
        let (pointer, patch) = self.pointer.paint();
        return (self { pointer }, true, patch);
    }

    public flow present(self, output: bytes, screen: Screen, caret: bytes = "".utf8) -> bytes {
        let data = match self.retained {
            Some(range) => output + range.overlay(screen.snapshot(), false),
            None() => output,
        };
        return data + caret;
    }
}
