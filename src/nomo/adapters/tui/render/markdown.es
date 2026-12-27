module nomo.adapters.tui.render.markdown;

import nomo.adapters.tui.render.theme.Palette;
import std.text.TextBuilder;
import std.text.get_byte_slice;
import nomo.adapters.tui.render.markdown_table as table;

public enum Block { Prose, ThematicBreak, QuoteContinuation, Verbatim, Opening, Closing, Inline, Table(table.RowKind, Array<table.Column>) }

public enum Ink { Body, Heading, Quote, Marker, Strong, Emphasis, Code, Link, Fence }

public type Entry = { at: usize, block: Block, controls: bool };

public type Fence = { byte: u8, count: usize };

public flow byte_at(input: bytes, at: usize) -> u8 = input.get(at).unwrap_or(0);

public flow repeat_end(input: bytes, at: usize, byte: u8, stop: usize) -> usize ![Error<std.runtime.error.IndexError>] {
    var end = at;
    while end < stop && input[end] == byte { end = end + 1; }
    return end;
}

flow block_line(input: bytes, at: usize, end: usize, open: Option<Fence>) -> (Block, Option<Fence>) {
    let normal = if open == None() { Block::Prose } else { Block::Verbatim };
    var i = at;
    while i < end && i - at < 3 && byte_at(input, i) == 32 { i = i + 1; }
    let marker = byte_at(input, i);
    if open == None() && (marker == 45 || marker == 42 || marker == 95)
        && (end == input.length || byte_at(input, end) == 10) && thematic_break(input, i, end, marker) {
        return (Block::ThematicBreak, None());
    }
    if marker != 96 && marker != 126 { return (normal, open); }
    let after = repeat_end(input, i, marker, end)?.unwrap();
    let count = after - i;
    if count < 3 { return (normal, open); }
    match open {
        Some(fence) => {
            if marker != fence.byte || count < fence.count { return (normal, open); }
            var tail = after;
            while tail < end {
                let byte = byte_at(input, tail);
                if byte != 32 && byte != 9 && byte != 13 { return (normal, open); }
                tail = tail + 1;
            }
            return (Block::Closing, None());
        },
        None() => { return (Block::Opening, Some(Fence { byte = marker, count })); },
    }
}

// A paragraph inside a quote may continue on the next source line without
// repeating the marker. Keep this bit at the start of the unfinished line.

public flow quote_prefix(input: bytes, start: usize, end: usize) -> usize {
    var at = start;
    while at < end && at - start < 3 && byte_at(input, at) == 32 { at = at + 1; }
    if at == end || byte_at(input, at) != 62 { return 0; }
    at = at + 1;
    if at < end && (byte_at(input, at) == 32 || byte_at(input, at) == 9) { at = at + 1; }
    return at - start;
}

// A break ends a lazy quote continuation and takes precedence over list markers.
flow thematic_break(input: bytes, start: usize, stop: usize, marker: u8) -> bool {
    let end = if stop > start && byte_at(input, stop - 1) == 13 { stop - 1 } else { stop };
    var at = start;
    var count: usize = 0;
    while at < end {
        let byte = byte_at(input, at);
        if byte == marker { count = count + 1; }
        else if byte != 32 && byte != 9 { return false; }
        at = at + 1;
    }
    return count >= 3;
}

public flow quote_line(input: bytes, start: usize, stop: usize, block: Block, previous: bool) -> (Block, bool) {
    if block != Block::Prose { return (block, false); }
    let end = if stop > start && byte_at(input, stop - 1) == 13 { stop - 1 } else { stop };
    let prefix = quote_prefix(input, start, end);
    if prefix == 0 && !previous { return (block, false); }
    var at = start + prefix;
    while at < end && (byte_at(input, at) == 32 || byte_at(input, at) == 9) { at = at + 1; }
    if at == end { return (block, false); }
    if prefix > 0 { return (block, true); }
    let first = byte_at(input, at);
    if first == 35 || ((first == 45 || first == 42 || first == 43) && byte_at(input, at + 1) == 32) { return (block, false); }
    return (Block::QuoteContinuation, true);
}

public type Indexer = {
    offset: usize, start: usize, entries: Array<Entry>,
    flags: Array<usize>, open: Option<Fence>, quoted: bool, controls: bool, tables: bool, pages: List<Array<Entry>>,
};

impl Indexer {
    public flow empty() -> Indexer { return Indexer { offset = 0, start = 0, flags = [], open = None(), quoted = false, controls = false, tables = false, pages = [], entries = [] }; }

