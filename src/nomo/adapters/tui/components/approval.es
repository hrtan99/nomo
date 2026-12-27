module nomo.adapters.tui.components.approval;

import nomo.domain.changes.FilePreview;
import std.terminal.KeyCode;
import std.terminal.KeyKind;
import std.terminal.KeyModifier;
import nomo.adapters.tui.render.canvas.Painter;
import nomo.adapters.tui.render.theme.Palette;
import nomo.adapters.tui.render.canvas.Size;
import std.terminal.TerminalEvent;
import std.terminal.TerminalSession;
import std.text.TextBuilder;
import nomo.adapters.tui.render.canvas.clipped;
import nomo.adapters.tui.render.canvas.escape;
import nomo.domain.wire.json as escaped_json;
import std.text.from_usize;
import std.text.get_byte_slice;
import nomo.adapters.tui.render.canvas.has_terminal_control;
import std.text.is_char_boundary;
import nomo.adapters.tui.render.canvas.reading_left;
import nomo.adapters.tui.render.canvas.reading_width;
import nomo.adapters.tui.render.layout.wrapped;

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
    var painter = Painter { palette = colors, prefix = "".utf8, text = TextBuilder::new(), rows = [] };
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

public flow boundary(text: string, offset: usize) -> usize {
    var end = if offset < text.length { offset } else { text.length };
    while !is_char_boundary(text, end) { end = end - 1; }
    return end;
}

public flow slice(text: string, start: usize, end: usize) -> string = get_byte_slice(text, [start, end)).unwrap();

// Compare native byte slices instead of walking the unchanged lines in the interpreter.

public flow first_change(before: string, after: string) -> usize {
    let a = before.utf8;
    let b = after.utf8;
    var low: usize = 0;
    var high = if before.length < after.length { before.length } else { after.length };
    while low < high {
        let mid = low + (high - low + 1) / 2;
        if a[low, mid)?.unwrap() == b[low, mid)?.unwrap() { low = mid; }
        else { high = mid - 1; }
    }
    return boundary(before, low);
}

public flow shown(line: string) -> string {
    if !has_terminal_control(line) { return line; }
    let json = escaped_json([line]).unwrap();
    return slice(json, 1, json.length - 1);
}

public flow excerpt(text: string, start: usize, mark: string, width: usize) -> Array<string> {
    if text == "" { return [mark + "(empty file)"]; }
    let stop = boundary(text, start + 256);
    var rows: Array<string> = [];
    for line in std.text.split_iter(slice(text, start, stop), "\n").take(2) {
        rows = rows.push(clipped(mark + shown(line), width));
    }
    return rows;
}

public type Block = { rows: Array<string>, end: usize };

// Format only the requested block. Prefer a newline for its boundary.

public flow block(text: string, start: usize, size: Size) -> Block {
    if text == "" { return Block { rows = ["(empty file)"], end = 0 }; }
    var end = boundary(text, start + 1024);
    var part = slice(text, start, end);
    if end < text.length {
        match std.text.rfind(part, "\n") {
            Some(last) => { end = start + last + 1; part = slice(part, 0, last); },
            None() => (),
        }
    }
    var lines: Array<string> = [];
    for line in std.text.split_iter(part, "\n") { lines = lines.push(shown(line)); }
    return Block { rows = approval_rows(lines, size), end };
}

public flow capacity(size: Size) -> usize {
    return if size.rows > 10 { size.rows - 9 } else { 1 };
}

// Accept only an explicit answer to the current preview. Never borrow the
// conversation draft or treat a queued Enter as consent.
flow answer(terminal: TerminalSession, rows: Array<string>, first: usize, size: Size, colors: Palette, initial: string = "") -> bool {
    var reply = initial;
    var dimensions = size;
    while true {
        let hint = "Type yes to approve, no to decline  › " + reply;
        std.terminal.write(terminal, approval_panel(rows, first, capacity(dimensions), dimensions, colors, hint));
        std.terminal.flush(terminal);
        match std.terminal.read_event(terminal) {
            Some(TerminalEvent::Key(key)) => {
                if key.kind == KeyKind::Release { continue; }
                if key.modifiers.contains(KeyModifier::Ctrl) || key.code == KeyCode::Escape { return false; }
                match key.code {
                    KeyCode::Enter => { return reply == "yes"; },
                    KeyCode::Backspace => if reply != "" { reply = slice(reply, 0, reply.length - 1); } else { () },
                    KeyCode::Char(ch) => if reply.length < 8 && ch.to_u32() >= 32 && ch.to_u32() <= 126 { reply = reply + std.text.from_char(ch); } else { () },
                    _ => (),
                }
            },
            Some(TerminalEvent::Resize(value)) => { dimensions = Size { columns = value.cols, rows = value.rows }; },
            _ => (),
        }
    }
    return false;
}

