module nomo.adapters.tui.components.composer;

import nomo.adapters.tui.core.ports.Desk;
import nomo.adapters.tui.core.ports.Draft;
import nomo.adapters.tui.render.canvas.Frame;
import std.terminal.KeyCode;
import std.terminal.KeyEvent;
import std.terminal.KeyModifier;
import nomo.adapters.tui.render.canvas.Painter;
import nomo.adapters.tui.render.theme.Palette;
import nomo.adapters.tui.core.ports.Pane;
import nomo.adapters.tui.core.ports.Picker;
import nomo.adapters.tui.render.canvas.Point;
import nomo.adapters.tui.render.canvas.Size;
import std.terminal.TerminalEvent;
import std.text.TextBuilder;
import nomo.adapters.tui.render.canvas.clipped;
import std.text.display_width;
import nomo.adapters.tui.render.canvas.fitted;
import std.text.from_usize;
import std.text.get_byte_slice;
import std.text.unicode.grapheme_indices;
import nomo.adapters.tui.render.canvas.plain;
import nomo.adapters.tui.render.canvas.reading_left;
import nomo.adapters.tui.render.canvas.reading_width;
import std.text.replace;
import nomo.adapters.tui.render.layout.wrap_line;

public flow model_width(size: Size) -> usize {
    let half = reading_width(size) / 2;
    return if half > 42 { 42 } else { half };
}

public flow input_status(input: Painter, desk: Desk, size: Size, status: string, height: usize, draw_model: bool = true) -> Painter {
    var painter = input;
    let palette = painter.palette;
    let width = reading_width(size);
    let answering = std.text.starts_with(status, "INPUT REQUESTED");
    let color = if std.text.starts_with(status, "READY") { palette.jade }
        else if std.text.starts_with(status, "RECOVERY") || answering { palette.blocked }
        else { palette.accent };
    let control = if desk.pane == Pane::Chat { model_width(size) } else { 0 };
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
    if size.columns < 64 || size.rows < 18 { return Frame::empty(); }
    let painter = Painter { palette, prefix = "".utf8, text = TextBuilder::new(), rows = [] };
    let width = reading_width(size);
    let label = clipped(phase, width);
    return painter.put(reading_left(size), 4, label, palette.accent, "49", false, width - display_width(label).unwrap()).finish();
}

public flow progress(desk: Desk, size: Size, status: string, palette: Palette, height: usize = 1) -> Frame {
    if size.columns < 64 || size.rows < 18 { return Frame::empty(); }
    let painter = Painter { palette, prefix = "".utf8, text = TextBuilder::new(), rows = [] };
    return input_status(painter, desk, size, status, height, false).finish();
}