    public flow table_scan(self) -> TableScan {
        return TableScan { entries = self.entries, next = if self.tables { 0 } else { self.entries.length }, active = [] };
    }

    public flow with_tables(self, input: bytes) -> Indexer {
        var scan = self.table_scan();
        while scan.next < scan.entries.length { scan = scan.advance(input); }
        return self.indexed(scan);
    }
    public flow indexed(self, scan: TableScan) -> Indexer {
        return self { entries = scan.entries };
    }

    // The scanner retains the fence and control state at the unfinished line.
    // A new delimiter row can also reclassify its header and change column widths.
    public flow appended(self, input: bytes) -> (Indexer, usize) {
        let last = self.entries.length - 1;
        let tail = self { entries = [], pages = [], tables = false };
        let scanned = tail.advance(input, input.length - self.offset);
        var entries = self.entries.set(last, scanned.entries[0]?.unwrap())?.unwrap()
            .extend(scanned.entries.iter().skip(1).collect());
        var first = last;
        let previous_table = first > 0 && match entries[first - 1]?.unwrap().block {
            Block::Table(_, _) => true, _ => false,
        };
        if scanned.tables || previous_table || match self.entries[last]?.unwrap().block { Block::Table(_, _) => true, _ => false } {
            // After four complete body rows the width sample is sealed. Only
            // the previous bottom border and the appended rows can change.
            let sample: Array<Entry> = if previous_table && last >= 4 { entries[last - 4, last)?.unwrap() } else { [] };
            if sample.length == 4 && sample.iter().all(entry =>
                match entry.block { Block::Table(table.RowKind::Body, _) => true, _ => false }) {
                let active = match entries[last - 1]?.unwrap().block { Block::Table(_, columns) => columns, _ => [] };
                var scan = TableScan { entries, next = last, active };
                while scan.next < entries.length { scan = scan.advance(input); }
                return (scanned { entries = scan.entries }, last - 1);
            }
            if first > 0 { first = first - 1; }
            while first > 0 && match entries[first]?.unwrap().block {
                Block::Table(table.RowKind::Header, _) => false, Block::Table(_, _) => true, _ => false,
            } { first = first - 1; }
            var i = first;
            while i < last {
                let old = entries[i]?.unwrap();
                match old.block { Block::Table(_, _) => { entries = entries.set(i, old { block = Block::Prose })?.unwrap(); }, _ => () }
                i = i + 1;
            }
            var scan = TableScan { entries, next = first, active = [] };
            while scan.next < entries.length { scan = scan.advance(input); }
            entries = scan.entries;
        }
        return (scanned { entries }, first);
    }

    // A partial first line has already been checked for controls. The initial
    // viewport only needs to distinguish a fence opener from normal prose.
    public flow opening(self, input: bytes) -> Entry {
        match self.entries.get(0) { Some(first) => { return first; }, None() => () }
        let (block, _) = block_line(input, 0, std.math.min(6, self.offset), None());
        return Entry { at = 0, block, controls = self.controls };
    }

    // Keep the first two entries available to paint the opening. Store finished
    // groups in reverse order and flatten once when the full index is ready.
    public flow advance(self, input: bytes, budget: usize) -> Indexer {
        let end = std.math.min(input.length, self.offset + budget);
        var index = self;
        if self.flags.is_empty() && input.length >= 128 {
            let both: usize = 128;
            let marked = both * both;
            // Reuse the byte classes across the background worker's slices.
            let flags: Array<usize> = Array::repeat(32, marked).extend(Array::repeat(95, 0)).push(marked)
                .extend(Array::repeat(32, both)).extend(Array::repeat(96, 0))
                .set(194, 1)?.unwrap().set(226, 1)?.unwrap();
            index = self { flags };
        }
        while end - index.offset > 512 {
            index = index.scan(input, index.offset + 512)?.unwrap();
        }
        return index.scan(input, end)?.unwrap();
    }

