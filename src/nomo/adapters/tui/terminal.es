module nomo.adapters.tui.terminal;

import std.codec.text.utf8_encode;
import std.terminal.TerminalSession;
import std.terminal.DefaultTerminalOptions;

public flow wheel(kind: std.terminal.MouseKind) -> Option<i32> {
    return match kind {
        std.terminal.MouseKind.Scroll { columns, rows } => Some(rows),
        _ => None(),
    };
}

// The VT profile owns a normal shell terminal with mouse reporting initially off.
// Use SGR drag reporting directly, without a DECRQM capability-query round trip.
// Etas still decodes every event; close and the launcher release reporting.
public flow open() -> TerminalSession {
    // The Host decodes one 4096-byte read before delivering its first event.
    // Its default 256 slots cannot hold even one full batch of SGR wheel input.
    let options = DefaultTerminalOptions;
    let terminal = std.terminal.open(options { max_pending_events = 4096 });
    std.terminal.write(terminal, utf8_encode("\u{1b}[?1000l\u{1b}[?1003l\u{1b}[?1002h\u{1b}[?1006h"));
    std.terminal.flush(terminal);
    return terminal;
}

public flow close(terminal: TerminalSession) -> unit {
    std.terminal.write(terminal, utf8_encode("\u{1b}[?1000l\u{1b}[?1002l\u{1b}[?1003l\u{1b}[?1006l\u{1b}[0m"));
    std.terminal.flush(terminal);
    std.terminal.close(terminal);
}
