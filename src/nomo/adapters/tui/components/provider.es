module nomo.adapters.tui.components.provider;

import nomo.adapters.tui.core.ports.Provider;
import nomo.adapters.tui.render.canvas.clipped;
import nomo.application.resources.LaunchRoot;
import std.terminal.{KeyCode, KeyKind, KeyModifier, TerminalEvent, TerminalSession};
import std.text.{chars, trim};

// This entry runs without a project, model, history or network. Only the
// public catalog entry goes back to the workbench. Key input stays local.
flow printable(text: string) -> bool {
    return chars(text).all(c => c.to_u32() >= 32 && (c.to_u32() < 127 || c.to_u32() >= 160));
}

flow valid_url(url: string) -> bool {
    let base = std.text.strip_prefix(url, "https://").unwrap_or("");
    let (authority, _) = std.text.split_once(base, "/").unwrap_or((base, ""));
    let (host, number) = std.text.split_once(authority, ":").unwrap_or((authority, "443"));
    let port = std.text.parse_i32(number).unwrap_or(0);
    return host != "" && chars(host).all(c => std.text.contains("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.-", std.text.from_char(c)))
        && port > 0 && port <= 65535 && chars(number).all(c => c.is_ascii_digit())
        && !chars(base).any(c => c.is_whitespace() || c == '@' || c == '?' || c == '#' || c == '\\' || c == '*');
}

// The workbench needs a model binding before it can open. On a fresh
// installation, offer the same presets before asking for a key.
flow first_provider(terminal: TerminalSession, providers: Array<Provider>) -> Option<Provider> {
    let items = providers.push(Provider { title = "+ Add provider", service = "", models = [], key_hint = "" });
    var cursor: usize = 0;
    while true {
        let size = std.terminal.size(terminal);
        let count = if size.rows > 8 { size.rows - 8 } else { 1 };
        let first = if cursor < count { 0 } else { cursor + 1 - count };
        var lines = ["\u{1b}[H", "  \u{1b}[1;36mn o m o\u{1b}[0m   /   Choose provider", ""];
        for (index, item) in items.iter().enumerate().skip(first).take(count) {
            let prefix = if index == cursor { "\u{1b}[1;36m› " } else { "  " };
            lines = lines.push(prefix + clipped(item.title, if size.cols > 3 { size.cols - 3 } else { 1 }) + "\u{1b}[0m");
        }
        lines = lines.extend(["", "  ↑↓ select    Enter configure    Esc cancel"]);
        std.terminal.write(terminal, (std.text.join(lines, "\u{1b}[K\r\n") + "\u{1b}[J").utf8);
        std.terminal.flush(terminal);
        match std.terminal.read_event(terminal) {
            Some(TerminalEvent::Key(key)) => {
                if key.kind == KeyKind::Release { continue; }
                match key.code {
                    KeyCode::Escape => { return None(); },
                    KeyCode::Up => { if cursor > 0 { cursor = cursor - 1; } },
                    KeyCode::Down => { if cursor + 1 < items.len() { cursor = cursor + 1; } },
                    KeyCode::Enter => { return items.get(cursor); },
                    KeyCode::Char(c) => {
                        if key.modifiers.contains(KeyModifier::Ctrl) && (c == 'c' || c == 'q') { return None(); }
                    },
                    _ => (),
                }
            },
            None() => { return None(); },
            _ => (),
        }
    }
    return None();
}

flow draw(terminal: TerminalSession, values: Array<string>, field: usize, error: string, reuse: bool) -> unit {
    let width = std.terminal.size(terminal).cols;
    let labels = ["Provider name", "Base URL", "Model IDs", "API key"];
    var lines = ["\u{1b}[1;1H\u{1b}[2K", "  \u{1b}[1;36mn o m o\u{1b}[0m   /   Provider settings", "",
        "  OpenAI-compatible endpoint  ·  HTTPS", ""];
    for (i, label) in labels.iter().enumerate() {
        let prefix = if i == field { "\u{1b}[1;36m› " } else { "  " };
        let value = values.get(i).unwrap();
        let visible = if i == 3 && value != "" { "••••••••" }
            else if i == 3 && reuse { "Use existing key" }
            else if i == 2 && value == "" { "Auto" }
            else { value };
        let text = label + "   " + visible + (if i == field { "▏" } else { "" });
        lines = lines.push(prefix + clipped(text, if width > 3 { width - 3 } else { 1 }) + "\u{1b}[0m");
    }
    let hints = ["Display name in the provider menu.", "Base URL only, e.g. https://api.minimax.cn/v1",
        "Leave blank to fetch models, or enter IDs separated by commas.",
        if values.get(2) != Some("") { "Manual list. Enter saves without a network request." }
        else if reuse { "Enter refreshes models using this key. Paste a new key to replace it." }
        else { "Paste a key. Enter requests the model list from this provider." }];
    let hint = if error == "" { hints.get(field).unwrap() } else { "\u{1b}[31m" + error + "\u{1b}[0m" };
    let footer = ["", "  " + hint, "", "  Keys are stored locally in a private file (0600).",
        "  Enter " + (if field == 3 && values.get(2) == Some("") { "get models" } else if field == 3 { "save" } else { "next" }) + "    ↑↓ move    Ctrl+U clear    Esc cancel"];
    std.terminal.write(terminal, (std.text.join(lines.extend(footer), "\u{1b}[K\r\n") + "\u{1b}[J").utf8);
    std.terminal.flush(terminal);
}