    public flow scan(self, input: bytes, end: usize) -> Indexer ![Error<std.runtime.error.IndexError>] {
        var at = self.offset;
        var start = self.start;
        var open = self.open;
        var quoted = self.quoted;
        var tables = self.tables;
        var controls = self.controls;
        var entries: Array<Entry> = [];
        // Check a block in one reduction. C1 and Unicode line separators
        // require a particular lead and following byte; a harmless lead on its
        // own (for example in Latin-1 text) does not force a scalar scan.
        let both: usize = 128;
        let marked: usize = both * both;
        while at < end {
            let block_end = std.math.min(end, at + 96);
            let mark = if self.flags.is_empty() { marked } else {
                nomo.adapters.tui.render.text_layout.byte_weight(input, self.flags, at, block_end)
            };
            if mark < marked {
                let next = byte_at(input, block_end);
                if mark % both == 0 || (mark < both && (block_end == input.length || next < 128 || next > 159)) {
                    at = block_end;
                    continue;
                }
            }
            while at < block_end {
                let byte = input[at];
                if byte < 32 || byte >= 127 {
                    if byte == 10 {
                        let (kind, next) = block_line(input, start, at, open);
                        let (block, next_quoted) = quote_line(input, start, at, kind, quoted);
                        quoted = next_quoted;
                        if !tables && block == Block::Prose { tables = table.possible_rule(input, start, at); }
                        entries = entries.push(Entry { at = start, block, controls });
                        open = next;
                        start = at + 1;
                        controls = false;
                    } else if !controls {
                        if byte < 32 { controls = byte != 13 || (at + 1 < input.length && byte_at(input, at + 1) != 10); }
                        else if byte == 127 { controls = true; }
                        else if byte == 194 { controls = byte_at(input, at + 1) <= 159; }
                        else if byte == 226 && byte_at(input, at + 1) == 128 {
                            let tail = byte_at(input, at + 2);
                            controls = tail == 168 || tail == 169;
                        }
                    }
                }
                at = at + 1;
            }
        }
        if end == input.length {
            let (kind, _) = block_line(input, start, end, open);
            let (block, _) = quote_line(input, start, end, kind, quoted);
            if !tables && block == Block::Prose { tables = table.possible_rule(input, start, end); }
            entries = entries.push(Entry { at = start, block, controls });
        }
        if entries.is_empty() { return self { offset = end, start, open, quoted, controls, tables }; }
        let pages = entries :: self.pages;
        if end == input.length {
            return self { offset = end, start, open, quoted, controls, tables, pages = [], entries = if self.pages.is_empty() { entries } else { pages.reverse().iter().flat_map(page => page.iter()).collect() } };
        }
        let opening = if self.entries.length < 2 { self.entries.extend(entries.iter().take(2 - self.entries.length).collect()) } else { self.entries };
        return self { offset = end, start, open, quoted, controls, tables, pages, entries = opening };
    }
}
// Recognize header + delimiter across index-page boundaries. Once a table
// starts, its column measurements are shared by every row, including on resize.

public type TableScan = { entries: Array<Entry>, next: usize, active: Array<table.Column> };

impl TableScan {
    public flow advance(self, input: bytes) -> TableScan {
        var entries = self.entries;
        var active = self.active;
        var i = self.next;
        let limit = std.math.min(entries.length, i + 32);
        while i < limit {
            let row = entries[i]?.unwrap();
            let end = entries.get(i + 1).map(item => item.at - 1).unwrap_or(input.length);
            if row.block == Block::Prose && !active.is_empty() && table.has_divider(input, row.at, end)?.unwrap() {
                entries = entries.set(i, row { block = Block::Table(table.RowKind::Body, active) })?.unwrap();
                i = i + 1;
                continue;
            }
            active = [];
            let rule = entries.get(i + 1);
            if row.block != Block::Prose || rule == None() || rule.unwrap().block != Block::Prose {
                i = i + 1;
                continue;
            }
            let delimiter = rule.unwrap();
            let stop = entries.get(i + 2).map(item => item.at - 1).unwrap_or(input.length);
            if !table.possible_rule(input, delimiter.at, stop)?.unwrap() { i = i + 1; continue; }
            let markers = table.cells(input, delimiter.at, stop)?.unwrap();
            if markers.is_empty() { i = i + 1; continue; }
            let labels = table.cells(input, row.at, end)?.unwrap();
            active = table.columns(input, labels, markers)?.unwrap();
            if active.is_empty() { i = i + 1; continue; }
            active = size_columns(input, labels, active);
            var sample = i + 2;
            while sample < std.math.min(entries.length, i + 6) {
                let body = entries[sample]?.unwrap();
                let last = entries.get(sample + 1).map(item => item.at - 1).unwrap_or(input.length);
                if body.block != Block::Prose || last - body.at > 1024 { break; }
                let cells = table.cells(input, body.at, last)?.unwrap();
                if cells.is_empty() { break; }
                active = size_columns(input, cells, active);
                sample = sample + 1;
            }
            entries = entries.set(i, row { block = Block::Table(table.RowKind::Header, active) })?.unwrap();
            entries = entries.set(i + 1, delimiter { block = Block::Table(table.RowKind::Rule, active) })?.unwrap();
            i = i + 2;
        }
        return TableScan { entries, active, next = i };
    }
}

