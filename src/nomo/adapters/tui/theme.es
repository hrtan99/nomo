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
    copper: string,
    jade: string,
    blocked: string,
    failed: string,
    grid: string,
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
            copper = "33",
            jade = "32",
            blocked = "33",
            failed = "31",
            grid = "2;39",
            panel = "49",
            selected = "49;7",
            trail = ["33", "33", "2;33"],
            breath = ["2;33", "2;33", "33", "33", "33", "33", "1;33", "1;33"],
        },
        Appearance.Light => Palette {
            ink = "38;2;37;43;47",
            secondary = "38;2;65;79;87",
            quiet = "38;2;81;94;102",
            rule = "38;2;121;137;145",
            copper = "38;2;137;64;26",
            jade = "38;2;38;101;77",
            blocked = "38;2;120;78;13",
            failed = "38;2;151;45;62",
            grid = "38;2;188;197;200",
            panel = "48;2;240;243;242",
            selected = "48;2;248;232;213",
            trail = ["38;2;127;52;17", "38;2;157;93;48", "38;2;182;146;111"],
            breath = [
                "38;2;161;121;85", "38;2;157;112;76", "38;2;152;103;66", "38;2;147;94;56",
                "38;2;142;84;46", "38;2;137;74;37", "38;2;132;64;27", "38;2;127;52;17"
            ],
        },
        Appearance.Dark => Palette {
            ink = "38;2;228;225;214",
            secondary = "38;2;158;175;182",
            quiet = "38;2;141;157;166",
            rule = "38;2;94;115;124",
            copper = "38;2;227;172;130",
            jade = "38;2;139;193;174",
            blocked = "38;2;223;191;113",
            failed = "38;2;224;140;146",
            grid = "38;2;53;68;75",
            panel = "48;2;20;26;30",
            selected = "48;2;36;32;29",
            trail = ["38;2;242;207;165", "38;2;174;136;102", "38;2;101;91;76"],
            breath = [
                "38;2;113;100;80", "38;2;133;113;87", "38;2;155;128;95", "38;2;179;146;106",
                "38;2;202;162;118", "38;2;224;180;137", "38;2;239;199;157", "38;2;245;211;177"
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
        }
        return self { ticks };
    }
}
