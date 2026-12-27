module nomo.adapters.tui.render.transcript;

import nomo.adapters.tui.render.layout.ChatRow;
import nomo.adapters.tui.core.ports.Desk;
import nomo.adapters.tui.render.canvas.Frame;
import nomo.adapters.tui.render.layout.IndexJob;
import nomo.adapters.tui.render.layout.LayoutJob;
import nomo.adapters.tui.render.layout.LinePage;
import nomo.adapters.tui.render.layout.LinePageInput;
import nomo.adapters.tui.render.layout.LinePageJob;
import nomo.adapters.tui.render.layout.MarkdownMemo;
import nomo.adapters.tui.render.canvas.PaintedRows;
import nomo.adapters.tui.render.theme.Palette;
import nomo.adapters.tui.core.ports.Pane;
import nomo.adapters.tui.render.layout.ParagraphPage;
import nomo.adapters.tui.core.ports.Picker;
import nomo.adapters.tui.render.canvas.RowId;
import nomo.adapters.tui.render.canvas.Size;
import std.text.TextBuilder;
import nomo.adapters.tui.core.ports.Turn;
import nomo.adapters.tui.render.canvas.Viewport;
import nomo.adapters.tui.render.layout.WrappedBlock;
import nomo.adapters.tui.render.layout.body_rows;
import nomo.adapters.tui.render.layout.chat_rows;
import nomo.adapters.tui.render.canvas.clipped;
import std.text.display_width;
import nomo.adapters.tui.core.session.duration_text;
import nomo.adapters.tui.render.canvas.escape;
import nomo.adapters.tui.render.canvas.fill_text;
import std.text.from_usize;
import nomo.adapters.tui.render.layout.includes_stream;
import nomo.adapters.tui.render.layout.is_table;
import nomo.adapters.tui.render.markdown.markdown_ansi;
import nomo.adapters.tui.render.layout.markdown_rows;
import nomo.adapters.tui.render.markdown as md;
import nomo.adapters.tui.render.layout.opening_rows;
import nomo.adapters.tui.render.layout.paragraph_job;
import nomo.adapters.tui.render.layout.prompt_width;
import nomo.adapters.tui.render.canvas.reading_left;
import nomo.adapters.tui.render.canvas.reading_width;
import nomo.adapters.tui.render.layout.regular_rows;
import nomo.adapters.tui.render.layout.row_color;
import nomo.adapters.tui.render.layout.row_surface;
import nomo.adapters.tui.render.layout.wrapped;

public type TranscriptCache = {
    catching_up: bool,
    turns: Array<Turn>,
    pending: string,
    lines: Array<string>,
    partial: string,
    activity: bool,
    columns: usize,
    ink: string,
    layout: TranscriptRows,
    paint: PaintedRows,
};

// The presenter advances the visible transcript while background layout jobs
// prepare bounded slices. A resize or edit reprojects the relevant viewport.

impl TranscriptCache {
    public flow layout_job(self) -> Option<LayoutJob> {
        match self.layout.indexing { Some(job) => { return Some(LayoutJob::Index(job)); }, None() => () }
        match self.layout.line_page { Some(job) => { return Some(LayoutJob::Lines(job)); }, None() => () }
        return self.layout.large.map(page => LayoutJob::Wrap(page.job));
    }
    public flow waiting(self) -> bool {
        match self.layout.indexing { Some(job) => { return job.waiting(); }, None() => () }
        match self.layout.line_page { Some(job) => { return job.waiting(); }, None() => () }
        return self.layout.large.map(page => page.job.waiting() && (page.published || page.job.available() == 0)).unwrap_or(false);
    }

