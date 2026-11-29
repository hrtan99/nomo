module main;
import std.terminal.{TerminalEvent, MouseKind};
enum ScrollWire { Scroll(i32, i32) }
flow main(args: Array<string>) -> i32 {
    let terminal = std.terminal.open();
    std.terminal.write(terminal, std.codec.text.utf8_encode("READY"));
    let event = std.terminal.read_event(terminal);
    std.terminal.close(terminal);
    match event {
        Some(TerminalEvent.Mouse(mouse)) => {
            std.io.println("MOUSE");
            let native: Option<Message<ScrollWire>> = Message.new(mouse.kind).cast<ScrollWire>();
            match native {
                Some(value) => match value.body { ScrollWire.Scroll(_, rows) => std.io.println("WIRE " + std.text.from_i32(rows)) },
                None() => std.io.println("NO WIRE"),
            }
            let synthetic = MouseKind.Scroll { columns = 0, rows = -1 };
            match synthetic {
                MouseKind.Scroll { columns, rows } => std.io.println("SOURCE " + std.text.from_i32(rows)),
                _ => std.io.println("NO SOURCE"),
            }
        },
        Some(TerminalEvent.Key(_)) => std.io.println("KEY"),
        Some(TerminalEvent.Unknown(data)) => std.io.println("UNKNOWN " + std.text.from_usize(data.len())),
        Some(TerminalEvent.Resize(_)) => std.io.println("RESIZE"),
        Some(TerminalEvent.Paste(_)) => std.io.println("PASTE"),
        Some(TerminalEvent.Focus(_)) => std.io.println("FOCUS"),
        None() => std.io.println("NONE"),
    }
    return 0;
}