public flow size_columns(input: bytes, cells: Array<table.Cell>, columns: Array<table.Column>) -> Array<table.Column> {
    var result = columns;
    for (i, cell) in cells.iter().take(columns.length).enumerate() {
        let n = cell.last - cell.first;
        let width = if n <= 256 {
            let raw = std.codec.text.utf8_decode(input[cell.first, cell.last)?.unwrap(), std.codec.text.Strict).unwrap();
            let display = project(raw, Block::Inline).text;
            std.text.display_width(display).unwrap_or(n)
        } else { n };
        let column = result[i]?.unwrap();
        if width > column.preferred { result = result.set(i, column { preferred = width })?.unwrap(); }
    }
    return result;
}

// A piece maps displayed UTF-8 bytes to source UTF-8 bytes. The outer bounds
// also own hidden punctuation, e.g. the target of a Markdown link.

public type Piece = { text: string, at: usize, end: usize, first: usize, content: usize, last: usize, replaced: bool, ink: Ink };

public type Line = { text: string, pieces: Array<Piece>, ink: Ink };

public type Writer = { text: TextBuilder, pieces: Array<Piece>, base: usize };

impl Writer {
    public flow add(var self, value: string, first: usize, content: usize, last: usize, ink: Ink, replaced: bool = false) -> unit {
        if value == "" { return; }
        let at = self.base + self.text.len_bytes();
        var text = self.text;
        text.append(value);
        self = self { text, pieces = self.pieces.push(Piece { text = value, at, end = at + value.length, first, content, last, ink, replaced }) };
    }
}

public flow slice(text: string, a: usize, b: usize) -> string {
    return if a == 0 && b == text.length { text } else { get_byte_slice(text, [a, b)).unwrap() };
}

public flow word(byte: u8) -> bool {
    return (byte >= 48 && byte <= 57) || (byte >= 65 && byte <= 90) || (byte >= 97 && byte <= 122);
}

// Token positions are paired from the right once per paragraph. Unmatched
// delimiters stay literal and never trigger repeated searches of the suffix.

public type Token = { at: usize, end: usize, key: string };

public type Page = { end: usize, tokens: Array<Token> };

public flow next_token(input: bytes, start: usize, end: usize, cursor: usize, limit: usize) -> Token ![Error<std.runtime.error.IndexError>] {
    var i = cursor;
    while i < limit {
        let byte = input[i];
        // All inline delimiters are ASCII. Advance over a full UTF-8 scalar.
        if byte > 96 {
            i = i + if byte < 192 { 1 } else if byte < 224 { 2 } else if byte < 240 { 3 } else { 4 };
            continue;
        }
        if byte < 40 || (byte > 42 && byte < 91) { i = i + 1; continue; }
        if byte == 92 && i + 1 < end {
            let next = input[i + 1];
            if (next >= 33 && next <= 47) || (next >= 58 && next <= 64) || (next >= 91 && next <= 96) || (next >= 123 && next <= 126) {
                return Token { at = i, end = i + 2, key = "escape" };
            }
        }
        if byte == 42 || byte == 95 || byte == 96 {
            let stop = repeat_end(input, i, byte, end);
            let n = stop - i;
            let internal = byte == 95 && i > start && word(input[i - 1]) && word(byte_at(input, stop));
            if !internal && (byte == 96 || n <= 2) {
                let key = if byte == 96 { "code" + std.text.from_usize(n) }
                    else if byte == 42 { if n == 2 { "**" } else { "*" } }
                    else { if n == 2 { "__" } else { "_" } };
                return Token { at = i, end = stop, key };
            }
            i = stop;
        } else if byte == 91 || byte == 40 || byte == 41 || byte == 93 {
            let key = match byte { 91 => "[", 93 => "]", 40 => "(", _ => ")" };
            return Token { at = i, end = i + 1, key };
        } else { i = i + 1; }
    }
    // A zero-length token marks the exact UTF-8 boundary where scanning paused.
    while i < end && input[i] >= 128 && input[i] < 192 { i = i + 1; }
    return Token { at = i, end = i, key = "" };
}

public flow tokens(input: bytes, start: usize, end: usize, cursor: usize, limit: usize) -> Page ![Error<std.runtime.error.IndexError>] {
    var items: Array<Token> = [];
    var at = cursor;
    while true {
        let token = next_token(input, start, end, at, limit);
        if token.key == "" { return Page { end = token.end, tokens = items }; }
        items = items.push(token);
        at = token.end;
    }
}

