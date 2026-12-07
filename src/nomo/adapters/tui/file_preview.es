module nomo.adapters.tui.file_preview;

import nomo.domain.changes.FilePreview;
import nomo.domain.wire.json as escaped_json;
import nomo.adapters.tui.theme.Palette;
import nomo.adapters.tui.view.{Size, approval_panel, approval_rows, approval_width, clipped, has_terminal_control};
import std.terminal.{KeyCode, KeyKind, KeyModifier, TerminalEvent, TerminalSession};
import std.text.{from_usize, get_byte_slice, is_char_boundary};

flow boundary(text: string, offset: usize) -> usize {
    var end = if offset < text.length { offset } else { text.length };
    while !is_char_boundary(text, end) { end = end - 1; }
    return end;
}

flow slice(text: string, start: usize, end: usize) -> string {
    return get_byte_slice(text, [start, end)).unwrap();
}

// Compare native byte slices instead of walking the unchanged lines in the interpreter.
flow first_change(before: string, after: string) -> usize {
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

flow shown(line: string) -> string {
    if !has_terminal_control(line) { return line; }
    let json = escaped_json([line]).unwrap();
    return slice(json, 1, json.length - 1);
}

flow excerpt(text: string, start: usize, mark: string, width: usize) -> Array<string> {
    if text == "" { return [mark + "(empty file)"]; }
    let stop = boundary(text, start + 256);
    var rows: Array<string> = [];
    for line in std.text.split_iter(slice(text, start, stop), "\n").take(2) {
        rows = rows.push(clipped(mark + shown(line), width));
    }
    return rows;
}

type Block = { rows: Array<string>, end: usize };

// Format only the requested block. Prefer a newline for its boundary.
flow block(text: string, start: usize, size: Size) -> Block {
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

flow capacity(size: Size) -> usize {
    return if size.rows > 10 { size.rows - 9 } else { 1 };
}

public flow review(terminal: TerminalSession, file: FilePreview, size: Size, colors: Palette) -> bool {
    var dimensions = size;
    let title = "Write " + shown(file.path);
    let sizes = "Before " + from_usize(file.before.length) + " B   →   After " + from_usize(file.after.length) + " B";
    if file.before.length + file.after.length <= 256 {
        var lines = [title, sizes];
        for line in std.text.split_iter(file.before, "\n") { lines = lines.push("- " + shown(line)); }
        for line in std.text.split_iter(file.after, "\n") { lines = lines.push("+ " + shown(line)); }
        let rows = approval_rows(lines, dimensions);
        if rows.len() <= 8 && rows.len() <= capacity(dimensions) {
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
        let hint = if expanded { "PgUp/PgDn page   Tab before/after   v collapse   Enter to answer" }
            else { "v full preview   Enter to answer" };
        std.terminal.write(terminal, approval_panel(rows, 0, height, dimensions, colors, hint, previous_height));
        std.terminal.flush(terminal);
        previous_height = rows.len();
        while true {
            match std.terminal.read_event(terminal) {
                Some(TerminalEvent.Key(key)) => {
                    if key.kind == KeyKind.Release { continue; }
                    if key.modifiers.contains(KeyModifier.Ctrl) && (key.code == KeyCode.Char('c') || key.code == KeyCode.Char('q')) { return false; }
                    if key.code == KeyCode.Enter || key.code == KeyCode.Escape {
                        std.terminal.write(terminal, approval_panel(rows, 0, height, dimensions, colors));
                        std.terminal.flush(terminal);
                        return true;
                    }
                    if key.code == KeyCode.Char('v') || (expanded && key.code == KeyCode.Tab) {
                        if key.code == KeyCode.Tab { after = !after; } else { expanded = !expanded; after = true; }
                        starts = [0];
                        first = 0;
                        if expanded { current = block(if after { file.after } else { file.before }, 0, dimensions); }
                    } else if expanded && (key.code == KeyCode.PageDown || key.code == KeyCode.Down) {
                        if first + room < current.rows.len() { first = first + room; }
                        else if current.end < text.length {
                            starts = starts.push(current.end);
                            current = block(text, current.end, dimensions);
                            first = 0;
                        } else { continue; }
                    } else if expanded && (key.code == KeyCode.PageUp || key.code == KeyCode.Up) {
                        if first > 0 { first = first - room; }
                        else if starts.len() > 1 {
                            starts = starts.iter().take(starts.len() - 1).collect();
                            current = block(text, starts.iter().last().unwrap(), dimensions);
                            first = ((current.rows.len() - 1) / room) * room;
                        } else { continue; }
                    } else { continue; }
                },
                Some(TerminalEvent.Resize(value)) => {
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