public flow edit(terminal: TerminalSession, argv: Array<string>) -> bool ![
    std.effects.Terminal::size, std.effects.Terminal::read_event,
    std.effects.Terminal::write, std.effects.Terminal::flush,
    std.effects.Fs::atomic_replace<LaunchRoot>, Error<std.fs.IOError>,
    Error<std.terminal.TerminalError>, Error<IndexError>, Error<BudgetExceeded>
] {
    let (name, original) = if argv.get(3) == Some("choose") {
        match first_provider(terminal, nomo.adapters.tui.core.session.providers(argv)) {
            Some(item) => (if item.service == "" { "" } else { item.title }, item.service),
            None() => { return false; },
        }
    } else { (argv.get(1).unwrap_or(""), argv.get(2).unwrap_or("")) };
    var values = [name, original, "", ""];
    var field: usize = if original == "" { 0 } else { 3 };
    var error = "";
    while true {
        let reuse = argv.get(3) == Some("reuse") && values.get(1) == Some(original);
        draw(terminal, values, field, error, reuse);
        error = "";
        let text = values.get(field).unwrap();
        var next = text;
        match std.terminal.read_event(terminal) {
            Some(TerminalEvent::Paste(value)) => {
                let pasted = trim(value);
                if printable(pasted) { next = text + pasted; }
                else { error = "Paste a single line."; }
            },
            Some(TerminalEvent::Key(key)) => {
                if key.kind == KeyKind::Release { continue; }
                let ctrl = key.modifiers.contains(KeyModifier::Ctrl);
                match key.code {
                    KeyCode::Escape => { return false; },
                    KeyCode::Char(c) => {
                        if ctrl && (c == 'q' || c == 'c') { return false; }
                        if ctrl && c == 'u' { next = ""; }
                        if !ctrl && printable(std.text.from_char(c)) { next = text + std.text.from_char(c); }
                    },
                    KeyCode::Backspace => {
                        match std.text.unicode.grapheme_indices(text).last() {
                            Some((at, _)) => { next = std.text.get_byte_slice(text, [0, at)).unwrap(); },
                            None() => (),
                        }
                    },
                    KeyCode::Up => { if field > 0 { field = field - 1; } continue; },
                    KeyCode::Down => { if field < 3 { field = field + 1; } continue; },
                    KeyCode::Tab => { field = (field + 1) % 4; continue; },
                    KeyCode::Enter => {
                        if field < 3 { field = field + 1; continue; }
                        let title = trim(values.get(0).unwrap());
                        let base = trim(values.get(1).unwrap());
                        let service = std.text.strip_suffix(base, "/").unwrap_or(base);
                        let models = std.collections.unique(std.text.split(values.get(2).unwrap(), ",").iter()
                            .map(id => trim(id)).filter(id => id != "").collect());
                        let key_text = trim(text);
                        if title == "" { field = 0; error = "Enter a provider name."; continue; }
                        if !valid_url(service) { field = 1; error = "Enter an HTTPS base URL without credentials or query parameters."; continue; }
                        if models.iter().any(id => chars(id).any(c => c.is_whitespace())) {
                            field = 2; error = "Enter one or more model IDs without spaces."; continue;
                        }
                        if (key_text == "" && !reuse) || chars(key_text).any(c => c.is_whitespace()) {
                            error = "Enter an API key without whitespace."; continue;
                        }
                        let provider = Provider { title, service, models, key_hint = "Nomo · private file (0600)" };
                        let metadata = nomo.domain.wire.encode(provider, "Invalid provider", "Could not encode provider").unwrap();
                        if key_text != "" {
                            std.fs.atomic_replace(std.fs.path<LaunchRoot>("key").unwrap(), key_text.utf8);
                        }
                        std.fs.atomic_replace(std.fs.path<LaunchRoot>("provider.json").unwrap(), metadata.utf8);
                        return true;
                    },
                    _ => (),
                }
            },
            None() => { return false; },
            _ => (),
        }
        if next != text { values = values.set(field, next)?.unwrap(); }
    }
    return false;
}
