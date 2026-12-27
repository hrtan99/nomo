module nomo.adapters.tui.render.layout;

import std.collections.Map;
import nomo.adapters.tui.render.theme.Palette;
import nomo.adapters.tui.render.canvas.RowId;
import nomo.adapters.tui.render.text_layout.SoftRow;
import std.text.TextBuilder;
import nomo.adapters.tui.core.ports.Turn;
import nomo.adapters.tui.render.text_layout.bulk_wrap;
import std.text.chars;
import std.text.display_width;
import nomo.adapters.tui.render.canvas.fill_text;
import nomo.adapters.tui.render.canvas.has_terminal_control;
import nomo.adapters.tui.render.markdown.markdown_ansi;
import nomo.adapters.tui.render.markdown as md;
import nomo.adapters.tui.render.canvas.plain;
import nomo.adapters.tui.render.markdown_table as table;

public type MeasuredLine = { text: string, cells: usize, paragraph: usize, offset: usize };

public type GlyphSize = { bytes: usize, cells: usize };

// Ordinary bases can be measured independently when adjacent to another
// ordinary base. All other scalars need grapheme segmentation with context.

public type Base = { bytes: usize, cells: usize, scalar: u128 };

public flow base_size(input: bytes, at: usize, first: u8) -> Base ![Error<std.runtime.error.IndexError>] {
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

public flow span_text(text: string, input: bytes, first: usize, end: usize) -> string {
    if first == 0 && end == input.length && end == text.length { return text; }
    return std.codec.text.utf8_decode(input[first, end)?.unwrap(), std.codec.text.Strict).unwrap();
}

public flow measure_clusters(text: string) -> Option<Array<GlyphSize>> {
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

public type MeasuredBreak = { at: usize, end: usize, cells: usize };

public type MeasuredWindow = { rows: Array<MeasuredBreak>, glyphs: Map<bytes, Array<GlyphSize>> };

public flow measure_window(text: string, input: bytes, first: usize, end: usize, columns: usize, prose: bool, wrap_words: Option<bool>,
    preceding: Map<bytes, Array<GlyphSize>>) -> Option<MeasuredWindow> ![Error<std.runtime.error.IndexError>] {
    if first == end {
        return Some(MeasuredWindow { rows = [MeasuredBreak { at = first, end, cells = 0 }], glyphs = Map::new() });
    }
    let words = wrap_words.unwrap_or(prose && input[first] != 32);
    var rows: Array<MeasuredBreak> = [];
    var offset = first;
    var start = first;
    var used: usize = 0;
    var space_end = first;
    var before_space: usize = 0;
    var groups: Map<bytes, Array<GlyphSize>> = Map::new();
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

public flow layout_rows(text: string, input: bytes, columns: usize, prose: bool, wrap_words: Option<bool> = None()) -> Option<Array<MeasuredLine>> {
    return measure_window(text, input, 0, input.length, columns, prose, wrap_words, Map::new())?.unwrap().map(window =>
        window.rows.iter().map(row => MeasuredLine {
            text = span_text(text, input, row.at, row.end), cells = row.cells, paragraph = 0, offset = row.at
        }).collect()
    );
}

public type FittedRow = { text: string, end: usize, next: usize, cells: usize, inspected: usize };

// A soft break needs at most the first overflowing glyph. Remember how far
// the decision looked so identical input windows may reuse the complete row.

public flow fit_bases(input: bytes, start: usize, columns: usize, prose: bool, words: bool, materialize: bool = true) -> Option<FittedRow> ![Error<std.runtime.error.IndexError>] {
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

public type SavedLine = { prefix: bytes, line: MeasuredLine, advance: usize, words: bool };

public flow regular_rows(input: bytes, columns: usize, prose: bool, row_limit: Option<usize> = None()) -> Option<Array<MeasuredLine>> {
    let end = input.length;
    var words = prose && end > 0 && input[0]?.unwrap() != 32;
    var paragraph: usize = 0;
    let window = columns * 4 + 8;
    let cacheable = end > window;
    let budget = row_limit.unwrap_or(usize::maximum());
    var saved: Array<Option<SavedLine>> = if cacheable { Array::repeat(256, None()) } else { [] };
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

public flow paragraph_rows(source: string, input: bytes, columns: usize, prose: bool) -> Array<MeasuredLine> {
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

public flow wrap_line(raw: string, columns: usize, prose: bool) -> Array<string> {
    return paragraph_rows(raw, raw.utf8, columns, prose).iter().map(line => line.text).collect();
}

// The prompt has a compact, right-aligned surface; the response owns the reading column.

public flow prompt_width(turn: Turn, width: usize) -> usize {
    let maximum = width * 3 / 4 - 2;
    if turn.text.length <= maximum && !std.text.contains(turn.text, "\n") {
        match display_width(turn.text) {
            Ok(cells) => { return if cells < 5 { 5 } else { cells }; },
            Err(_) => (),
        }
    }
    return maximum;
}

public flow body_rows(turn: Turn, paragraph: usize, input: bytes, width: usize) -> Array<ChatRow> {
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

public type MarkdownStrip = { text: TextBuilder, pieces: Array<md.Piece>, first: usize };

impl MarkdownStrip {
    public flow new(first: usize) -> MarkdownStrip { return MarkdownStrip { text = TextBuilder::new(), pieces = [], first }; }
    public flow put(var self, value: string, first: usize, content: usize, last: usize, ink: md.Ink, replaced: bool) -> unit {
        if value == "" { return; }
        let at = self.text.len_bytes();
        var builder = self.text;
        builder.append(value);
        let piece = md.Piece { at, end = at + value.length, text = value, first, content, last, ink, replaced };
        self = self { text = builder, pieces = self.pieces.push(piece) };
    }
    public flow decor(var self, value: string, first: usize, last: usize) -> unit {
        self.put(value, first, first, last, md.Ink::Fence, true);
    }
    public flow finish(self, turn: Turn, entry: md.Entry, line: usize, last: usize) -> ChatRow {
        let text = self.text.build();
        let source = md.SourceRow { base = entry.at, raw_start = self.first, start = 0, visible_size = text.length,
            raw_size = last, pieces = self.pieces, ink = md.Ink::Body };
        return ChatRow { text, source = Some(source), paint = None(), id = RowId { turn = turn.id, paragraph = entry.at + 1, line },
            end_padding = 0, indent = 0, speaker = false, role = turn.role };
    }
}

public flow table_border(turn: Turn, entry: md.Entry, line: usize, first: usize, last: usize,
    sizes: Array<usize>, left: string, joint: string, right: string) -> ChatRow {
    var strip = MarkdownStrip::new(first);
    let spans = sizes.iter().map(n => fill_text(n + 2, '─')).collect();
    strip.decor(left + std.text.join(spans, joint) + right, first, last);
    return strip.finish(turn, entry, line, last);
}

// Advance through the cells in source order even when one cell needs several
// screen rows. A selection spanning a soft break is still one Markdown range.

public flow table_rows(turn: Turn, entry: md.Entry, raw: string, width: usize, kind: table.RowKind, columns: Array<table.Column>, last_row: bool) -> Array<ChatRow> {
    let fitted = table.widths(columns, width);
    let stacked = fitted.is_empty();
    let sizes = if stacked { [width - 4] } else { fitted };
    if kind == table.RowKind::Rule {
        return if last_row { [table_border(turn, entry, 0, 0, raw.length, sizes, "└", "┴", "┘")] }
            else { [table_border(turn, entry, 0, 0, raw.length, sizes, "├", "┼", "┤")] };
    }
    let input = raw.utf8;
    let cells = table.cells(input, 0, raw.length)?.unwrap();
    var rows: Array<ChatRow> = [];
    if kind == table.RowKind::Header {
        rows = rows.push(table_border(turn, entry, 0, 0, 0, sizes, "┌", "┬", "┐"));
    }
    var strip = MarkdownStrip::new(0);
    var previous: usize = 0;
    for (i, column) in columns.iter().enumerate() {
        let cell = cells.get(i).unwrap_or(table.Cell { first = raw.length, last = raw.length });
        let room = sizes[if stacked { 0 } else { i }]?.unwrap();
        let ink = if kind == table.RowKind::Header { md.Ink::Strong } else { md.Ink::Body };
        let value = span_text(raw, input, cell.first, cell.last);
        let inline = md.project(value, md.Block::Inline);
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
                strip = MarkdownStrip::new(previous);
                strip.decor(before, previous, previous);
            }
            strip.decor("│ ", previous, if n == 0 { cell.first } else { previous });
            let padding = room - body.cells;
            let left = if stacked || column.alignment == table.Alignment::Left { 0 }
                else if column.alignment == table.Alignment::Center { padding / 2 } else { padding };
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
                    strip.put(part, first, content, last, if p.ink == md.Ink::Body { ink } else { p.ink }, p.replaced);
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

public flow markdown_rows(turn: Turn, entry: md.Entry, end: usize, width: usize, input: bytes, following: Option<md.Entry> = None(), openers: Array<usize> = []) -> Array<ChatRow> {
    let stop = if end > entry.at && input[end - 1]?.unwrap() == 13 { end - 1 } else { end };
    let source_size = stop - entry.at;
    if entry.block == md.Block::ThematicBreak {
        var strip = MarkdownStrip::new(0);
        strip.decor(fill_text(width, '─'), 0, source_size);
        return [strip.finish(turn, entry, 0, source_size)];
    }
    let raw = span_text(turn.text, input, entry.at, stop);
    let safe = if entry.controls { markdown_safe(raw) } else { raw };
    return match entry.block {
        md.Block::Table(kind, columns) => table_rows(turn, entry, safe, width, kind, columns, !following.map(is_table).unwrap_or(false)),
        _ => projected_rows(turn, entry, source_size, width, md.project(safe, entry.block, openers)),
    };
}

public flow paragraph_width(width: usize, ink: md.Ink) -> usize {
    return if ink == md.Ink::Quote && width > 2 { width - 2 } else { width };
}

public flow projected_rows(turn: Turn, entry: md.Entry, source_size: usize, width: usize, paragraph: md.Line) -> Array<ChatRow> {
    let text = paragraph.text;
    let columns = paragraph_width(width, paragraph.ink);
    if text.length <= columns {
        let body = MeasuredLine { text, offset = 0, cells = 0, paragraph = 0 };
        return [styled_row(turn, entry, source_size, text.length, paragraph.ink, body, 0, paragraph.pieces)];
    }
    let lines = paragraph_rows(text, text.utf8, columns, entry.block == md.Block::Prose || paragraph.ink == md.Ink::Quote);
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

public flow opening_rows(turn: Turn, input: bytes, width: usize, start: usize, end: usize,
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
        if block.block == md.Block::Opening || block.block == md.Block::Closing { return []; }
        let raw = span_text(turn.text, input, start, stop);
        let (line, consumed) = md.prefix(if block.controls { markdown_safe(raw) } else { raw }, block.block);
        if line.text == "" { return []; }
        let partial = projected_rows(turn, block, consumed, width, line);
        partial.iter().take(partial.length - 1).collect()
    };
    return rows.iter().take(capacity).map(row => row { id = row.id { line = usize::maximum() / 2 + row.id.line } }).collect();
}

public flow markdown_row(turn: Turn, entry: md.Entry, source_size: usize, paragraph: md.Line, body: MeasuredLine, line: usize, cursor: usize) -> (ChatRow, usize) {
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

public flow styled_row(turn: Turn, entry: md.Entry, source_size: usize, visible: usize, ink: md.Ink, body: MeasuredLine, line: usize, pieces: Array<md.Piece>) -> ChatRow {
    let source = md.SourceRow { base = entry.at, raw_start = 0, start = body.offset, visible_size = visible,
        raw_size = source_size, ink, pieces };
    return ChatRow { paint = None(), source = Some(source), id = RowId { turn = turn.id, paragraph = entry.at + 1, line },
        text = if ink == md.Ink::Quote { "│ " + body.text } else { body.text }, end_padding = 0, indent = 0, speaker = false, role = turn.role };
}

// The worker indexes soft breaks. Only rows requested by the terminal get a
// string, styled spans and a source selection map.

public type IndexedParagraph = { line: md.PagedLine, bytes: bytes, breaks: Array<SoftRow> };

public flow paragraph_text(turn: Turn, entry: md.Entry, end: usize) -> string {
    if !entry.controls && entry.at == 0 && end == turn.text.length { return turn.text; }
    let input = turn.text.utf8;
    var text = TextBuilder::new();
    var start = entry.at;
    while start < end {
        var stop = std.math.min(end, start + 256);
        while stop < end && input[stop]?.unwrap() >= 128 && input[stop]?.unwrap() < 192 { stop = stop + 1; }
        let part = span_text(turn.text, input, start, stop);
        text.append(if entry.controls { markdown_safe(part) } else { part });
        start = stop;
        if start < end { perform std.task.Async::yield(); }
    }
    return text.build();
}

// Keep the parsed text and its style pages out of the per-row cursor.

public flow wrap_until(text: string, input: bytes, width: usize, prose: bool,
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

public flow wrap_content(text: string, input: bytes, width: usize, prose: bool,
    first: usize, previous: Array<SoftRow>, limit: usize) -> (Array<SoftRow>, usize) ![Error<std.runtime.error.IndexError>] {
    if first == input.length && !previous.is_empty() { return (previous, first); }
    let words = prose && input.get(0).unwrap_or(0) != 32;
    var at = first;
    var breaks = previous;
    let initial_window = std.math.max(512, width * 8);
    var window = initial_window;
    var preceding: Map<bytes, Array<GlyphSize>> = Map::new();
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
                    perform std.task.Async::yield();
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
        perform std.task.Async::yield();
    }
    return (breaks, at);
}

public type ParagraphInput = { turn: Turn, entry: md.Entry, end: usize, width: usize, colors: Palette };

public agent ParagraphJob = {
    input: ParagraphInput, started: bool, row_count: Option<usize>, opening: Array<ChatRow>, resume_at: usize, result: Option<IndexedParagraph>
};

public flow paragraph_job(turn: Turn, entry: md.Entry, end: usize, width: usize, colors: Palette) -> ParagraphJob {
    return ParagraphJob { input = ParagraphInput { turn, entry, end, width, colors }, started = false, row_count = None(), opening = [], resume_at = 0, result = None() };
}

impl ParagraphJob {
    public flow claim(var self) -> bool {
        if self.started { return false; }
        self.started = true;
        return true;
    }
    public flow source(self) -> ParagraphInput = self.input;
    public flow publish_opening(var self, paragraph: IndexedParagraph, next: usize, rows: Array<ChatRow>) -> unit {
        self.result = Some(paragraph);
        self.opening = rows;
        self.resume_at = next;
    }
    public flow resume_point(self) -> (usize, Array<SoftRow>) {
        return (self.resume_at, self.result.map(index => index.breaks).unwrap_or([]));
    }
    public flow available(self) -> usize = self.opening.length;
    public flow finish(var self, paragraph: IndexedParagraph) -> unit {
        self.result = Some(paragraph);
        self.row_count = Some(paragraph.breaks.length);
        self.opening = [];
    }
    public flow count(self) -> Option<usize> = self.row_count;
    public flow page(self, first: usize, last: usize) -> Array<ChatRow> {
        if self.row_count == None() {
            if first == 0 && last == self.opening.length { return self.opening; }
            return self.opening[first, last)?.unwrap().iter().collect();
        }
        return paragraph_page(self.input, self.result.unwrap(), first, last);
    }
    public flow waiting(self) -> bool = self.row_count == None();
}

public flow paragraph_page(work: ParagraphInput, paragraph: IndexedParagraph, first: usize, last: usize) -> Array<ChatRow> {
    if first == last { return []; }
    let line = paragraph.line;
    let turn = work.turn { text = "" };
    var page = line.first_page(paragraph.breaks[first]?.unwrap().at);
    var rows: Array<ChatRow> = [];
    var i = first;
    while i < last {
        let row = paragraph.breaks[i]?.unwrap();
        var text = TextBuilder::new();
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

public type ParagraphPage = { job: ParagraphJob, remaining: Option<usize>, preview: usize, published: bool };

public flow format_paragraph(job: ParagraphJob, trace: bool, session: string, notify: () -> unit ![]) -> unit {
    let work = job.source();
    let raw = paragraph_text(work.turn, work.entry, work.end);
    let prose = work.entry.block == md.Block::Prose || work.entry.block == md.Block::QuoteContinuation;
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
            // adopt them without shaping a complete opening during its input dispatch.
            var rows: Array<ChatRow> = [];
            while rows.length < count {
                let end = std.math.min(rows.length + 2, count);
                rows = rows.extend(prepare_styles(paragraph_page(work, paragraph, rows.length, end), work.colors));
                if end < count { perform std.task.Async::yield(); }
            }
            job.publish_opening(paragraph, opening[count]?.unwrap().at, rows);
            notify();
        }
    });
    let (resume_at, breaks) = job.resume_point();
    let bytes = line.text.utf8;
    let (all, _) = wrap_until(line.text, bytes, paragraph_width(work.width, line.ink), prose, resume_at, breaks, usize::maximum());
    job.finish(IndexedParagraph { line, bytes, breaks = all });
}

// Preserve source byte coordinates while making terminal controls inert.

public flow markdown_safe(raw: string) -> string {
    if !has_terminal_control(raw) { return raw; }
    return string { scalars = chars(raw).map(c => {
        let n = c.to_u32();
        if n < 32 || n == 127 { return ' '; }
        if n < 160 && n >= 128 { return '·'; }
        if n == 8232 || n == 8233 { return '␤'; }
        return c;
    }).collect() };
}

public flow chat_rows(turn: Turn, first: usize, width: usize, measure: usize, wrapped: Array<MeasuredLine>) -> Array<ChatRow> {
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

public flow wrapped(lines: Array<string>, columns: usize) -> Array<string> {
    var result: Array<string> = [];
    for raw in lines.iter().flat_map(raw => std.text.split_iter(raw, "\n")) {
        result = result.extend(wrap_line(raw, columns, false));
    }
    return result;
}

// Reserve a line for the official Host prompt and its line editor in the current conversation.

public flow prepare_styles(rows: Array<ChatRow>, colors: Palette) -> Array<ChatRow> {
    return rows.iter().map(row => row { paint = row.source.map(source =>
        RowPaint { ink = colors.ink, ansi = markdown_ansi(source, row.text, colors) }) }).collect();
}
// A newly saved prompt changes the transcript but leaves the preceding
// answer intact. Reuse its index and paragraph job across those snapshots.

public type WrappedBlock = { entry: md.Entry, width: usize, job: ParagraphJob };

public type MarkdownMemo = { session: string, turn: usize, text: string, index: md.Indexer, wrapped: Option<WrappedBlock> };

impl MarkdownMemo {
    public flow matches(self, session: string, turn: Turn) -> bool {
        return self.session == session && self.turn == turn.id && self.text == turn.text;
    }
}
// The worker publishes selectable opening rows while scanning for later
// paragraphs. Both the first Markdown projection and the index stay off the input loop.

public agent IndexJob = {
    turn: Turn, width: usize, capacity: usize, colors: Palette, started: bool, ready: bool,
    opening: Array<ChatRow>, index: md.Indexer, streamed: bool, page: Option<LinePage>
};

impl IndexJob {
    public flow claim(var self) -> bool {
        if self.started { return false; }
        self.started = true;
        return true;
    }
    public flow waiting(self) -> bool = !self.ready && self.opening.is_empty();
    public flow take_opening(var self) -> Array<ChatRow> {
        let rows = self.opening;
        self.opening = [];
        return rows;
    }
    public flow result(self) -> Option<md.Indexer> { return if self.ready { Some(self.index) } else { None() }; }
    public flow source(self) -> (Turn, usize, usize, Palette, bool) { return (self.turn, self.width, self.capacity, self.colors, self.streamed); }
    public flow publish(var self, rows: Array<ChatRow>) -> unit { self.opening = rows; }
    public flow complete(var self, index: md.Indexer, page: Option<LinePage>) -> unit { self.index = index; self.page = page; self.ready = true; }
    public flow formatted(self) -> Option<LinePage> = self.page;
}

public flow format_index(job: IndexJob, notify: () -> unit ![]) -> unit {
    let (turn, width, capacity, colors, streamed) = job.source();
    let input = turn.text.utf8;
    let budget: usize = if streamed && input.length <= 2048 { input.length } else { 512 };
    var index = md.Indexer::empty().advance(input, budget);
    if !streamed && capacity > 0 {
        let first = index.opening(input);
        let end = index.entries.get(1).map(line => line.at - 1)
            .unwrap_or(if index.entries.is_empty() { input.length } else { index.start - 1 });
        let scanned = std.math.min(index.offset, end);
        // A header acquires its column widths from the following delimiter
        // and body. Keep the existing frame until those rows are classified.
        if first.block != md.Block::Prose || !table.has_divider(input, 0, scanned)?.unwrap() {
            let rows = opening_rows(turn, input, width, 0, end, first, capacity, scanned);
            job.publish(prepare_styles(rows, colors));
            notify();
        }
    }
    while index.offset < input.length {
        perform std.task.Async::yield();
        index = index.advance(input, 512);
    }
    var tables = index.table_scan();
    while tables.next < tables.entries.length {
        tables = tables.advance(input);
        if tables.next < tables.entries.length { perform std.task.Async::yield(); }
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

public type LinePage = { rows: Array<ChatRow>, remaining: usize, end: usize };

public type LinePageInput = { turn: Turn, entries: Array<md.Entry>, remaining: usize, end: usize, width: usize, capacity: usize, colors: Palette };

public agent LinePageJob = { input: LinePageInput, started: bool, result: Option<LinePage> };

impl LinePageJob {
    public flow claim(var self) -> bool {
        if self.started { return false; }
        self.started = true;
        return true;
    }
    public flow waiting(self) -> bool = self.result == None();
    public flow page(self) -> Option<LinePage> = self.result;
    public flow request(self) -> LinePageInput = self.input;
    public flow finish(var self, page: LinePage) -> unit { self.result = Some(page); }
}

public flow is_table(entry: md.Entry) -> bool { return match entry.block { md.Block::Table(_, _) => true, _ => false }; }

public flow shape_lines(work: LinePageInput) -> LinePage {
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
            perform std.task.Async::yield();
            slice_end = end;
            slice_rows = rows.length;
        }
    }
    return LinePage { rows, remaining, end };
}

public enum LayoutJob { Index(IndexJob), Wrap(ParagraphJob), Lines(LinePageJob) }

impl LayoutJob {
    public flow claim(self) -> bool {
        return match self { LayoutJob::Index(job) => job.claim(), LayoutJob::Wrap(job) => job.claim(), LayoutJob::Lines(job) => job.claim() };
    }
    public flow run(self, trace: bool, session: string, notify: () -> unit ![] = () => ()) -> unit {
        let stage = if trace {
            match self { LayoutJob::Index(_) => "markdown.index", LayoutJob::Wrap(_) => "markdown.paragraph", LayoutJob::Lines(_) => "markdown.lines" }
        } else { "" };
        match self {
            LayoutJob::Index(job) => format_index(job, notify),
            LayoutJob::Wrap(job) => format_paragraph(job, trace, session, notify),
            LayoutJob::Lines(job) => {
                let page = shape_lines(job.request());
                job.finish(page);
            },
        }
        notify();
    }
}

public flow includes_stream(text: string, prefix: string) -> bool {
    if prefix.length > text.length { return false; }
    return text.utf8[0, prefix.length)?.unwrap() == prefix.utf8;
}

public type RowPaint = { ink: string, ansi: string };

public type ChatRow = { paint: Option<RowPaint>, source: Option<md.SourceRow>, id: RowId, text: string, end_padding: usize, indent: usize, speaker: bool, role: string };

public flow row_surface(row: ChatRow, palette: Palette) -> string {
    return if row.role == "user" && !row.speaker && row.text != "" { palette.selected } else { "49" };
}

public flow row_color(row: ChatRow, activity: bool, palette: Palette) -> string {
    return if row.role == "error" || row.role == "operation_error" || row.role == "tool_error" { palette.failed }
        else if row.speaker { if row.role == "assistant" { palette.accent } else { palette.secondary } }
        else if activity && std.text.starts_with(row.text, "[ERROR") { palette.failed }
        else { palette.ink };
}
