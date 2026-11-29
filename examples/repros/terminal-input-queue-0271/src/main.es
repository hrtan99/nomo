module main;

import std.terminal.{DefaultTerminalOptions, TerminalEvent, MouseKind, MouseButton, KeyCode};
import std.runtime.time.Duration;
import std.codec.text.utf8_encode;

flow main(args: Array<string>) -> i32 {
    let defaults = DefaultTerminalOptions;
    let ordered = args.iter().any(value => value == "--ordered");
    let pause_after_first = args.iter().any(value => value == "--interrupt-after-first");
    let options = if args.iter().any(value => value == "--batch-sized") {
        defaults { max_pending_events = 4096 }
    } else { defaults };
    return std.resource.scope(() => {
        let terminal = std.terminal.open(options);
        std.terminal.write(terminal, utf8_encode("QUEUE_READY"));
        std.terminal.flush(terminal);
        std.runtime.time.sleep(Duration { millis = 250 });
        var received: usize = 0;
        while received < 400 {
            match std.terminal.read_event(terminal, Some(Duration { millis = 100 })) {
                Some(TerminalEvent.Mouse(mouse)) => {
                    if ordered {
                        if mouse.column != received || mouse.row != 19 {
                            abort("wheel order changed");
                        }
                        match mouse.kind {
                            MouseKind.Scroll { columns, rows } => {
                                if columns != 0 || rows != (if received % 2 == 0 { 1 } else { -1 }) {
                                    abort("wheel delta changed");
                                }
                            },
                            _ => abort("expected wheel event"),
                        }
                    }
                    received = received + 1;
                    if pause_after_first && received == 1 {
                        std.terminal.write(terminal, utf8_encode("INPUT_PAUSED"));
                        std.terminal.flush(terminal);
                        std.runtime.time.sleep(Duration { millis = 5000 });
                    }
                },
                _ => (),
            }
        }
        if ordered {
            match std.terminal.read_event(terminal) {
                Some(TerminalEvent.Mouse(mouse)) => {
                    if mouse.kind != MouseKind.Down || mouse.button != Some(MouseButton.Left)
                        || mouse.column != 11 || mouse.row != 6 {
                        abort("expected click after wheels");
                    }
                },
                _ => abort("expected click after wheels"),
            }
            match std.terminal.read_event(terminal) {
                Some(TerminalEvent.Key(key)) => {
                    if key.code != KeyCode.Char('k') { abort("expected key after click"); }
                },
                _ => abort("expected key after click"),
            }
        }
        std.terminal.close(terminal);
        return 0;
    });
}