public type Pair = { content: usize, until: usize, end: usize, ink: Ink };
// Each result belongs to the token at the same index. Keep the few ordinary
// closing delimiters in fixed slots; offset-keyed maps make long prose costly.

public type Pairing = {
    slots: Array<Option<Token>>, longer_code: Map<string, Token>, closing: Array<usize>,
    destination: Option<(usize, usize)>, label: Option<(Token, usize)>
};

impl Pairing {
    public flow empty() -> Pairing {
        return Pairing { slots = Array::repeat(5, None()), longer_code = Map::new(), closing = [], destination = None(), label = None() };
    }
    public flow page(self, items: Array<Token>, input: bytes) -> (Pairing, Array<Option<Pair>>) {
        var slots = self.slots;
        var longer_code = self.longer_code;
        var closing = self.closing;
        var destination = self.destination;
        var label = self.label;
        var result: Array<Option<Pair>> = [];
        for token in items.reverse() {
            let key = token.key;
            var pair: Option<Pair> = None();
            if key == ")" { closing = closing.push(token.end); }
            else if key == "(" {
                let (rest, end) = closing.pop();
                closing = rest;
                destination = end.map(last => (token.at, last));
            } else if key == "]" {
                label = match destination {
                    Some((at, end)) => if at == token.end { Some((token, end)) } else { None() },
                    None() => None(),
                };
            } else if key == "[" {
                match label {
                    Some((close, end)) => if close.at > token.end {
                        pair = Some(Pair { content = token.end, until = close.at, end, ink = Ink::Link });
                    } else { () },
                    None() => (),
                }
            } else if key != "escape" {
                let slot: usize = match key { "*" => 0, "**" => 1, "_" => 2, "__" => 3, "code1" => 4, _ => 5 };
                let code = slot >= 4;
                let next = if slot < 5 { slots[slot]?.unwrap() } else { longer_code.get(key) };
                match next {
                    Some(close) => if token.end < close.at && (code || byte_at(input, token.end) != 32) {
                        pair = Some(Pair { content = token.end, until = close.at, end = close.end,
                            ink = if code { Ink::Code } else if token.end - token.at == 2 { Ink::Strong } else { Ink::Emphasis } });
                    } else { () },
                    None() => (),
                }
                if code || (token.at > 0 && byte_at(input, token.at - 1) != 32) {
                    if slot < 5 { slots = slots.set(slot, Some(token))?.unwrap(); }
                    else { longer_code = longer_code.insert(key, token); }
                }
            }
            result = result.push(pair);
        }
        return (Pairing { slots, longer_code, closing, destination, label }, result.reverse());
    }

}

public type Lead = { start: usize, ink: Ink, writer: Writer };

public flow lead(raw: string, block: Block, input: bytes, end: usize) -> Result<Lead, Line> {
    var writer = Writer { text = TextBuilder::new(), pieces = [], base = 0 };
    var ink = Ink::Body;
    var start: usize = 0;
    var prefix = "";
    if block == Block::Verbatim { return Err(Line { text = slice(raw, 0, end), pieces = [], ink = Ink::Code }); }
    if block == Block::Opening || block == Block::Closing {
        var at: usize = 0;
        while at < end && byte_at(input, at) == 32 { at = at + 1; }
        let label = std.text.trim(slice(raw, repeat_end(input, at, byte_at(input, at), end)?.unwrap(), end));
        let text = if block == Block::Closing { "─" } else if label == "" { "code" } else { label };
        writer.add(text, 0, 0, end, Ink::Fence, true);
        return Err(Line { text, pieces = writer.pieces, ink = Ink::Fence });
    }
    let first = byte_at(input, 0);
    if block == Block::Inline { return Ok(Lead { start, ink, writer }); }
    let quote = quote_prefix(input, 0, end);
    if quote > 0 || block == Block::QuoteContinuation {
        start = quote;
        ink = Ink::Quote;
    } else if first == 35 {
        let n = repeat_end(input, 0, 35, end)?.unwrap();
        if n <= 6 && byte_at(input, n) == 32 { start = n + 1; ink = Ink::Heading; }
    } else if byte_at(input, 1) == 32 {
        if first == 45 || first == 43 || first == 42 { start = 2; prefix = "• "; }
    }
    if prefix != "" { writer.add(prefix, 0, 0, start, Ink::Marker, true); }
    return Ok(Lead { start, ink, writer });
}