public flow composer_guide(input: Painter, desk: Desk, size: Size, left: string, right: string, status: string, selection: usize, height: usize) -> Painter {
    var painter = input;
    let x = reading_left(size);
    let width = reading_width(size);
    let matches = if std.text.starts_with(status, "READY") { nomo.adapters.tui.core.workbench.completions(left, right) } else { [] };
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

public flow draft_rows(raw: string, width: usize) -> Array<string> {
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

// Ordinary rows are slices of the draft. For a line with expanded tabs we
// keep the source line and the row's byte offset within its display text.
public type DraftRow = { text: string, offset: usize, source: Option<string>, skip: usize };

impl DraftRow {
    flow display_byte(self, column: usize, end_edge: bool, soft_end: bool) -> usize {
        if self.text == "" { return 0; }
        if std.text.is_ascii(self.text) {
            return std.math.min(column, if soft_end { self.text.length - 1 } else { self.text.length });
        }
        var cells: usize = 0;
        var last: usize = 0;
        for (index, glyph) in grapheme_indices(self.text) {
            let next = cells + display_width(glyph).unwrap_or(0);
            if column < next {
                return if end_edge && column > cells { index + glyph.length } else { index };
            }
            cells = next;
            last = index;
        }
        return if soft_end { last } else { self.text.length };
    }

    flow source_byte(self, column: usize, end_edge: bool, soft_end: bool) -> usize {
        let within = self.display_byte(column, end_edge, soft_end);
        let raw = match self.source {
            Some(value) => value,
            None() => { return self.offset + within; },
        };
        let wanted = self.skip + within;
        var at: usize = 0;
        var cells: usize = 0;
        for (index, glyph) in grapheme_indices(raw) {
            let width = if glyph == "\t" { 4 - cells % 4 } else { display_width(glyph).unwrap_or(0) };
            let bytes = if glyph == "\t" { width } else if width == 0 { plain(glyph).length } else { glyph.length };
            if wanted < at + bytes {
                return self.offset + index + (if end_edge && wanted > at { glyph.length } else { 0 });
            }
            at = at + bytes;
            cells = cells + width;
        }
        return self.offset + raw.length;
    }
}

public type ComposerLayout = { rows: Array<DraftRow>, height: usize, first: usize, selected: bool, caret: Point };

impl ComposerLayout {
    public flow empty() -> ComposerLayout {
        let row = DraftRow { text = "", offset = 0, source = None(), skip = 0 };
        return ComposerLayout { rows = [row], height = 1, first = 0, selected = false, caret = Point { x = 0, y = 0 } };
    }

    public flow measure(left: string, right: string, size: Size) -> ComposerLayout {
        if size.columns < 64 || size.rows < 18 || (left == "" && right == "") { return ComposerLayout::empty(); }
        let width = reading_width(size) - 3;
        var rows: Array<DraftRow> = [];
        var offset: usize = 0;
        for line in std.text.split_iter(left + right, "\n") {
            let source = if display_width(line).is_err() { Some(line) } else { None() };
            let visible = if source != None() { plain(line) } else { line };
            var start: usize = 0;
            for text in draft_rows(visible, width) {
                let row = if source == None() { DraftRow { text, offset = offset + start, source, skip = 0 } }
                    else { DraftRow { text, offset, source, skip = start } };
                rows = rows.push(row);
                start = start + text.length;
            }
            offset = offset + line.length + 1;
        }
        let height = std.math.min(rows.len(), std.math.min(8, size.rows / 3));
        let layout = ComposerLayout { rows, height, caret = Point { x = 0, y = 0 }, selected = false, first = 0 };
        return layout.relocate(left);
    }

    // A row starts at a grapheme boundary. Rows with tabs share a logical
    // line start, so find the last one and resolve its expanded offset below.
    flow row_at(self, at: usize) -> usize {
        var first: usize = 0;
        var end = self.rows.len();
        while first + 1 < end {
            let mid = first + (end - first) / 2;
            if self.rows.get(mid).unwrap().offset <= at { first = mid; } else { end = mid; }
        }
        return first;
    }

    flow relocate(self, left: string) -> ComposerLayout {
        var y = self.row_at(left.length);
        var row = self.rows.get(y).unwrap();
        var position = left.length - row.offset;
        if row.source != None() {
            position = plain(get_byte_slice(left, [row.offset, left.length)).unwrap()).length;
            while row.skip > position {
                y = y - 1;
                row = self.rows.get(y).unwrap();
            }
        }
        let prefix = get_byte_slice(row.text, [0, position - row.skip)).unwrap();
        let caret = Point { x = display_width(prefix).unwrap(), y };
        let first = if y < self.first { y } else if y >= self.first + self.height { y + 1 - self.height } else { self.first };
        return self { caret, first };
    }

    public flow update(self, measured: Draft, draft: Draft, size: Size, old_size: Size) -> ComposerLayout {
        if size == old_size && size.columns >= 64 && size.rows >= 18 {
            if measured == draft { return self; }
            if measured.left.length + measured.right.length == draft.left.length + draft.right.length
                && measured.left + measured.right == draft.left + draft.right {
                return self.relocate(draft.left);
            }
        }
        return ComposerLayout::measure(draft.left, draft.right, size);
    }

    public flow previous_start(self, at: usize) -> usize {
        if at == 0 { return 0; }
        return self.rows.get(self.row_at(at - 1)).unwrap().offset;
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
    // Keyboard motion, clicks and selection all use the same source offsets.
    flow byte_at(self, row: usize, column: usize, end_edge: bool, moving: bool) -> usize {
        let line = self.layout.rows.get(row).unwrap();
        let soft_end = moving && match self.layout.rows.get(row + 1) {
            Some(next) => next.skip > 0 || (line.source == None() && next.offset == line.offset + line.text.length),
            None() => false,
        };
        return line.source_byte(column, end_edge, soft_end);
    }

    flow position(self, size: Size, point: Point) -> Point {
        let x = reading_left(size) + 3;
        let y = size.rows - 1 - self.layout.height;
        return Point { x = if point.x < x { 0 } else { point.x - x }, y = self.layout.first + (point.y - y) };
    }

    public flow move_to(self, point: Point) -> Draft {
        let at = self.byte_at(point.y, point.x, false, true);
        let raw = self.left + self.right;
        return Draft { left = get_byte_slice(raw, [0, at)).unwrap(), right = get_byte_slice(raw, [at, raw.length)).unwrap() };
    }

    public flow click(self, size: Size, point: Point) -> Draft = self.move_to(self.position(size, point));

    public flow selection(self, size: Size, first: Point, last: Point) -> Option<DraftSlice> {
        if !self.layout.contains(size, first.x, first.y) || !self.layout.contains(size, last.x, last.y) { return None(); }
        let raw = self.left + self.right;
        let a = self.position(size, first);
        let b = self.position(size, last);
        let start = self.byte_at(a.y, a.x, false, false);
        let end = self.byte_at(b.y, b.x, true, false);
        let prefix = std.text.get_byte_slice(raw, [0, start)).unwrap();
        let text = std.text.get_byte_slice(raw, [start, end)).unwrap();
        let suffix = std.text.get_byte_slice(raw, [end, raw.length)).unwrap();
        return Some(DraftSlice { prefix, text, suffix });
    }
}

public flow composer(input: Painter, size: Size, layout: ComposerLayout, placeholder: string) -> Painter {
    var painter = input;
    let x = reading_left(size);
    let width = reading_width(size) - 3;
    let top = size.rows - 1 - layout.height;
    for (i, row) in layout.rows.iter().skip(layout.first).take(layout.height).enumerate() {
        let prefix = if i == 0 && layout.first > 0 { " ↑ " }
            else if i + 1 == layout.height && layout.first + layout.height < layout.rows.len() { " ↓ " }
            else if i == 0 { " ▸ " } else { "   " };
        // Clear a fixed span from the text origin. Keep the right edge aligned
        // with the guide and model bar, without adding spaces to the draft.
        painter = painter.put(x, top + i, prefix, painter.palette.accent, painter.palette.panel, false, width);
        let value = if placeholder != "" { clipped(placeholder, width) } else { row.text };
        let surface = if layout.selected { painter.palette.selected } else { painter.palette.panel };
        painter = painter.put(x + 3, top + i, value, painter.palette.ink, surface);
    }
    painter.append("\u{1b}[0m");
    return painter;
}

// Restored after every painted layer, including selection overlays. The terminal
// animates the insertion bar itself while the application sleeps.

public flow input_cursor(desk: Desk, size: Size, layout: ComposerLayout, editing: bool) -> bytes {
    if !editing || size.columns < 64 || size.rows < 18 || desk.pane == Pane::Graph || desk.picker != Picker::Closed
        || layout.caret.y < layout.first || layout.caret.y >= layout.first + layout.height {
        return "\u{1b}[?25l".utf8;
    }
    let y = size.rows - 1 - layout.height + (layout.caret.y - layout.first);
    let x = reading_left(size) + 3 + layout.caret.x;
    return ("\u{1b}[" + std.text.from_usize(y) + ";" + std.text.from_usize(x) + "H\u{1b}[?25h").utf8;
}

public flow placeholder(demo: bool, left: string, right: string, status: string) -> string {
    if demo { return "./gui/run PATH  ·  open a live workspace"; }
    if left != "" || right != "" { return ""; }
    if std.text.starts_with(status, "INPUT REQUESTED") { return " Your answer…"; }
    if std.text.starts_with(status, "READY") { return " Message Nomo…"; }
    return "";
}

public flow editor(
    desk: Desk, size: Size, left: string, right: string, status: string, palette: Palette, completion: usize = 0, clear_guide: bool = false, layout: ComposerLayout = ComposerLayout::empty()
) -> Frame {
    if size.columns < 64 || size.rows < 18 {
        return Frame::empty();
    }
    var painter = Painter { palette, prefix = "".utf8, text = TextBuilder::new(), rows = [] };
    if desk.picker == Picker::Folder || desk.picker == Picker::ModelName {
        let x = reading_left(size);
        painter = folder_editor(painter, desk.path, x, if desk.picker == Picker::ModelName { 12 } else { 8 }, reading_width(size));
    } else if desk.picker == Picker::Closed {
        if clear_guide || std.text.starts_with(left, "/") {
            painter = composer_guide(painter, desk, size, left, right, status, completion, layout.height);
        }
        painter = composer(painter, size, layout, placeholder(false, left, right, status));
    }
    return painter.finish();
}

public enum EditGroup { Separate, Typing, Erasing }

public type DraftEdits = { past: Array<Draft>, future: Array<Draft>, group: EditGroup, selected: bool };

impl DraftEdits {
    public flow empty() -> DraftEdits {
        return DraftEdits { past = [], future = [], group = EditGroup::Separate, selected = false };
    }

    public flow record(self, draft: Draft, group: EditGroup) -> DraftEdits {
        if group != EditGroup::Separate && group == self.group && !self.selected { return self; }
        let past = if self.past.len() == 64 { self.past.iter().skip(1).collect() } else { self.past };
        return DraftEdits { past = past.push(draft), future = [], group, selected = false };
    }

    public flow restore(self, draft: Draft, redo: bool) -> (DraftEdits, Draft) {
        let stack = if redo { self.future } else { self.past };
        if stack.is_empty() { return (self, draft); }
        let index = stack.len() - 1;
        let rest = stack.iter().take(index).collect();
        let edits = if redo { self { past = self.past.push(draft), future = rest } }
            else { self { past = rest, future = self.future.push(draft) } };
        return (edits { selected = false, group = EditGroup::Separate }, stack.get(index).unwrap());
    }
}

flow previous(text: string, start: usize) -> (string, string) {
    if text == "" { return ("", ""); }
    let tail = get_byte_slice(text, [start, text.length)).unwrap();
    let index = if std.text.is_ascii(tail) { text.length - 1 }
        else { let (index, _) = grapheme_indices(tail).last().unwrap(); start + index };
    return (get_byte_slice(text, [0, index)).unwrap(), get_byte_slice(text, [index, text.length)).unwrap());
}

public flow following(text: string) -> (string, string) {
    return match grapheme_indices(text).nth(0) {
        Some((_, part)) => (part, get_byte_slice(text, [part.length, text.length)).unwrap()),
        None() => ("", ""),
    };
}

// Read older pages only when the user navigates past the loaded transcript.

public flow transcript_wheel(event: TerminalEvent, size: Size, layout: ComposerLayout) -> Option<i32> {
    return match event {
        TerminalEvent::Mouse(mouse) => if layout.contains(size, mouse.column + 1, mouse.row + 1) { None() }
            else { nomo.adapters.tui.runtime.ports.wheel(mouse.kind) },
        _ => None(),
    };
}

public flow wheel_offset(offset: usize, rows: i32, count: usize = 3) -> usize {
    if rows < 0 { return offset + count; }
    if rows > 0 { return if offset > count { offset - count } else { 0 }; }
    return offset;
}

public type Composer = { draft: Draft, edits: DraftEdits };
impl Composer {
    public flow key(self, key: std.terminal.KeyCode, command: bool, start: usize) -> Composer {
        let old = self.draft;
        let draft = match key {
            KeyCode::Backspace => { let (left, _) = previous(old.left, start); old { left } },
            KeyCode::Delete => { let (_, right) = following(old.right); old { right } },
            KeyCode::Left => { let (left, part) = previous(old.left, start); Draft { left, right = part + old.right } },
            KeyCode::Right => { let (part, right) = following(old.right); Draft { left = old.left + part, right } },
            KeyCode::Home => Draft { left = "", right = old.left + old.right },
            KeyCode::End => Draft { left = old.left + old.right, right = "" },
            KeyCode::Char(value) => if command { old } else { old { left = old.left + std.text.from_char(value) } },
            _ => old,
        };
        return self { draft };
    }
}

public flow folder_editor(input: Painter, path: string, x: usize, y: usize, width: usize) -> Painter {
    var painter = input;
    painter = painter.put(x, y, fitted(path + "▏", width),
        input.palette.ink, input.palette.selected);
    return painter;
}

public type ComposerInput = { composer: Composer, consumed: bool, copy: Option<string>, reset_recall: bool };
impl Composer {
    public flow shortcut(self, key: KeyEvent) -> ComposerInput {
        let command = key.modifiers.contains(KeyModifier::Ctrl) || key.modifiers.contains(KeyModifier::Super);
        let result = ComposerInput { composer = self, consumed = true, copy = None(), reset_recall = false };
        if command && key.code == KeyCode::Char('a') {
            let edits = self.edits { selected = self.draft.left != "" || self.draft.right != "", group = EditGroup::Separate };
            return result { composer = self { edits } };
        }
        if command && self.edits.selected && (key.code == KeyCode::Char('c') || key.code == KeyCode::Char('x')) {
            let text = self.draft.left + self.draft.right;
            let cut = key.code == KeyCode::Char('x');
            let composer = if cut { self { draft = Draft { left = "", right = "" }, edits = self.edits.record(self.draft, EditGroup::Separate) } } else { self };
            return result { composer, copy = Some(text), reset_recall = cut };
        }
        if command && (key.code == KeyCode::Char('z') || key.code == KeyCode::Char('Z') || key.code == KeyCode::Char('y')) {
            let redo = key.code != KeyCode::Char('z') || key.modifiers.contains(KeyModifier::Shift);
            let (edits, draft) = self.edits.restore(self.draft, redo);
            return result { composer = self { edits, draft }, reset_recall = true };
        }
        if self.edits.selected && key.code == KeyCode::Escape { return result { composer = self { edits = self.edits { selected = false } } }; }
        return result { consumed = false };
    }
}

public enum CompletionInput { Pass, Move(usize), Accept(Composer) }

impl Composer {
    public flow matches(self, slice: DraftSlice) -> bool {
        return self.draft.left + self.draft.right == slice.prefix + slice.text + slice.suffix;
    }

    public flow cut(self, slice: DraftSlice) -> ComposerInput {
        let result = ComposerInput { composer = self, consumed = false, copy = None(), reset_recall = false };
        if slice.text == "" || !self.matches(slice) { return result; }
        return result { consumed = true, copy = Some(slice.text), reset_recall = true,
            composer = self { draft = Draft { left = slice.prefix, right = slice.suffix },
                edits = self.edits.record(self.draft, EditGroup::Separate) } };
    }

    public flow paste(self, text: string, replacement: Option<DraftSlice> = None()) -> Composer {
        let base = if self.edits.selected { Draft { left = "", right = "" } }
            else { replacement.filter(slice => self.matches(slice)).map(slice => Draft { left = slice.prefix, right = slice.suffix }).unwrap_or(self.draft) };
        return self { draft = base { left = base.left + text }, edits = self.edits.record(self.draft, EditGroup::Separate) };
    }

    public flow complete(self, key: KeyEvent, choices: Array<string>, selected: usize) -> CompletionInput {
        if choices.is_empty() { return CompletionInput::Pass; }
        let index = selected % choices.len();
        if key.code == KeyCode::Up || key.code == KeyCode::Down {
            let step = if key.code == KeyCode::Up { choices.len() - 1 } else { 1 };
            return CompletionInput::Move((index + step) % choices.len());
        }
        let name = choices.get(index).unwrap();
        if key.code == KeyCode::Tab || (key.code == KeyCode::Enter && self.draft.left != name && !key.modifiers.contains(KeyModifier::Shift)) {
            return CompletionInput::Accept(self { draft = Draft { left = name + " ", right = "" },
                edits = self.edits.record(self.draft, EditGroup::Separate) });
        }
        return CompletionInput::Pass;
    }

    // Navigation ends a typing group. Only actual mutations enter undo history.
    public flow checkpoint(self, before: Draft, key: KeyEvent, picker: bool) -> Composer {
        let movement = key.code == KeyCode::Left || key.code == KeyCode::Right || key.code == KeyCode::Home || key.code == KeyCode::End;
        if movement || picker { return self { edits = self.edits { group = EditGroup::Separate, selected = false } }; }
        if self.draft == before || (key.code == KeyCode::Enter && !key.modifiers.contains(KeyModifier::Shift)) { return self; }
        let command = key.modifiers.contains(KeyModifier::Ctrl) || key.modifiers.contains(KeyModifier::Super);
        let group = match key.code {
            KeyCode::Char(_) => if command { EditGroup::Separate } else { EditGroup::Typing },
            KeyCode::Backspace => EditGroup::Erasing,
            KeyCode::Delete => EditGroup::Erasing,
            _ => EditGroup::Separate,
        };
        return self { edits = self.edits.record(before, group) };
    }
}
