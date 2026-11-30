module nomo.adapters.tui.selection;

import nomo.adapters.tui.view.{Point, Size};
import std.collections.Map;
import std.terminal.{MouseButton, MouseEvent, MouseKind, TerminalEvent, TerminalSession};
import std.text.{ColumnBias, TextBuilder, column_to_byte, display_width, from_usize, get_byte_slice, pad_end, split_once};

flow ordered(a: Point, b: Point) -> bool {
    return a.y < b.y || (a.y == b.y && a.x <= b.x);
}

flow smaller(a: usize, b: usize) -> usize {
    return if a < b { a } else { b };
}

// Read only the cursor positions and styled text emitted by view.Painter.put.
// Capture once on the first drag, without rebuilding the screen for a click or wheel event.
flow screen(frame: string, size: Size) -> Map<usize, string> {
    var lines: Map<usize, string> = Map.new();
    var x: usize = 0;
    var y: usize = 0;
    for command in std.text.split_iter(frame, "\u{1b}[") {
        match split_once(command, "m") {
            Some((_, text)) => {
                if text == "" || x == 0 || x > size.columns || y == 0 || y > size.rows { continue; }
                let previous = lines.get(y).unwrap_or("");
                let width = display_width(previous).unwrap();
                let start = x - 1;
                let end = start + display_width(text).unwrap();
                let left = column_to_byte(previous, smaller(start, width), ColumnBias.Before).unwrap();
                let right = column_to_byte(previous, smaller(end, width), ColumnBias.After).unwrap();
                let prefix = get_byte_slice(previous, [0, left)).unwrap();
                let suffix = get_byte_slice(previous, [right, previous.length)).unwrap();
                let padding = if start > width { pad_end("", start - width, ' ') } else { "" };
                lines = lines.insert(y, prefix + padding + text + suffix);
            },
            None() => match std.text.strip_suffix(command, "H") {
                Some(position) => match split_once(position, ";") {
                    Some((row, col)) => {
                        y = std.text.parse_usize(row).unwrap();
                        x = std.text.parse_usize(col).unwrap();
                    },
                    None() => (),
                },
                None() => (),
            },
        }
    }
    return lines;
}

flow clipboard(text: string) -> string {
    let alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let bytes = std.bytes.to_array(text.utf8);
    var encoded = TextBuilder.new();
    encoded.append("\u{1b}]52;;");
    var i: usize = 0;
    while i < bytes.len() {
        let a = bytes.get(i).unwrap();
        let b = bytes.get(i + 1).unwrap_or(0);
        let c = bytes.get(i + 2).unwrap_or(0);
        encoded.append_char(std.text.char_get(alphabet, a / 4).unwrap());
        encoded.append_char(std.text.char_get(alphabet, a % 4 * 16 + b / 16).unwrap());
        encoded.append_char(if i + 1 < bytes.len() { std.text.char_get(alphabet, b % 16 * 4 + c / 64).unwrap() } else { '=' });
        encoded.append_char(if i + 2 < bytes.len() { std.text.char_get(alphabet, c % 64).unwrap() } else { '=' });
        i = i + 3;
    }
    encoded.append("\u{1b}\\");
    return encoded.build();
}

public type Pointer = {
    private anchor: Option<Point>,
    private end: Point,
    private frame: string,
    private lines: Map<usize, string>,
};

impl Pointer {
    public flow idle() -> Pointer {
        return Pointer { anchor = None(), end = Point { x = 0, y = 0 }, frame = "", lines = Map.new() };
    }

    public flow dragging(self) -> bool {
        return self.frame != "";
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

    flow range(self, size: Size, panels: bool, copy: bool) -> string {
        let anchor = self.anchor.unwrap();
        let forwards = ordered(anchor, self.end);
        let first = if forwards { anchor } else { self.end };
        let last = if forwards { self.end } else { anchor };
        let rail: usize = if size.columns >= 100 { 28 } else { 19 };
        let split = panels && size.columns >= 64 && size.rows >= 18 && anchor.y >= 3 && anchor.y < size.rows;
        let left: usize = if split && anchor.x > rail { rail + 3 } else { 1 };
        let right = if split && anchor.x < rail { rail - 1 } else { size.columns };
        var output = TextBuilder.new();
        var y = first.y;
        while y <= smaller(size.rows, last.y) {
            let row = self.lines.get(y).unwrap_or("");
            let width = display_width(row).unwrap();
            let start = if y == first.y && first.x > left { first.x } else { left };
            let finish = if y == last.y { smaller(last.x, right) } else { right };
            if start <= finish && start <= width {
                let from = column_to_byte(row, start - 1, ColumnBias.Before).unwrap();
                let until = column_to_byte(row, smaller(width, finish), ColumnBias.After).unwrap();
                let part = get_byte_slice(row, [from, until)).unwrap();
                if copy {
                    output.append(if y == last.y { part } else { std.text.trim_end(part) });
                } else {
                    let col = display_width(get_byte_slice(row, [0, from)).unwrap()).unwrap() + 1;
                    output.append("\u{1b}[" + from_usize(y) + ";" + from_usize(col) + "H\u{1b}[0;7m" + part + "\u{1b}[0m");
                }
            }
            if copy && y < last.y { output.append("\n"); }
            y = y + 1;
        }
        return output.build();
    }

    // Navigation only fires for a press and release without a drag.
    public flow mouse(self, terminal: TerminalSession, event: MouseEvent, size: Size, panels: bool, frame: string) -> (Pointer, bool, bool) {
        var pointer = self;
        let at = Point { x = event.column + 1, y = event.row + 1 };
        if event.kind == MouseKind.Down && event.button == Some(MouseButton.Left) {
            let next = Pointer.idle();
            return (next { anchor = Some(at), end = at }, false, false);
        }
        if pointer.anchor == None() || (event.kind != MouseKind.Drag && event.kind != MouseKind.Up)
            || (event.button != None() && event.button != Some(MouseButton.Left)) {
            return (pointer, false, false);
        }
        if frame != "" { pointer = pointer { frame, lines = screen(frame, size) }; }
        if event.kind == MouseKind.Up {
            let dragged = pointer.dragging();
            let click = !dragged && pointer.anchor == Some(at);
            if dragged {
                pointer = pointer { end = at };
                let text = pointer.range(size, panels, true);
                if text != "" { std.terminal.write(terminal, clipboard(text).utf8); }
            }
            return (Pointer.idle(), click, dragged);
        }
        if pointer.dragging() && pointer.end != at {
            let anchor = pointer.anchor.unwrap();
            let extends = (ordered(anchor, pointer.end) && ordered(pointer.end, at))
                || (ordered(at, pointer.end) && ordered(pointer.end, anchor));
            let restore = if extends { "" } else { pointer.frame };
            pointer = pointer { end = at };
            std.terminal.write(terminal, (restore + pointer.range(size, panels, false)).utf8);
            std.terminal.flush(terminal);
        }
        return (pointer, false, false);
    }
}