public flow piece_text(raw: string, input: bytes, start: usize, end: usize) -> string {
    return if start == end { "" } else if start == 0 && end == input.length { raw }
        else { std.codec.text.utf8_decode(input[start, end)?.unwrap(), std.codec.text.Strict).unwrap() };
}

public flow emit(raw: string, input: bytes, page: Page, matched: Array<Option<Pair>>, initial: Writer, cursor: usize, ink: Ink) -> (Writer, usize) {
    var writer = initial;
    var at = cursor;
    for (index, token) in page.tokens.iter().enumerate() {
        if token.at < at { continue; }
        let value = if token.key == "escape" {
            Some(Pair { content = token.at + 1, until = token.end, end = token.end, ink })
        } else { matched[index]?.unwrap() };
        match value {
            Some(pair) => {
                writer.add(piece_text(raw, input, at, token.at), at, at, token.at, ink);
                writer.add(piece_text(raw, input, pair.content, pair.until), token.at, pair.content, pair.end, pair.ink);
                at = pair.end;
            },
            None() => (),
        }
    }
    if at < page.end {
        writer.add(piece_text(raw, input, at, page.end), at, at, page.end, ink);
        at = page.end;
    }
    return (writer, at);
}

// Closed, adjacent delimiters already determine their source span. Consume
// them directly; the general pairing pass starts at the first unresolved opener.

public type InlinePage = { writer: Writer, next: usize };

public flow inline_page(raw: string, input: bytes, line_start: usize, size: usize, from: usize, limit: usize, initial: Writer, ink: Ink) -> InlinePage ![Error<std.runtime.error.IndexError>] {
    var at = from;
    var cursor = from;
    var writer = initial;
    // Finish a nearby span crossing the work slice before building a suffix index.
    let close_limit = limit + std.math.min(size - limit, 96);
    while true {
        let token = next_token(input, line_start, size, at, limit);
        let key = token.key;
        if key == "" {
            if token.at > cursor { writer.add(piece_text(raw, input, cursor, token.at), cursor, cursor, token.at, ink); }
            return InlinePage { next = token.at, writer };
        }
        at = token.end;
        if key == "(" || key == ")" || key == "]" { continue; }
        let span = if key == "escape" {
            Some(Pair { content = token.at + 1, until = token.end, end = token.end, ink })
        } else if key == "[" {
            let b = next_token(input, line_start, size, at, close_limit);
            if b.key == "]" && b.at > token.end && b.end < close_limit && byte_at(input, b.end) == 40 {
                let d = next_token(input, line_start, size, b.end + 1, close_limit);
                if d.key == ")" { Some(Pair { content = token.end, until = b.at, end = d.end, ink = Ink::Link }) } else { None() }
            } else { None() }
        } else {
            let code = input[token.at] == 96;
            if !code && byte_at(input, token.end) == 32 { continue; }
            var close = next_token(input, line_start, size, at, close_limit);
            // Markdown punctuation inside inline code belongs to the code span.
            if code {
                while close.key != key && close.key != "" {
                    close = next_token(input, line_start, size, close.end, close_limit);
                }
            }
            if close.key == key && close.at > token.end && (code || byte_at(input, close.at - 1) != 32) {
                Some(Pair { content = token.end, until = close.at, end = close.end,
                            ink = if code { Ink::Code } else if token.end - token.at == 2 { Ink::Strong } else { Ink::Emphasis } })
            } else { None() }
        };
        if token.at > cursor { writer.add(piece_text(raw, input, cursor, token.at), cursor, cursor, token.at, ink); }
        match span {
            Some(value) => {
                writer.add(piece_text(raw, input, value.content, value.until), token.at, value.content, value.end, value.ink);
                cursor = value.end;
                at = cursor;
            },
            None() => { return InlinePage { next = token.at, writer }; },
        }
    }
}

// A live prefix may end inside an inline construct. Only expose spans whose
// closing delimiter is already known, so a drag copies the same source later.

public flow prefix(raw: string, block: Block) -> (Line, usize) {
    let input = raw.utf8;
    let head = match lead(raw, block, input, input.length) {
        Ok(value) => value,
        Err(line) => { return (line, input.length); },
    };
    let chunk = inline_page(raw, input, head.start, input.length, head.start, input.length, head.writer, head.ink)?.unwrap();
    return (Line { text = chunk.writer.text.build(), pieces = chunk.writer.pieces, ink = head.ink }, chunk.next);
}

