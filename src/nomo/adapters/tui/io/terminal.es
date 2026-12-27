module nomo.adapters.tui.io.terminal;

import nomo.adapters.tui.render.theme.Appearance;
import std.host.clipboard.ClipboardError;
import std.terminal.TerminalSession;
import nomo.adapters.tui.render.theme.reported;
import std.codec.text.utf8_encode;
import std.host.clipboard.write_text;

public type ClipboardWriter = { desktop: bool, source: Option<string>, outgoing: Option<ClipboardTransfer> };

impl ClipboardWriter {
    public flow new() -> ClipboardWriter {
        return ClipboardWriter { desktop = true, source = None(), outgoing = None() };
    }
    public flow request(self, source: string) -> ClipboardWriter {
        return self { source = Some(source), outgoing = None() };
    }
    public flow busy(self) -> bool = self.source != None() || self.outgoing != None();

    public flow advance(self, terminal: TerminalSession) -> (ClipboardWriter, Option<string>) {
        var next = self;
        let transfer = match self.source {
            Some(source) => {
                next = self { source = None() };
                if self.desktop {
                    match write_text(source) {
                        Ok(_) => { return (next, None()); },
                        Err(ClipboardError::Unavailable) => { next = next { desktop = false }; },
                        Err(ClipboardError::Denied) => { return (next, Some("System clipboard access was denied.")); },
                        Err(ClipboardError::WriteFailed) => { return (next, Some("Writing to the system clipboard failed.")); },
                    }
                }
                ClipboardTransfer::new(source)
            },
            None() => self.outgoing.unwrap(),
        };
        return (next { outgoing = transfer.advance(terminal) }, None());
    }
}

public type ClipboardTransfer = { data: bytes, at: usize, packet: std.bytes.BytesBuilder };

impl ClipboardTransfer {
    public flow new(text: string) -> ClipboardTransfer {
        var packet = std.bytes.BytesBuilder::new();
        packet.append("\u{1b}]52;;".utf8);
        return ClipboardTransfer { data = text.utf8, at = 0, packet };
    }

    public flow advance(self, terminal: TerminalSession) -> Option<ClipboardTransfer> {
        // Keep intermediate packets aligned to complete base64 quanta. Only
        // the final packet needs padding, including when a glyph spans chunks.
        let stop = std.math.min(self.data.length, self.at + 384);
        var packet = self.packet;
        packet.append(encode_base64_chunk(self.data, self.at, stop)?.unwrap());
        if stop < self.data.length { return Some(self { at = stop, packet }); }
        packet.append("\u{1b}\\".utf8);
        std.terminal.write(terminal, packet.build());
        std.terminal.flush(terminal);
        return None();
    }
}

public flow encode_base64_chunk(input: bytes, start: usize, stop: usize) -> bytes ![Error<std.runtime.error.IndexError>] {
    let alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/".utf8;
    var encoded: Array<u8> = [];
    var at = start;
    while at + 2 < stop {
        let a = input[at];
        let b = input[at + 1];
        let c = input[at + 2];
        encoded = encoded.extend([alphabet[a / 4], alphabet[a % 4 * 16 + b / 16],
            alphabet[b % 16 * 4 + c / 64], alphabet[c % 64]]);
        at = at + 3;
    }
    if at < stop {
        let a = input[at];
        let b: u8 = if at + 1 < stop { input[at + 1] } else { 0 };
        encoded = encoded.extend([alphabet[a / 4], alphabet[a % 4 * 16 + b / 16],
            if at + 1 < stop { alphabet[b % 16 * 4] } else { 61 }, 61]);
    }
    return bytes { data = encoded };
}

public flow query(terminal: TerminalSession) -> unit {
    std.terminal.write(terminal, utf8_encode("\u{1b}]11;?\u{1b}\\"));
}

public type AutoTheme = {
    appearance: Appearance,
    ticks: usize,
};

impl AutoTheme {
    public flow open(terminal: TerminalSession) -> AutoTheme {
        query(terminal);
        return AutoTheme { appearance = Appearance::Terminal, ticks = 0 };
    }

    public flow refresh(self, terminal: TerminalSession) -> unit {
        query(terminal);
        std.terminal.flush(terminal);
    }

    public flow observe(self, data: bytes) -> AutoTheme {
        return self { appearance = reported(data).unwrap_or(self.appearance) };
    }

    // Refresh a responding terminal even while animation is paused.
    public flow timeout(self, terminal: TerminalSession) -> AutoTheme {
        if self.appearance == Appearance::Terminal {
            return self;
        }
        let ticks = (self.ticks + 1) % 64;
        if ticks == 0 {
            query(terminal);
            std.terminal.flush(terminal);
        }
        return self { ticks };
    }
}

public flow timing(stage: string, session: string, details: string = "") -> unit {
    let number = std.text.strip_prefix(session, "native-").and_then(value => std.text.parse_usize(value).ok());
    let id = number.map(value => "native-" + std.text.from_usize(value)).unwrap_or("-");
    match std.runtime.time.now()? {
        Ok(at) => std.io.eprintln("NOMO_TUI_TIMING " + std.text.from_i128(at.unix_millis) + " " + stage + " session=" + id + details),
        Err(_) => (),
    }
}

