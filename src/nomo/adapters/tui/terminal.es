module nomo.adapters.tui.terminal;

import std.codec.text.utf8_encode;
import std.terminal.TerminalSession;

// 0.27.1 misses named MouseKind.Scroll patterns, including source-constructed
// values. Normalize that boundary with the standard typed cast, not a byte parser.
enum ScrollWire { Scroll(i32, i32) }

public flow wheel(kind: std.terminal.MouseKind) -> Option<i32> {
    let packet: Option<Message<ScrollWire>> = Message.new(kind).cast<ScrollWire>();
    return match packet {
        Some(packet) => match packet.body { ScrollWire.Scroll(_, rows) => Some(rows) },
        None() => None(),
    };
}

// The VT profile owns a normal shell terminal with mouse reporting initially off.
// Use SGR drag reporting directly, without a DECRQM capability-query round trip.
// Etas still decodes every event; close and the launcher release reporting.
public flow open() -> TerminalSession {
    let terminal = std.terminal.open();
    std.terminal.write(terminal, utf8_encode("\u{1b}[?1000l\u{1b}[?1003l\u{1b}[?1002h\u{1b}[?1006h"));
    std.terminal.flush(terminal);
    return terminal;
}

public flow close(terminal: TerminalSession) -> unit {
    std.terminal.write(terminal, utf8_encode("\u{1b}[?1000l\u{1b}[?1002l\u{1b}[?1003l\u{1b}[?1006l\u{1b}[0m"));
    std.terminal.flush(terminal);
    std.terminal.close(terminal);
}