public flow project(raw: string, block: Block, openers: Array<usize> = []) -> Line {
    let input = raw.utf8;
    let end = if input.length > 0 && input[input.length - 1]?.unwrap() == 13 { input.length - 1 } else { input.length };
    let head = match lead(raw, block, input, end) { Ok(value) => value, Err(line) => { return line; } };
    if head.start == 0 && !openers.is_empty()
        && nomo.adapters.tui.render.text_layout.byte_weight(input, openers, 0, end)?.unwrap() == 0 {
        return Line { text = slice(raw, 0, end), pieces = [], ink = head.ink };
    }
    let direct = inline_page(raw, input, head.start, end, head.start, end, head.writer, head.ink)?.unwrap();
    if direct.next == end {
        let text = direct.writer.text.build();
        let pieces = direct.writer.pieces;
        if head.writer.pieces.is_empty() && pieces.length == 1 {
            let part = pieces[0]?.unwrap();
            if part.content == head.start && part.first == head.start && part.last == end && !part.replaced && part.ink == head.ink {
                return Line { text, pieces = if head.start == 0 { [] } else { [part { first = 0 }] }, ink = head.ink };
            }
        }
        return Line { text, pieces, ink = head.ink };
    }
    let page = tokens(input, head.start, end, direct.next, end)?.unwrap();
    let (_, matched) = Pairing::empty().page(page.tokens, input);
    let (output, _) = emit(raw, input, page, matched, direct.writer, direct.next, head.ink);
    return Line { text = output.text.build(), pieces = output.pieces, ink = head.ink };
}

// Inline delimiters may match across any number of pages. Each step does one
// page of work, then returns control to terminal input.

public type PagedLine = { text: string, ink: Ink, pages: Array<Array<Piece>>, ends: Array<usize> };

impl PagedLine {
    public flow first_page(self, offset: usize) -> usize {
        var low: usize = 0;
        var high = self.pages.length;
        while low < high {
            let mid = low + (high - low) / 2;
            if self.ends[mid]?.unwrap() <= offset { low = mid + 1; } else { high = mid; }
        }
        return low;
    }
}
// When an opener crosses a page, pair the remaining delimiters from the right.
// Keep each page bounded so terminal input can run during either pass.

public type MatchedPage = { page: Page, pairs: Array<Option<Pair>> };

public flow paired_suffix(input: bytes, start: usize, first: usize) -> List<MatchedPage> {
    var pages: List<Page> = [];
    var at = first;
    while at < input.length {
        let page = tokens(input, start, input.length, at, std.math.min(at + 256, input.length))?.unwrap();
        pages = page :: pages;
        at = page.end;
        perform std.task.Async::yield();
    }
    var ready: List<MatchedPage> = [];
    var stack = Pairing::empty();
    while true {
        match pages {
            [] => { return ready; },
            page :: rest => {
                let (next, pairs) = stack.page(page.tokens, input);
                stack = next;
                ready = MatchedPage { page, pairs } :: ready;
                pages = rest;
            },
        }
        perform std.task.Async::yield();
    }
    return ready;
}

// Plain paragraphs need only identity source offsets. Check whole windows in
// the runtime's byte reduction before allocating any token or span pages.

public flow inline_openers() -> Array<usize> {
    let flags: Array<usize> = Array::repeat(256, 0);
    return flags.set(42, 1)?.unwrap().set(91, 1)?.unwrap().set(92, 1)?.unwrap().set(95, 1)?.unwrap().set(96, 1)?.unwrap();
}

public flow has_inline_opener(input: bytes) -> bool {
    let flags = inline_openers();
    var at: usize = 0;
    while at < input.length {
        let stop = std.math.min(at + 4096, input.length);
        if nomo.adapters.tui.render.text_layout.byte_weight(input, flags, at, stop)?.unwrap() > 0 { return true; }
        at = stop;
        if at < input.length { perform std.task.Async::yield(); }
    }
    return false;
}

