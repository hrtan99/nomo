module nomo.adapters.tui.terminal;

import std.codec.text.utf8_encode;
import std.terminal.{TerminalSession, TerminalEvent};
import nomo.application.signal.Signal;

// Records only stage names, native session numbers and numeric workload data.
public flow timing(stage: string, session: string, details: string = "") -> unit {
    let number = std.text.strip_prefix(session, "native-").and_then(value => std.text.parse_usize(value).ok());
    let id = number.map(value => "native-" + std.text.from_usize(value)).unwrap_or("-");
    match std.runtime.time.now()? {
        Ok(at) => std.io.eprintln("NOMO_TUI_TIMING " + std.text.from_i128(at.unix_millis) + " " + stage + " session=" + id + details),
        Err(_) => (),
    }
}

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
            std.terminal.MouseKind.Scroll { columns, rows } => if scrolling { 32 } else { 1 },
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
    std.terminal.write(terminal, "\u{1b}[?2004h\u{1b}[5 q".utf8);
    mouse(terminal, true);
    std.terminal.flush(terminal);
    return terminal;
}

flow disable_reports(terminal: TerminalSession) -> unit {
    mouse(terminal, false);
    std.terminal.write(terminal, utf8_encode("\u{1b}[?2004l\u{1b}[0 q\u{1b}[0m"));
    std.terminal.flush(terminal);
}

// The Host reads its approval as a cooked line on the same TTY. Stop new
// reports, then consume outstanding events while the TUI still owns input.
public flow release_for_approval(terminal: TerminalSession) -> bool {
    disable_reports(terminal);
    let quiet = Some(std.runtime.time.Duration.from_millis(20));
    while true {
        match std.terminal.read_event(terminal, quiet) {
            None() => { break; },
            Some(std.terminal.TerminalEvent.Key(key)) => {
                if key.kind != std.terminal.KeyKind.Release && key.modifiers.contains(std.terminal.KeyModifier.Ctrl)
                    && (key.code == std.terminal.KeyCode.Char('c') || key.code == std.terminal.KeyCode.Char('q')) {
                    return false;
                }
            },
            _ => (),
        }
    }
    std.terminal.close(terminal);
    return true;
}

public flow close(terminal: TerminalSession) -> unit {
    disable_reports(terminal);
    std.terminal.close(terminal);
}

// Keep one input task for the lifetime of the active terminal. It reads only
// on demand, leaving burst draining to the renderer. The stop branch also
// interrupts an indefinite Host read before an approval takes ownership.
public enum InputSlot { Ready(TerminalEvent), Pending, Idle }
public agent InputReader = {
    reading: bool, stopped: bool, event: Option<TerminalEvent>, demand: Signal, stop: Signal
};

public flow input_reader(ui: Signal) -> InputReader {
    return InputReader { reading = false, stopped = false, event = None(), demand = ui.another(), stop = ui.another() };
}

impl InputReader {
    flow demand_signal(self) -> Signal { return self.demand; }
    flow stop_signal(self) -> Signal { return self.stop; }
    public flow next(var self, block: bool) -> InputSlot {
        match self.take() { Some(event) => { return InputSlot.Ready(event); }, None() => () }
        if self.reading { return InputSlot.Pending; }
        if !block { return InputSlot.Idle; }
        self.reading = true;
        self.demand.notify();
        return InputSlot.Pending;
    }
    flow finished(self) -> bool { return self.stopped; }
    flow settle(var self) -> unit { self.stopped = true; }
    flow deliver(var self, event: Option<TerminalEvent>) -> unit {
        self.event = event;
        self.reading = false;
    }
    public flow take(var self) -> Option<TerminalEvent> {
        let value = self.event;
        self.event = None();
        return value;
    }
}

public flow read_input(reader: InputReader, terminal: TerminalSession, ui: Signal) -> unit {
    let result = std.task.race<Result<unit, std.terminal.TerminalError>, std.terminal.TerminalError>([
        () => {
            let demand = reader.demand_signal();
            while true {
                demand.wait();
                match std.terminal.read_event(terminal)? {
                    Ok(event) => { reader.deliver(event); ui.notify(); },
                    Err(reason) => { return Err(reason); },
                }
            }
            return Ok(());
        },
        () => { reader.stop_signal().wait(); return Ok(()); },
    ]);
    reader.settle();
    ui.notify();
    match result { Err(reason) => perform Error<std.terminal.TerminalError>.raise(reason), Ok(_) => () }
}

public flow stop_reader(reader: InputReader, ui: Signal) -> unit {
    reader.stop_signal().notify();
    while !reader.finished() { ui.wait(); }
}