    public flow previewing(self) -> bool = self.layout.large.map(page => page.preview > 0).unwrap_or(false);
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
    public flow shared_prefix(self, turns: Array<Turn>) -> Option<TranscriptPrefix> {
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
    public flow streaming_tail(self, desk: Desk, width: usize) -> Option<RowTail> {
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
        if size.columns < 64 || size.rows < 18 || latest.pane == Pane::Graph || latest.picker != Picker::Closed {
            return self;
        }
        let activity = latest.pane == Pane::Activity;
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
        var paint = TextBuilder::new();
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
        return desk { session = id, title, turns = self.turns, pending = "", earlier = 0, tool_before = -1, unresolved = [] };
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

    public flow window(self, size: Size, scroll: usize, height: usize) -> (usize, usize) {
        let end = self.layout.rows.length - self.limit(size, scroll, height);
        let start = if end > size.rows - 8 - height { end - (size.rows - 8 - height) } else { 0 };
        return (start, end);
    }

    public flow painted_rows(self, start: usize, end: usize, x: usize, y: usize) -> bytes {
        let home = escape() + from_usize(y) + ";" + from_usize(x) + "H";
        return home.utf8 + self.paint.slice(start, end);
    }

    public flow viewport(self, size: Size, scroll: usize, palette: Palette, base: Frame, height: usize, extending: bool = false, updated: bool = false) -> (bytes, Frame) {
        let (start, end) = self.window(size, scroll, height);
        let x = reading_left(size);
        let source: ? ~ nomo.adapters.tui.render.canvas.TextRows = TranscriptSurface { turns = self.turns, rows = self.layout.rows, activity = self.activity, palette };
        let view = Viewport { source, paint = Some(self.paint), start, count = end - start, capacity = size.rows - 8 - height, x, align_bottom = !self.activity };
        // Earlier rows are prepended above a stable bottom anchor. Write only the exposed strip.
        let stop = match base.body {
            Some(previous) => if extending && view.align_bottom && previous.x == x && previous.capacity == view.capacity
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
            Some(previous) => if view.align_bottom && previous.x == x && previous.capacity == view.capacity && previous.top() < view.top() {
                var cleared = TextBuilder::new();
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

public flow activity_rows(lines: Array<string>, partial: string, width: usize, needed: usize,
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

public flow pending_turn(desk: Desk) -> Turn {
    return Turn { reply_to = None(), id = desk.turns.iter().last().map(item => item.id + 1).unwrap_or(0),
        role = "user", text = desk.pending, sent_at = desk.pending_at, elapsed = None() };
}

public flow heading(turn: Turn, width: usize, offset: i128) -> ChatRow {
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
            Some(time) => nomo.adapters.tui.core.session.timestamp(time, offset),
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

public flow separator(turn: Turn) -> ChatRow {
    return ChatRow { paint = None(), source = None(), id = RowId { turn = turn.id, paragraph = turn.text.length + 2, line = 0 }, text = "", end_padding = 0, indent = 0, speaker = false, role = turn.role };
}

// Byte offsets are sufficient for paragraph indexing. Only accepted visual
// rows are decoded into strings; earlier transcript blocks remain unread.

public flow paragraph_starts(input: bytes, end: usize, block_size: usize) -> Array<usize> {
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

public flow whole_body(turn: Turn, input: bytes, width: usize, needed: usize) -> Option<Array<ChatRow>> {
    let measure = if turn.role == "user" { prompt_width(turn, width) } else { width };
    if input.length / (measure * 4) > needed { return None(); }
    return regular_rows(input, measure, true, Some(needed)).map(lines => chat_rows(turn, 1, width, measure, lines));
}

public flow turn_rows(turn: Turn, width: usize, offset: i128) -> Array<ChatRow> {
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

public type TranscriptRows = {
    memo: Option<MarkdownMemo>, index_preview: usize, indexing: Option<IndexJob>, line_page: Option<LinePageJob>, markdown: Array<md.Entry>, large: Option<ParagraphPage>,
    rows: Array<ChatRow>,
    remaining_turns: usize,
    // Next paragraph end in chat (UTF-8 bytes), or next log entry in Activity.
    cursor: Option<usize>,
    paragraphs: Array<usize>,
    remaining_paragraphs: usize,
};

public type TranscriptPrefix = { turns: usize, layout: TranscriptRows };

public type RowTail = { keep: usize, rows: Array<ChatRow>, memo: Option<MarkdownMemo> };

public enum ProjectionStep { Shape(usize), NextTurn, Wait }

// One resumable projection owns its cursor and pending layout work. Only the
// requested viewport is advanced; completed history and source ranges survive.
public type TranscriptProjector = {
    turns: Array<Turn>,
    session: string,
    utc_offset: i128,
    width: usize,
    needed: usize,
    colors: Palette,
    incremental: bool,
    was_streaming: bool,
    prefix: Option<TranscriptPrefix>,
    state: TranscriptRows,
    added: Array<ChatRow>,
    input: bytes,
    formatted_bytes: usize,
    openers: Array<usize>
};

impl TranscriptProjector {
    public flow occupied(self) -> usize = self.state.rows.length + self.added.length;

    public flow needs_rows(self) -> bool {
        return (self.state.index_preview > 0 || self.occupied() < self.needed)
            && (self.state.remaining_turns > 0 || self.state.cursor != None());
    }

    public flow current(self) -> Turn = self.turns[self.state.remaining_turns]?.unwrap();

    public flow reuse_prefix(self) -> Option<TranscriptRows> {
        if self.state.cursor != None() { return None(); }
        return self.prefix.filter(common => self.state.remaining_turns == common.turns).map(common => {
            let old = common.layout;
            return old { memo = self.state.memo.or_else(() => old.memo), rows = old.rows.extend(self.added.reverse()) };
        });
    }

    public flow remove_preview(self) -> TranscriptProjector {
        var projected = self;
        match projected.state.large {
            Some(page) => if page.preview > 0 && (!page.job.waiting() || (!page.published && page.job.available() > 0)) {
                projected.state = projected.state { rows = projected.state.rows.iter().skip(page.preview).collect(), large = Some(page { preview = 0 }) };
            } else { () },
            None() => (),
        }
        return projected;
    }

    // A completed short non-Markdown turn can be appended in one operation.
    public flow open_turn(self) -> (TranscriptProjector, bool, Option<md.Indexer>) {
        var projected = self;
        projected.state = projected.state { remaining_turns = projected.state.remaining_turns - 1, markdown = [] };
        let turn = projected.current();
        projected.input = turn.text.utf8;
        projected.added = projected.added.push(separator(turn));
        let remaining = projected.needed - (projected.occupied() - 1);
        var scanned: Option<md.Indexer> = None();
        if turn.role == "assistant" || turn.role == "streaming" {
            match projected.state.memo.filter(hit => hit.matches(projected.session, turn)) {
                Some(hit) => { projected.state = projected.state { markdown = hit.index.entries, remaining_paragraphs = hit.index.entries.length }; },
                None() => if projected.incremental && projected.input.length > (if turn.role == "streaming" { 2048 } else { 512 }) {
                    let job = IndexJob { turn, width = projected.width, capacity = projected.needed - projected.occupied(), colors = projected.colors,
                        streamed = projected.was_streaming && projected.state.remaining_turns + 1 == projected.turns.length,
                        page = None(), started = false, ready = false, opening = [], index = md.Indexer::empty() };
                    projected.state = projected.state { indexing = Some(job) };
                } else {
                    scanned = Some(md.Indexer::empty().advance(projected.input, projected.input.length).with_tables(projected.input));
                },
            }
        } else {
            match whole_body(turn, projected.input, projected.width, remaining) {
                Some(all) => {
                    projected.added = projected.added.extend(all.reverse()).push(heading(turn, projected.width, projected.utc_offset));
                    return (projected, true, None());
                },
                None() => (),
            }
        }
        projected.state = projected.state { cursor = Some(projected.input.length) };
        return (projected, false, scanned);
    }

    public flow consume_index(self, initial: Option<md.Indexer>) -> (TranscriptProjector, ProjectionStep) {
        var projected = self;
        var scanned = initial;
        var prepared: Option<LinePage> = None();
        var opening_count: usize = 0;
        match projected.state.indexing {
            Some(job) => {
                let opening = job.take_opening();
                if !opening.is_empty() {
                    projected.added = projected.added.extend(opening.reverse());
                    projected.state = projected.state { index_preview = opening.length };
                    return (projected, ProjectionStep::Wait);
                }
                scanned = job.result();
                if scanned == None() { return (projected, ProjectionStep::Wait); }
                prepared = job.formatted();
                projected.state = projected.state { indexing = None() };
            },
            None() => (),
        }
        let turn = projected.current();
        match scanned {
            Some(next) => {
                if projected.state.index_preview > 0 {
                    if next.entries.length == 1 && projected.incremental && projected.input.length >= 2048 {
                        opening_count = projected.state.index_preview;
                    } else {
                        projected.state = projected.state { rows = projected.state.rows.iter().skip(projected.state.index_preview).collect() };
                    }
                }
                let memo = if projected.input.length >= 1024 || turn.role == "streaming" {
                    Some(MarkdownMemo { session = projected.session, turn = turn.id, text = turn.text, index = next, wrapped = None() })
                } else { projected.state.memo };
                projected.state = projected.state { memo, index_preview = 0, markdown = next.entries, remaining_paragraphs = next.entries.length };
                match prepared {
                    Some(page) => {
                        projected.added = projected.added.extend(page.rows);
                        projected.state = projected.state { remaining_paragraphs = page.remaining,
                            cursor = if page.remaining == 0 { None() } else { Some(page.end) } };
                        if page.remaining == 0 {
                            projected.added = projected.added.push(heading(turn, projected.width, projected.utc_offset));
                            return (projected, ProjectionStep::NextTurn);
                        }
                    },
                    None() => (),
                }
                if opening_count == 0 && projected.occupied() >= projected.needed { return (projected, ProjectionStep::Wait); }
            },
            None() => (),
        }
        return (projected, ProjectionStep::Shape(opening_count));
    }

    // A line-page result is handed over once, then painted before further work.
    public flow consume_line_page(self) -> (TranscriptProjector, bool) {
        var projected = self;
        match projected.state.line_page {
            Some(job) => {
                match job.page() {
                    Some(page) => {
                        projected.added = projected.added.extend(page.rows);
                        projected.state = projected.state { remaining_paragraphs = page.remaining,
                            cursor = if page.remaining == 0 { None() } else { Some(page.end) }, line_page = None() };
                        if page.remaining == 0 { projected.added = projected.added.push(heading(projected.current(), projected.width, projected.utc_offset)); }
                    },
                    None() => (),
                }
                return (projected, true);
            },
            None() => { return (projected, false); },
        }
    }

    public flow advance_large(self, turn: Turn, block: md.Entry, start: usize, end: usize, opening_count: usize) -> (TranscriptProjector, bool) {
        var projected = self;
        let work = match projected.state.large {
            Some(page) => page,
            None() => {
                let stop = if projected.input[end - 1]?.unwrap() == 13 { end - 1 } else { end };
                let document = projected.state.memo.unwrap();
                let job = match document.wrapped.filter(hit => hit.width == projected.width && hit.entry == block) {
                    Some(hit) => hit.job,
                    None() => paragraph_job(turn, block, stop, projected.width, projected.colors),
                };
                projected.state = projected.state { memo = Some(document { wrapped = Some(WrappedBlock { entry = block, width = projected.width, job }) }) };
                let opening = if opening_count == 0 && job.waiting() && job.available() == 0 {
                    opening_rows(turn, projected.input, projected.width, start, stop, block, projected.needed - projected.occupied(), stop)
                } else { [] };
                projected.added = projected.added.extend(opening.reverse());
                ParagraphPage { job, remaining = None(), preview = opening_count + opening.length, published = false }
            },
        };
        let count = match work.job.count() {
            Some(value) => value,
            None() => {
                let available = work.job.available();
                let pending = if !work.published && available > 0 {
                    let limit = std.math.min(available, projected.needed - projected.occupied());
                    projected.added = projected.added.extend(work.job.page(0, limit).reverse());
                    work { preview = limit, published = true }
                } else { work };
                projected.state = projected.state { large = Some(pending) };
                return (projected, false);
            },
        };
        let last = work.remaining.unwrap_or(count);
        let take = std.math.min(last, std.math.min(4, projected.needed - projected.occupied()));
        let first = last - take;
        projected.added = projected.added.extend(work.job.page(first, last).reverse());
        projected.state = projected.state { large = if first > 0 { Some(work { remaining = Some(first) }) } else { None() } };
        return (projected, first == 0);
    }

    public flow advance_paragraph(self, opening_count: usize) -> (TranscriptProjector, bool) {
        var projected = self;
        let end = projected.state.cursor.unwrap();
        if projected.state.remaining_paragraphs == 0 {
            let paragraphs = paragraph_starts(projected.input, end, 2048);
            projected.state = projected.state { paragraphs, remaining_paragraphs = paragraphs.length };
        }
        let item = projected.state.remaining_paragraphs - 1;
        let entry = projected.state.markdown.get(item);
        let start = entry.map(line => line.at).unwrap_or_else(() => projected.state.paragraphs[item]?.unwrap());
        let turn = projected.current();
        let paging = projected.incremental && ((turn.role == "assistant" && projected.input.length >= 1024)
            || (turn.role == "streaming" && projected.input.length > 2048));
        let occupied = projected.occupied();
        if paging && entry != None() && ((end - start <= 256 && projected.state.remaining_paragraphs >= 4
            && projected.state.rows.length >= 4 && projected.needed >= occupied + 4) || (is_table(entry.unwrap()) && projected.needed > occupied)) {
            let job = LinePageJob { started = false, result = None(),
                input = LinePageInput { turn, entries = projected.state.markdown, remaining = projected.state.remaining_paragraphs, end,
                    width = projected.width, colors = projected.colors, capacity = std.math.min(projected.needed - occupied, 10) } };
            projected.state = projected.state { line_page = Some(job) };
            return (projected, false);
        }
        if paging && projected.formatted_bytes > 0 && projected.formatted_bytes + (end - start) > 256 { return (projected, false); }
        if projected.incremental && end - start >= 2048 && entry != None()
            && !is_table(entry.unwrap()) && entry.unwrap().block != md.Block::ThematicBreak {
            let (advanced, completed) = projected.advance_large(turn, entry.unwrap(), start, end, opening_count);
            projected = advanced;
            if !completed { return (projected, false); }
        } else {
            let body = match entry {
                Some(line) => {
                    if projected.openers.is_empty() && turn.role == "streaming" { projected.openers = md.inline_openers(); }
                    markdown_rows(turn, line, end, projected.width, projected.input, projected.state.markdown.get(item + 1), projected.openers)
                },
                None() => body_rows(turn, start + 1, projected.input[start, end)?.unwrap(), projected.width),
            };
            projected.added = projected.added.extend(body.reverse());
        }
        projected.state = projected.state { remaining_paragraphs = item, cursor = if start == 0 { None() } else { Some(start - 1) } };
        if start == 0 { projected.added = projected.added.push(heading(turn, projected.width, projected.utc_offset)); }
        if paging {
            projected.formatted_bytes = projected.formatted_bytes + (end - start) + 1;
            if start == 0 || projected.formatted_bytes >= 256 || projected.added.length >= 4 { return (projected, false); }
        }
        return (projected, true);
    }

    public flow finish_slice(self) -> TranscriptRows {
        return self.state { rows = self.added.reverse().extend(self.state.rows) };
    }
}

public flow transcript(desk: Desk, width: usize, needed: usize, colors: Palette, previous: Option<TranscriptRows> = None(), incremental: bool = false, remembered: Option<MarkdownMemo> = None(), prefix: Option<TranscriptPrefix> = None(), was_streaming: bool = false) -> TranscriptRows {
    let turns = if desk.pending == "" { desk.turns } else { desk.turns.push(pending_turn(desk)) };
    let state = previous.unwrap_or(TranscriptRows { memo = remembered, index_preview = 0, indexing = None(), line_page = None(), markdown = [], large = None(), rows = [], paragraphs = [], remaining_paragraphs = 0,
        remaining_turns = turns.length, cursor = None() });
    let input = if state.cursor != None() { turns[state.remaining_turns]?.unwrap().text.utf8 } else { "".utf8 };
    var projector = TranscriptProjector { turns, session = desk.session, utc_offset = desk.utc_offset, width, needed, colors,
        incremental, was_streaming, prefix, state, added = [], input, formatted_bytes = 0, openers = [] };
    projector = projector.remove_preview();
    while projector.needs_rows() {
        match projector.reuse_prefix() { Some(common) => { return common; }, None() => () }
        let scanned = if projector.state.cursor == None() {
            let (opened, completed, scanned) = projector.open_turn();
            projector = opened;
            if completed { continue; }
            scanned
        } else { None() };
        let (indexed, step) = projector.consume_index(scanned);
        projector = indexed;
        match step {
            ProjectionStep::NextTurn => { continue; },
            ProjectionStep::Wait => { break; },
            ProjectionStep::Shape(opening) => {
                let (paged, consumed) = projector.consume_line_page();
                projector = paged;
                if consumed { break; }
                let (advanced, proceed) = projector.advance_paragraph(opening);
                projector = advanced;
                if !proceed { break; }
            },
        }
    }
    return projector.finish_slice();
}

public type TranscriptSurface = { turns: Array<Turn>, rows: Array<nomo.adapters.tui.render.layout.ChatRow>, activity: bool, palette: Palette };
impl TranscriptSurface ~ nomo.adapters.tui.render.canvas.TextRows {
    flow id(self, index: usize) -> RowId = self.rows[index]?.unwrap().id;
    flow matches(self, index: usize, text: string) -> bool {
        let row = self.rows[index]?.unwrap();
        return fill_text(row.indent, ' ') + row.text == text;
    }
    flow columns(self, index: usize, x: usize) -> (usize, usize) {
        let row = self.rows[index]?.unwrap();
        let start = x + row.indent;
        return (start + (if row.end_padding > 0 { 1 } else { 0 }), start + nomo.adapters.tui.render.canvas.cell_width(row.text) - row.end_padding);
    }
    flow mapped_text(self, index: usize) -> Option<string> {
        let row = self.rows[index]?.unwrap();
        return if row.source != None() { Some(row.text) } else { None() };
    }
    flow source(self, index: usize, a: usize, b: usize) -> Option<nomo.adapters.tui.render.canvas.SourceSlice> {
        let row = self.rows[index]?.unwrap();
        return row.source.and_then(source => self.turns.iter().find(turn => turn.id == row.id.turn).map(turn =>
            nomo.adapters.tui.render.canvas.SourceSlice { document = turn.id, raw = turn.text, first = source.edge(a, false), last = source.edge(b, true) }));
    }
    flow spans(self, index: usize, x: usize) -> Array<nomo.adapters.tui.render.canvas.Span> {
        let row = self.rows[index]?.unwrap();
        let color = row_color(row, self.activity, self.palette);
        let style = escape() + (if row.speaker { "0;1;" } else { "0;" }) + color + ";" + row_surface(row, self.palette) + "m";
        return match row.source {
            Some(source) => {
                var spans: Array<nomo.adapters.tui.render.canvas.Span> = [];
                var column = x;
                for part in source.fragments(row.text) {
                    spans = spans.push(nomo.adapters.tui.render.canvas.Span { x = column, text = part.text,
                        style = escape() + "0;" + md.color(part.ink, self.palette) + ";49m", erased = 0 });
                    column = column + nomo.adapters.tui.render.canvas.cell_width(part.text);
                }
                spans
            },
            None() => [nomo.adapters.tui.render.canvas.Span { x = x + row.indent, text = row.text, style, erased = 0 }],
        };
    }
}