public flow paged(raw: string, block: Block, minimum: usize,
    opening: (PagedLine) -> unit ![std.task.Async]) -> PagedLine {
    let input = raw.utf8;
    let head = match lead(raw, block, input, input.length) {
        Ok(value) => value,
        Err(line) => {
            return PagedLine { text = line.text, ink = line.ink,
                pages = if line.pieces.is_empty() { [] } else { [line.pieces] },
                ends = if line.pieces.is_empty() { [] } else { [line.text.length] } };
        },
    };
    if head.start == 0 && !has_inline_opener(input) {
        return PagedLine { text = raw, ink = head.ink, pages = [], ends = [] };
    }
    var output = head.writer.text;
    var spans: List<Array<Piece>> = [];
    if !head.writer.pieces.is_empty() { spans = head.writer.pieces :: spans; }
    var ends: Array<usize> = if head.writer.pieces.is_empty() { [] } else { [output.len_bytes()] };
    var at = head.start;
    var published = false;
    var paired: List<MatchedPage> = [];
    while at < input.length {
        let local = Writer { base = output.len_bytes(), text = TextBuilder::new(), pieces = [] };
        let (writer, next) = match paired {
            item :: rest => {
                paired = rest;
                emit(raw, input, item.page, item.pairs, local, at, head.ink)
            },
            [] => {
                let chunk = inline_page(raw, input, head.start, input.length, at, std.math.min(at + 256, input.length), local, head.ink)?.unwrap();
                if chunk.next == at { paired = paired_suffix(input, head.start, at); continue; }
                (chunk.writer, chunk.next)
            },
        };
        at = next;
        if !writer.pieces.is_empty() {
            output.append(writer.text.build());
            ends = ends.push(output.len_bytes());
            spans = writer.pieces :: spans;
        }
        if at < input.length {
            if !published && output.len_bytes() >= minimum {
                published = true;
                opening(PagedLine { text = output.build(), pages = spans.reverse().iter().collect(), ends, ink = head.ink });
            }
            perform std.task.Async::yield();
        }
    }
    return PagedLine { text = output.build(), pages = spans.reverse().iter().collect(), ends, ink = head.ink };
}

public flow color(ink: Ink, palette: Palette) -> string {
    return match ink {
        Ink::Heading => "1;" + palette.accent, Ink::Strong => "1;" + palette.ink,
        Ink::Emphasis => "3;" + palette.ink, Ink::Link => "4;" + palette.accent,
        Ink::Code => palette.jade, Ink::Fence => palette.quiet, Ink::Marker => palette.accent,
        Ink::Quote => "3;" + palette.secondary, Ink::Body => palette.ink,
    };
}

// Pieces retain paragraph coordinates. A visual row shares the source text
// and references only the pieces intersecting its soft-wrapped interval.

public type SourceRow = {
    base: usize, raw_start: usize, start: usize, visible_size: usize, raw_size: usize,
    pieces: Array<Piece>, ink: Ink
};

public type Fragment = { text: string, ink: Ink };

impl SourceRow {
    public flow edge(self, byte: usize, ending: bool) -> usize {
        // Every physical quote row has a display-only gutter.
        let gutter = if self.ink == Ink::Quote { "│ ".length } else { 0 };
        let pos = self.start + byte - std.math.min(byte, gutter);
        if self.visible_size == 0 && ending && byte > 0 { return self.base + self.raw_size; }
        if pos == 0 { return self.base + self.raw_start; }
        if pos == self.visible_size { return self.base + self.raw_size; }
        for part in self.pieces {
            if (ending && pos > part.at && pos <= part.end) || (!ending && pos >= part.at && pos < part.end) {
                if pos == part.at { return self.base + part.first; }
                if pos == part.end { return self.base + part.last; }
                if part.replaced { return self.base + if ending { part.last } else { part.first }; }
                return self.base + part.content + (pos - part.at);
            }
        }
        return self.base + pos;
    }

    public flow fragments(self, text: string) -> Array<Fragment> {
        if self.ink == Ink::Quote {
            let content = slice(text, "│ ".length, text.length);
            return [Fragment { text = "│ ", ink = Ink::Marker }].extend(self.content_fragments(content));
        }
        return self.content_fragments(text);
    }

    public flow content_fragments(self, text: string) -> Array<Fragment> {
        if self.pieces.is_empty() { return [Fragment { text, ink = self.ink }]; }
        var result: Array<Fragment> = [];
        for piece in self.pieces {
            let first = std.math.max(piece.at, self.start);
            let last = std.math.min(piece.end, self.start + text.length);
            if first < last {
                let value = if piece.text.length == last - first { piece.text } else { slice(text, first - self.start, last - self.start) };
                result = result.push(Fragment { text = value, ink = piece.ink });
            }
        }
        return result;
    }
}

public flow markdown_ansi(source: SourceRow, text: string, colors: Palette) -> string {
    if source.pieces.is_empty() && source.ink != Ink::Quote { return "\u{1b}[" + "0;" + color(source.ink, colors) + ";49m" + text; }
    var ansi = TextBuilder::new();
    for part in source.fragments(text) {
        ansi.append("\u{1b}[" + "0;" + color(part.ink, colors) + ";49m" + part.text);
    }
    return ansi.build();
}