public flow mouse(terminal: TerminalSession, enabled: bool) -> unit {
    let modes = if enabled { "\u{1b}[?1000l\u{1b}[?1003l\u{1b}[?1002h\u{1b}[?1006h" }
        else { "\u{1b}[?1000l\u{1b}[?1002l\u{1b}[?1003l\u{1b}[?1006l" };
    std.terminal.write(terminal, utf8_encode(modes));
}

public flow open(launcher_screen: bool = false) -> TerminalSession {
    let options = std.terminal.DefaultTerminalOptions;
    let terminal = if launcher_screen {
        // The workbench launcher keeps this screen through native line input and Host recovery.
        std.terminal.open(options { modes = std.terminal.TerminalModes::Active {
            raw = true, alternate_screen = std.terminal.FeatureRequest::Off, cursor_visible = false,
            mouse = std.terminal.FeatureRequest::Off, mouse_mode = std.terminal.MouseMode::Buttons,
            bracketed_paste = std.terminal.FeatureRequest::Off, focus = std.terminal.FeatureRequest::Prefer,
            enhanced_keyboard = std.terminal.FeatureRequest::Prefer
        } })
    } else { std.terminal.open(options) };
    // The VT profile skips capability queries. Request framed paste while we own stdin.
    std.terminal.write(terminal, "\u{1b}[?2004h\u{1b}[5 q".utf8);
    mouse(terminal, true);
    std.terminal.flush(terminal);
    return terminal;
}

public flow disable_reports(terminal: TerminalSession) -> unit {
    mouse(terminal, false);
    std.terminal.write(terminal, utf8_encode("\u{1b}[?2004l\u{1b}[0 q\u{1b}[0m"));
    std.terminal.flush(terminal);
}

// The Host reads its approval as a cooked line on the same TTY. Stop new
// reports, then consume outstanding events while the TUI still owns input.

public flow release_for_approval(terminal: TerminalSession) -> bool {
    disable_reports(terminal);
    let quiet = Some(std.runtime.time.Duration::from_millis(20));
    while true {
        match std.terminal.read_event(terminal, quiet) {
            None() => { break; },
            Some(std.terminal.TerminalEvent::Key(key)) => {
                if key.kind != std.terminal.KeyKind::Release && key.modifiers.contains(std.terminal.KeyModifier::Ctrl)
                    && (key.code == std.terminal.KeyCode::Char('c') || key.code == std.terminal.KeyCode::Char('q')) {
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

public type NativeTerminal = {};
impl NativeTerminal ~ nomo.adapters.tui.runtime.ports.TerminalDriver {
    flow open(self, held: bool) -> TerminalSession = nomo.adapters.tui.io.terminal.open(held);
    flow close(self, terminal: TerminalSession) -> unit { nomo.adapters.tui.io.terminal.close(terminal); }
    flow release(self, terminal: TerminalSession) -> bool = release_for_approval(terminal);
    flow mouse(self, terminal: TerminalSession, enabled: bool) -> unit { nomo.adapters.tui.io.terminal.mouse(terminal, enabled); }
}
public agent NativeClipboard = { writer: ClipboardWriter };
impl NativeClipboard ~ nomo.adapters.tui.runtime.ports.ClipboardSink {
    flow request(self, text: string) -> unit { self.set_writer(self.writer.request(text)); }
    flow busy(self) -> bool = self.writer.busy();
    flow advance(self, terminal: TerminalSession) -> Option<string> {
        let (writer, error) = self.writer.advance(terminal);
        self.set_writer(writer);
        return error;
    }
}
public type NativeDiagnostics = {};
impl NativeDiagnostics ~ nomo.adapters.tui.runtime.ports.DiagnosticSink {
    flow timing(self, stage: string, session: string, details: string) -> unit { nomo.adapters.tui.io.terminal.timing(stage, session, details); }
}

public agent NativeAppearance = { theme: AutoTheme };
impl NativeAppearance ~ nomo.adapters.tui.runtime.ports.AppearanceSource {
    flow open(self, terminal: TerminalSession) -> unit {
        self.set_theme(AutoTheme::open(terminal));
    }
    flow palette(self) -> nomo.adapters.tui.render.theme.Palette { return nomo.adapters.tui.render.theme.palette(self.theme.appearance); }
    flow observe(self, data: bytes) -> bool {
        let next = self.theme.observe(data);
        let changed = next.appearance != self.theme.appearance;
        self.set_theme(next);
        return changed;
    }
    flow refresh(self, terminal: TerminalSession) -> unit {
        self.theme.refresh(terminal);
    }
    flow timeout(self, terminal: TerminalSession) -> unit {
        self.set_theme(self.theme.timeout(terminal));
    }
}

impl NativeClipboard { flow set_writer(var self, writer: ClipboardWriter) -> unit { self.writer = writer; } }
impl NativeAppearance { flow set_theme(var self, theme: AutoTheme) -> unit { self.theme = theme; } }