public flow review_file(terminal: TerminalSession, file: FilePreview, size: Size, colors: Palette, in_app: bool = false) -> bool {
    var dimensions = size;
    let title = "Write " + shown(file.path);
    let sizes = "Before " + from_usize(file.before.length) + " B   →   After " + from_usize(file.after.length) + " B";
    if file.before.length + file.after.length <= 256 {
        var lines = [title, sizes];
        for line in std.text.split_iter(file.before, "\n") { lines = lines.push("- " + shown(line)); }
        for line in std.text.split_iter(file.after, "\n") { lines = lines.push("+ " + shown(line)); }
        let rows = approval_rows(lines, dimensions);
        if rows.len() <= 8 && rows.len() <= capacity(dimensions) {
            if in_app { return answer(terminal, rows, 0, dimensions, colors); }
            std.terminal.write(terminal, approval_panel(rows, 0, capacity(dimensions), dimensions, colors));
            std.terminal.flush(terminal);
            return true;
        }
    }
    let same = first_change(file.before, file.after);
    let common = slice(file.before, 0, same);
    let line = std.text.count(common, "\n") + 1;
    let beginning = std.text.rfind(common, "\n").map(pos => pos + 1).unwrap_or(0);
    let start = if same - beginning > 24 { boundary(common, same - 24) } else { beginning };
    let location = if file.before == file.after { "Contents are identical" } else { "First change at line " + from_usize(line) };
    var expanded = false;
    var after = true;
    var starts: Array<usize> = [0];
    var first: usize = 0;
    var current = Block { rows = [], end = 0 };
    var previous_height: usize = 0;
    while true {
        let text = if after { file.after } else { file.before };
        let width = approval_width(dimensions);
        let height = capacity(dimensions);
        let room = if height > 2 { height - 2 } else { 1 };
        let rows = if expanded {
            [clipped(title, width), clipped(if after { "After · proposed file" } else { "Before · original file" }, width)]
                .extend(current.rows.iter().skip(first).take(room).collect())
        } else {
            [clipped(title, width), clipped(sizes, width), clipped(location, width)]
                .extend(excerpt(file.before, start, "- ", width)).extend(excerpt(file.after, start, "+ ", width))
        };
        let actions = if in_app { "Type yes to approve, no to decline" } else { "Enter to answer" };
        let hint = if expanded { "PgUp/PgDn page   Tab before/after   v collapse   " + actions }
            else { "v full preview   " + actions };
        std.terminal.write(terminal, approval_panel(rows, 0, height, dimensions, colors, hint, previous_height));
        std.terminal.flush(terminal);
        previous_height = rows.len();
        while true {
            match std.terminal.read_event(terminal) {
                Some(TerminalEvent::Key(key)) => {
                    if key.kind == KeyKind::Release { continue; }
                    if key.modifiers.contains(KeyModifier::Ctrl) && (key.code == KeyCode::Char('c') || key.code == KeyCode::Char('q')) { return false; }
                    if in_app && key.code == KeyCode::Escape { return false; }
                    if in_app && (key.code == KeyCode::Char('y') || key.code == KeyCode::Char('n') || key.code == KeyCode::Enter) {
                        let prefix = if key.code == KeyCode::Char('y') { "y" } else if key.code == KeyCode::Char('n') { "n" } else { "" };
                        return answer(terminal, rows, 0, dimensions, colors, prefix);
                    }
                    if key.code == KeyCode::Enter || key.code == KeyCode::Escape {
                        std.terminal.write(terminal, approval_panel(rows, 0, height, dimensions, colors));
                        std.terminal.flush(terminal);
                        return true;
                    }
                    if key.code == KeyCode::Char('v') || (expanded && key.code == KeyCode::Tab) {
                        if key.code == KeyCode::Tab { after = !after; } else { expanded = !expanded; after = true; }
                        starts = [0];
                        first = 0;
                        if expanded { current = block(if after { file.after } else { file.before }, 0, dimensions); }
                    } else if expanded && (key.code == KeyCode::PageDown || key.code == KeyCode::Down) {
                        if first + room < current.rows.len() { first = first + room; }
                        else if current.end < text.length {
                            starts = starts.push(current.end);
                            current = block(text, current.end, dimensions);
                            first = 0;
                        } else { continue; }
                    } else if expanded && (key.code == KeyCode::PageUp || key.code == KeyCode::Up) {
                        if first > 0 { first = first - room; }
                        else if starts.len() > 1 {
                            starts = starts.iter().take(starts.len() - 1).collect();
                            current = block(text, starts.iter().last().unwrap(), dimensions);
                            first = ((current.rows.len() - 1) / room) * room;
                        } else { continue; }
                    } else { continue; }
                },
                Some(TerminalEvent::Resize(value)) => {
                    let resized = Size { columns = value.cols, rows = value.rows };
                    if dimensions == resized { continue; }
                    dimensions = resized;
                    first = 0;
                    if expanded { current = block(text, starts.iter().last().unwrap(), dimensions); }
                },
                _ => { continue; },
            }
            break;
        }
    }
    return false;
}

