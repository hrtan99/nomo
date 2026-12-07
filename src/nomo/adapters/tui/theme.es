module nomo.adapters.tui.theme;

import std.codec.text.{Replace, utf8_decode, utf8_encode};
import std.terminal.TerminalSession;
import std.text.{ascii_lowercase, chars, find, from_char, len, split, strip_prefix, strip_suffix};

public enum Appearance {
    Terminal,
    Light,
    Dark,
}

public type Palette = {
    ink: string,
    secondary: string,
    quiet: string,
    rule: string,
    brand: string,
    accent: string,
    jade: string,
    blocked: string,
    failed: string,
    panel: string,
    selected: string,
    trail: Array<string>,
    breath: Array<string>,
};

public flow palette(appearance: Appearance) -> Palette {
    return match appearance {
        Appearance.Terminal => Palette {
            ink = "39",
            secondary = "39",
            quiet = "2;39",
            rule = "2;39",
            brand = "33",
            accent = "34",
            jade = "32",
            blocked = "33",
            failed = "31",
            panel = "49",
            selected = "49;7",
            trail = ["34", "34", "2;34"],
            breath = ["2;34", "2;34", "34", "34", "34", "34", "1;34", "1;34"],
        },
        Appearance.Light => Palette {
            ink = "38;2;30;34;47",
            secondary = "38;2;68;76;96",
            quiet = "38;2;88;98;119",
            rule = "38;2;171;181;199",
            brand = "38;2;137;64;26",
            accent = "38;2;66;63;156",
            jade = "38;2;25;112;92",
            blocked = "38;2;120;78;13",
            failed = "38;2;151;45;62",
            panel = "48;2;239;242;248",
            selected = "48;2;220;225;249",
            trail = ["38;2;69;65;163", "38;2;119;120;193", "38;2;157;166;200"],
            breath = [
                "38;2;112;119;174", "38;2;104;109;171", "38;2;99;102;169", "38;2;94;95;168",
                "38;2;88;86;166", "38;2;81;78;165", "38;2;75;72;164", "38;2;69;65;163"
            ],
        },
        Appearance.Dark => Palette {
            ink = "38;2;231;235;244",
            secondary = "38;2;182;193;211",
            quiet = "38;2;143;158;181",
            rule = "38;2;75;88;112",
            brand = "38;2;227;172;130",
            accent = "38;2;169;174;255",
            jade = "38;2;109;207;184",
            blocked = "38;2;223;191;113",
            failed = "38;2;224;140;146",
            panel = "48;2;27;34;48",
            selected = "48;2;45;51;79",
            trail = ["38;2;206;216;255", "38;2;154;161;222", "38;2;103;115;152"],
            breath = [
                "38;2;108;119;165", "38;2;122;131;179", "38;2;135;143;195", "38;2;147;154;208",
                "38;2;159;165;220", "38;2;172;177;234", "38;2;189;195;246", "38;2;206;216;255"
            ],
        },
    };
}

// OSC 11 reports one to four hex digits per channel, at the terminal's precision.
flow channel(text: string) -> Option<usize> {
    if text == "" || len(text) > 4 {
        return None();
    }
    var value: usize = 0;
    var scale: usize = 1;
    for digit in chars(ascii_lowercase(text)) {
        let position = match find("0123456789abcdef", from_char(digit)) {
            Some(value) => value,
            None() => {
                return None();
            },
        };
        value = value * 16 + position;
        scale = scale * 16;
    }
    return Some(value * 255 / (scale - 1));
}

flow reported(data: bytes) -> Option<Appearance> {
    let text = utf8_decode(data, Replace).unwrap();
    let body = match strip_prefix(text, "\u{1b}]11;rgb:") {
        Some(value) => value,
        None() => {
            return None();
        },
    };
    let rgb = match strip_suffix(body, "\u{7}") {
        Some(value) => value,
        None() => strip_suffix(body, "\u{1b}\\").unwrap_or(""),
    };
    let parts = split(rgb, "/");
    if parts.len() != 3 {
        return None();
    }
    return match (
        channel(parts.get(0).unwrap()),
        channel(parts.get(1).unwrap()),
        channel(parts.get(2).unwrap())
    ) {
        (Some(r), Some(g), Some(b)) => Some(if 299 * r + 587 * g + 114 * b >= 128000 {
            Appearance.Light
        } else {
            Appearance.Dark
        }),
        _ => None(),
    };
}

flow query(terminal: TerminalSession) -> unit {
    std.terminal.write(terminal, utf8_encode("\u{1b}]11;?\u{1b}\\"));
}

public type AutoTheme = {
    appearance: Appearance,
    private ticks: usize,
};

impl AutoTheme {
    public flow open(terminal: TerminalSession) -> AutoTheme {
        query(terminal);
        return AutoTheme { appearance = Appearance.Terminal, ticks = 0 };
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
        if self.appearance == Appearance.Terminal {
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
