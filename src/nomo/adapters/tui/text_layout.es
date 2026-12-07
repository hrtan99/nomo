module nomo.adapters.tui.text_layout;

// The checked byte reduction runs in bulk on Etas. Only use it for text whose
// scalars have independent, known column widths. A single other lead byte
// routes the paragraph through the Unicode grapheme layout.
public flow byte_weight(input: bytes, weights: Array<usize>, start: usize, end: usize) -> usize ![Error<std.runtime.error.IndexError>] {
    var i = start;
    var total: usize = 0;
    while i < end {
        total = total + weights[usize { bits = input[i].bits }];
        i = i + 1;
    }
    return total;
}

let Unsupported: usize = 65536;

type ColumnWeights = { columns: Array<usize>, spaces: Array<usize> };

flow matches_columns(input: bytes, weights: Array<usize>, start: usize) -> bool {
    var at = start;
    while at < input.length {
        let stop = std.math.min(input.length, at + 4096);
        if byte_weight(input, weights, at, stop)?.unwrap() >= Unsupported { return false; }
        at = stop;
        if at < input.length { perform std.task.Async.yield(); }
    }
    return true;
}

flow regular_columns(input: bytes, start: usize) -> Option<ColumnWeights> {
    let plain: Array<usize> = Array.repeat(32, Unsupported).extend(Array.repeat(95, 1)).push(Unsupported);
    // Printable Latin-1 in UTF-8. Exclude the soft-hyphen byte to avoid
    // accepting a zero-width scalar. Columns ignore accepted continuations.
    var columns = plain.extend(Array.repeat(32, Unsupported)).extend(Array.repeat(32, 0))
        .extend(Array.repeat(64, Unsupported)).set(173, Unsupported)?.unwrap()
        .set(194, 1)?.unwrap().set(195, 1)?.unwrap();
    if !matches_columns(input, columns, start) {
        // ASCII, U+00C0–00FF and the complete CJK blocks encoded by E5–E9.
        columns = plain.extend(Array.repeat(64, 0)).extend(Array.repeat(37, Unsupported))
            .extend(Array.repeat(5, 2)).extend(Array.repeat(22, Unsupported)).set(195, 1)?.unwrap();
        if !matches_columns(input, columns, start) { return None(); }
    }
    return Some(ColumnWeights { columns, spaces = Array.repeat(256, 0).set(32, 1)?.unwrap() });
}

flow regular_break(input: bytes, tables: ColumnWeights, first: usize, width: usize, prose: bool, words: bool) -> (usize, usize) {
    var at = first;
    var remaining = width;
    while remaining > 0 && at < input.length {
        var stop = std.math.min(input.length, at + remaining);
        while stop > at && stop < input.length && input[stop]?.unwrap() >= 128 && input[stop]?.unwrap() < 192 { stop = stop - 1; }
        if stop == at {
            let bytes: usize = if input[at]?.unwrap() < 224 { 2 } else { 3 };
            let cells = tables.columns[usize { bits = input[at]?.unwrap().bits }]?.unwrap();
            if cells > remaining { break; }
            at = at + bytes;
            remaining = remaining - cells;
        } else {
            remaining = remaining - byte_weight(input, tables.columns, at, stop)?.unwrap();
            at = stop;
        }
    }
    if at == input.length { return (at, at); }
    if prose && input[at]?.unwrap() == 32 { return (at, at + 1); }
    if words && byte_weight(input, tables.spaces, first, at)?.unwrap() > 0 {
        var space = at - 1;
        while input[space]?.unwrap() != 32 { space = space - 1; }
        return (space, space + 1);
    }
    return (at, at);
}

public type SoftRow = { at: usize, end: usize };

public flow bulk_wrap(input: bytes, first: usize, previous: Array<SoftRow>, limit: usize, width: usize, prose: bool, words: bool)
    -> Option<(Array<SoftRow>, usize)> {
    if width < 2 || input.length - first < 256 { return None(); }
    let tables = match regular_columns(input, first) { Some(found) => found, None() => { return None(); } };
    var at = first;
    var breaks = previous;
    while breaks.length < limit && at < input.length {
        let (end, next) = regular_break(input, tables, at, width, prose, words);
        breaks = breaks.push(SoftRow { at, end });
        at = next;
        if breaks.length % 8 == 0 { perform std.task.Async.yield(); }
    }
    return Some((breaks, at));
}