public flow review(terminal: TerminalSession, lines: Array<string>, size: Size, colors: Palette, in_app: bool = false) -> bool {
    var dimensions = size;
    var rows = nomo.adapters.tui.components.approval.approval_rows(lines, size);
    var first: usize = 0;
    var redraw = true;
    while true {
        let capacity = if dimensions.rows > 10 { dimensions.rows - 9 } else { 1 };
        if redraw {
            if in_app && first + capacity >= rows.len() { return answer(terminal, rows, first, dimensions, colors); }
            std.terminal.write(terminal, nomo.adapters.tui.components.approval.approval_panel(rows, first, capacity, dimensions, colors));
            std.terminal.flush(terminal);
            if first + capacity >= rows.len() { return true; }
            redraw = false;
        }
        match std.terminal.read_event(terminal) {
            Some(TerminalEvent::Key(key)) => {
                if key.kind == KeyKind::Release { continue; }
                if key.modifiers.contains(KeyModifier::Ctrl) && (key.code == KeyCode::Char('c') || key.code == KeyCode::Char('q')) { return false; }
                let next = match key.code {
                    KeyCode::Escape => rows.len() - capacity,
                    KeyCode::Enter => std.math.min(first + capacity, rows.len() - capacity),
                    KeyCode::PageDown => std.math.min(first + capacity, rows.len() - capacity),
                    KeyCode::PageUp => if first > capacity { first - capacity } else { 0 },
                    _ => first,
                };
                redraw = next != first;
                first = next;
            },
            Some(TerminalEvent::Resize(value)) => {
                let resized = Size { columns = value.cols, rows = value.rows };
                if dimensions != resized {
                    dimensions = resized;
                    rows = nomo.adapters.tui.components.approval.approval_rows(lines, dimensions);
                    first = 0;
                    redraw = true;
                }
            },
            _ => (),
        }
    }
    return false;
}

// Native approval receives stdin only after the TUI reader has stopped.

public enum InputOwner { Tui, Releasing, NativeApproval, Reacquiring, Closed }
public type ApprovalCoordinator = { owner: InputOwner };
impl ApprovalCoordinator {
    public flow new() -> ApprovalCoordinator { return ApprovalCoordinator { owner = InputOwner::Tui }; }
    public flow active(self) -> bool = self.owner == InputOwner::Tui;
    public flow advance(self, native_requested: bool) -> ApprovalCoordinator {
        return match (self.owner, native_requested) {
            (InputOwner::Tui, true) => self { owner = InputOwner::Releasing },
            (InputOwner::NativeApproval, false) => self { owner = InputOwner::Reacquiring },
            _ => self,
        };
    }
    public flow yielded(self) -> ApprovalCoordinator { return self { owner = InputOwner::NativeApproval }; }
    public flow restored(self) -> ApprovalCoordinator { return self { owner = InputOwner::Tui }; }
    public flow closed(self) -> ApprovalCoordinator { return self { owner = InputOwner::Closed }; }
}
