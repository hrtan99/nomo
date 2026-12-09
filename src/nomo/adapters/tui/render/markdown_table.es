module nomo.adapters.tui.render.markdown_table;

public enum Alignment { Left, Center, Right }

public enum RowKind { Header, Rule, Body }

public type Column = { alignment: Alignment, preferred: usize };

public type Cell = { first: usize, last: usize };

public flow blank(byte: u8) -> bool { return byte == 32 || byte == 9 || byte == 13; }

public flow trim_cell(input: bytes, first: usize, last: usize) -> Cell ![Error<IndexError>] {
    var a = first;
    var b = last;
    while a < b && blank(input[a]) { a = a + 1; }
    while b > a && blank(input[b - 1]) { b = b - 1; }
    return Cell { first = a, last = b };
}

public flow has_divider(input: bytes, first: usize, last: usize) -> bool ![Error<IndexError>] {
    var at = first;
    while at < last {
        let byte = input[at];
        if byte == 124 { return true; }
        at = at + if byte == 92 && at + 1 < last { 2 } else { 1 };
    }
    return false;
}

// Return offsets in the original row, including support for escaped pipes.

public flow cells(input: bytes, first: usize, last: usize) -> Array<Cell> ![Error<IndexError>] {
    let bounds = trim_cell(input, first, last);
    var at = bounds.first;
    var start = at;
    var found = false;
    var result: Array<Cell> = [];
    while at < bounds.last {
        let byte = input[at];
        if byte == 92 && at + 1 < bounds.last { at = at + 2; continue; }
        if byte == 124 {
            found = true;
            if at > bounds.first { result = result.push(trim_cell(input, start, at)); }
            start = at + 1;
        }
        at = at + 1;
    }
    if !found { return []; }
    if start < bounds.last { result = result.push(trim_cell(input, start, bounds.last)); }
    return result;
}

public flow possible_rule(input: bytes, start: usize, end: usize) -> bool ![Error<IndexError>] {
    var at = start;
    while at < end && input[at] == 32 && at - start < 3 { at = at + 1; }
    if at < end && input[at] == 124 { at = at + 1; }
    while at < end && blank(input[at]) { at = at + 1; }
    if at < end && input[at] == 58 { at = at + 1; }
    return at < end && input[at] == 45;
}

public flow columns(input: bytes, header: Array<Cell>, rule: Array<Cell>) -> Array<Column> ![Error<IndexError>] {
    if header.length != rule.length { return []; }
    var result: Array<Column> = [];
    for cell in rule {
        var first = cell.first;
        var last = cell.last;
        let left = first < last && input[first] == 58;
        if left { first = first + 1; }
        let right = first < last && input[last - 1] == 58;
        if right { last = last - 1; }
        if first == last { return []; }
        while first < last {
            if input[first] != 45 { return []; }
            first = first + 1;
        }
        result = result.push(Column {
            alignment = if left && right { Alignment.Center } else if right { Alignment.Right } else { Alignment.Left },
            preferred = 3,
        });
    }
    return result;
}

// When the natural widths overflow, share the available space among the
// wider columns. Give leftover cells to those columns in source order.

public flow widths(columns: Array<Column>, available: usize) -> Array<usize> {
    let count = columns.length;
    if available < count * 5 + 1 { return []; }
    let budget = available - (3 * count + 1);
    let natural: Array<usize> = columns.iter().map(col => col.preferred).collect();
    if natural.iter().sum() <= budget { return natural; }
    var low: usize = 2;
    var high = budget;
    while low < high {
        let cap = low + (high - low + 1) / 2;
        let used = natural.iter().map(n => std.math.min(n, cap)).sum();
        if used <= budget { low = cap; } else { high = cap - 1; }
    }
    let used = natural.iter().map(n => std.math.min(n, low)).sum();
    var extra = budget - used;
    var result: Array<usize> = [];
    for measured in natural {
        let grow = extra > 0 && measured > low;
        result = result.push(if grow { low + 1 } else { std.math.min(measured, low) });
        if grow { extra = extra - 1; }
    }
    return result;
}
