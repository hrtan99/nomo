module nomo.adapters.tui.terminal;

import std.codec.text.utf8_encode;
import std.terminal.{TerminalSession};

public flow wheel(kind: std.terminal.MouseKind) -> Option<i32> {
    return match kind {
        std.terminal.MouseKind.Scroll { columns, rows } => Some(rows),
        _ => None(),
    };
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
public flow mouse(terminal: TerminalSession, enabled: bool) -> unit {
    let modes = if enabled { "\u{1b}[?1000l\u{1b}[?1003l\u{1b}[?1002h\u{1b}[?1006h" }
        else { "\u{1b}[?1000l\u{1b}[?1002l\u{1b}[?1003l\u{1b}[?1006l" };
    std.terminal.write(terminal, utf8_encode(modes));
}

public flow open(launcher_screen: bool = false) -> TerminalSession {
    let options = std.terminal.DefaultTerminalOptions;
    let terminal = if launcher_screen {
        // The workbench launcher keeps this screen through native line input and Host recovery.
        std.terminal.open(options { modes = std.terminal.TerminalModes.Active {
            raw = true, alternate_screen = std.terminal.FeatureRequest.Off, cursor_visible = false,
            mouse = std.terminal.FeatureRequest.Off, mouse_mode = std.terminal.MouseMode.Buttons,
            bracketed_paste = std.terminal.FeatureRequest.Off, focus = std.terminal.FeatureRequest.Prefer,
            enhanced_keyboard = std.terminal.FeatureRequest.Prefer
        } })
    } else { std.terminal.open(options) };
    // The VT profile skips capability queries. Request framed paste while we own stdin.
    std.terminal.write(terminal, "\u{1b}[?2004h".utf8);
    mouse(terminal, true);
    std.terminal.flush(terminal);
    return terminal;
}

public flow close(terminal: TerminalSession) -> unit {
    mouse(terminal, false);
    std.terminal.write(terminal, utf8_encode("\u{1b}[?2004l\u{1b}[0m"));
    std.terminal.flush(terminal);
    std.terminal.close(terminal);
}
