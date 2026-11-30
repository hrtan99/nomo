module nomo.adapters.tui.terminal;

import std.codec.text.utf8_encode;
import std.terminal.{KeyCode, KeyKind, KeyModifier, TerminalEvent, TerminalSession};

public flow wheel(kind: std.terminal.MouseKind) -> Option<i32> {
    return match kind {
        std.terminal.MouseKind.Scroll { columns, rows } => Some(rows),
        _ => None(),
    };
}

flow left_drag(event: TerminalEvent) -> bool {
    return match event {
        TerminalEvent.Mouse(mouse) => mouse.kind == std.terminal.MouseKind.Drag
            && (mouse.button == Some(std.terminal.MouseButton.Left) || mouse.button == None()),
        _ => false,
    };
}

// Once the gesture is established, only the final endpoint in a frame matters.
// Press, release, wheel, and other input always keep their place in the queue.
public flow superseded_drag(event: TerminalEvent, following: Option<TerminalEvent>) -> bool {
    return left_drag(event) && match following { Some(next) => left_drag(next), None() => false };
}

// Display the first motion immediately, then share the cost of a frame
// across a small batch while the terminal has more input ready.
public flow frame_limit(event: std.terminal.TerminalEvent, scrolling: bool, previous: usize) -> usize {
    return match event {
        std.terminal.TerminalEvent.Mouse(mouse) => match mouse.kind {
            std.terminal.MouseKind.Drag => if scrolling { 16 } else { 1 },
            std.terminal.MouseKind.Scroll { columns, rows } => if scrolling { 8 } else { 1 },
            _ => previous,
        },
        _ => previous,
    };
}

// The VT profile owns a normal shell terminal with mouse reporting initially off.
// Use SGR drag reporting directly, without a DECRQM capability-query round trip.
// Etas still decodes every event; close and the launcher release reporting.
flow mouse(terminal: TerminalSession, enabled: bool) -> unit {
    let modes = if enabled { "\u{1b}[?1000l\u{1b}[?1003l\u{1b}[?1002h\u{1b}[?1006h" }
        else { "\u{1b}[?1000l\u{1b}[?1002l\u{1b}[?1003l\u{1b}[?1006l" };
    std.terminal.write(terminal, utf8_encode(modes));
}

// Leave native selection and the clipboard to the terminal emulator.
public flow selection_input(terminal: TerminalSession, event: TerminalEvent, active: bool, columns: usize, rows: usize) -> (bool, bool) {
    let (next, consumed) = match event {
        TerminalEvent.Key(key) => {
            let ctrl = key.modifiers.contains(KeyModifier.Ctrl);
            if key.kind == KeyKind.Release { (active, active) }
            else if ctrl && key.code == KeyCode.Char('y') { (!active, true) }
            else if active && key.code == KeyCode.Escape { (false, true) }
            else if ctrl && (key.code == KeyCode.Char('c') || key.code == KeyCode.Char('q')) { (false, false) }
            else { (active, active) }
        },
        TerminalEvent.Resize(_) => (false, false),
        _ => (active, active),
    };
    if active != next {
        mouse(terminal, !next);
        if next {
            let hint = "Select text: drag, then copy. Esc to return";
            let visible = if columns < hint.length { std.text.get_byte_slice(hint, [0, columns)).unwrap() } else { hint };
            std.terminal.write(terminal, utf8_encode("\u{1b}[" + std.text.from_usize(rows) + ";1H\u{1b}[0m\u{1b}[2K" + visible));
        }
        std.terminal.flush(terminal);
    }
    return (next, consumed);
}

public flow open() -> TerminalSession {
    let terminal = std.terminal.open();
    mouse(terminal, true);
    std.terminal.flush(terminal);
    return terminal;
}

public flow close(terminal: TerminalSession) -> unit {
    mouse(terminal, false);
    std.terminal.write(terminal, utf8_encode("\u{1b}[0m"));
    std.terminal.flush(terminal);
    std.terminal.close(terminal);
}
