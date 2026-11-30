module nomo.adapters.tui.workspace;

import std.terminal.KeyCode;
import std.text.{ascii_lowercase, contains, from_char, trim};

public type Choice = {
    id: string,
    title: string
};

public type Turn = {
    id: usize,
    role: string,
    text: string,
    sent_at: Option<i128>,
    elapsed: Option<std.runtime.time.Duration>
};

public flow duration_text(value: std.runtime.time.Duration) -> string {
    return std.text.from_u128(value.millis / 1000) + "."
        + std.text.from_u128(value.millis / 100 % 10) + "s";
}

// Convert the launcher's signed HHMM offset into minutes.
public flow zone_minutes(value: string) -> i128 {
    let offset = std.text.parse_i128(std.text.strip_prefix(value, "+").unwrap_or(value)).unwrap_or(0);
    return offset / 100 * 60 + offset % 100;
}

flow two(value: i128) -> string {
    return std.text.pad_start(std.text.from_i128(value), 2, '0');
}

public flow timestamp(millis: i128, offset: i128) -> string {
    let seconds = millis / 1000 + offset * 60;
    let day = ((seconds % 86400) + 86400) % 86400;
    // Gregorian 400-year eras with March as month zero (Unix day zero is 1970-01-01).
    let z = (seconds - day) / 86400 + 719468;
    let era = (if z < 0 { z - 146096 } else { z }) / 146097;
    let doe = z - era * 146097;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = yoe + era * 400 + (if month <= 2 { 1 } else { 0 });
    return std.text.from_i128(year) + "-" + two(month) + "-" + two(doy - (153 * mp + 2) / 5 + 1)
        + " " + two(day / 3600) + ":" + two(day / 60 % 60) + ":" + two(day % 60);
}

// Typed application snapshots are mapped here by the Nomo presentation adapter.
public type Snapshot = {
    session: string,
    title: string,
    projects: Array<string>,
    sessions: Array<Choice>,
    unresolved: Array<Choice>,
    reset: bool,
    earlier: i64,
    messages: Array<Turn>
};

public enum Pane { Chat, Activity, Graph }
public enum Picker { Closed, Projects, Sessions, Folder, Recovery, Models, ModelName, Files }
public enum Action { Pass, Handled, Open(string), Resume(string), Resolve(string), Model(string), BrowseFiles(string), InsertFile(string), NewChat }

public type Desk = {
    earlier: i64,
    session: string,
    title: string,
    projects: Array<string>,
    sessions: Array<Choice>,
    unresolved: Array<Choice>,
    turns: Array<Turn>,
    queued: Array<string>,
    queue_paused: bool,
    pending: string,
    pending_at: Option<i128>,
    utc_offset: i128,
    pane: Pane,
    picker: Picker,
    cursor: usize,
    path: string,
    model: string,
    service: string,
    directory: string,
    file_error: string,
    files: Array<Choice>,
    models: Array<string>
};

public flow empty() -> Desk {
    return Desk {
        earlier = 0, session = "", title = "", projects = [], sessions = [], unresolved = [], turns = [], queued = [], queue_paused = false, pending = "", pending_at = None(), utc_offset = 0,
        pane = Pane.Chat, picker = Picker.Closed, cursor = 0, path = "",
        directory = ".", file_error = "", files = [], model = "demo model", service = "Offline demo", models = ["demo model"]
    };
}

public flow receive(desk: Desk, frame: Snapshot) -> Desk {
    let turns: Array<Turn> = if frame.reset { [] } else { desk.turns };
    return desk {
        session = frame.session,
        earlier = if frame.reset { frame.earlier } else { desk.earlier },
        title = frame.title,
        projects = frame.projects,
        sessions = frame.sessions,
        unresolved = frame.unresolved,
        pending = "", pending_at = None(),
        pane = if frame.reset { Pane.Chat }
            else if desk.pending != "" && !frame.messages.iter().any(item => item.role == "assistant" || item.role == "error") { Pane.Activity }
            else { desk.pane },
        turns = turns.extend(frame.messages)
    };
}

// IDs from Ark's Coding Plan configuration guide and its platform text/tool catalog.
// These two Chat Completions endpoints accept different model IDs.
public flow model_list(current: string, service: string, configured: string) -> Array<string> {
    let endpoint = std.text.strip_suffix(service, "/").unwrap_or(service);
    let catalog: Array<string> = match endpoint {
        "https://ark.cn-beijing.volces.com/api/coding/v3" => [
            "ark-code-latest", "doubao-seed-evolving", "doubao-seed-2.1-pro", "doubao-seed-2.1-lite",
            "doubao-seed-2.0-mini", "glm-5.3", "glm-latest", "glm-5.4", "glm-5.3-flash",
            "deepseek-v4.1-flash", "deepseek-v4.1-flash-economy", "deepseek-v4-flash",
            "deepseek-v4-pro", "kimi-k2.8-preview", "kimi-k3.1-pro",
        ],
        "https://ark.cn-beijing.volces.com/api/v3" => [
            "doubao-seed-evolving", "doubao-seed-2-1-pro-260915", "doubao-seed-2-1-lite-260915",
            "doubao-seed-2-1-turbo-260628", "doubao-seed-2-1-pro-260628", "doubao-seed-2-0-lite-260428",
            "doubao-seed-2-0-mini-260428", "doubao-seed-2-0-pro-260215", "doubao-seed-character-260628",
            "doubao-seed-character-251128", "glm-5-3-flash-260828", "glm-5-2-260617", "kimi-k3-1-pro-261024",
            "deepseek-v4-1-flash-261017", "deepseek-v4-1-flash-260910", "deepseek-v4-1-flash-economy-261017",
            "deepseek-v4-pro-ga-260813", "deepseek-v4-flash-ga-260731",
        ],
        _ => [],
    };
    let extra = std.text.split(configured, ",").iter().map(trim).filter(name => name != "").collect();
    return std.collections.unique([current].extend(extra).extend(catalog));
}

public flow choices(desk: Desk) -> Array<Choice> {
    if desk.picker == Picker.Models {
        let query = ascii_lowercase(trim(desk.path));
        let endpoint = std.text.strip_suffix(desk.service, "/").unwrap_or(desk.service);
        return desk.models.iter().filter(name => contains(ascii_lowercase(name), query))
            .map(name => {
                let note = match (endpoint, name) {
                    ("https://ark.cn-beijing.volces.com/api/coding/v3", "ark-code-latest") => "  ·  Ark console selection",
                    ("https://ark.cn-beijing.volces.com/api/coding/v3", "glm-latest") => "  ·  alias of glm-5.3",
                    ("https://ark.cn-beijing.volces.com/api/v3", "doubao-seed-2-0-pro-260215") => "  ·  retiring",
                    _ => "",
                };
                return Choice { id = name, title = name + note };
            }).collect()
            .push(Choice { id = "", title = "+ Enter another model ID" });
    }
    if desk.picker == Picker.Files {
        let query = ascii_lowercase(desk.path);
        return desk.files.retain(item => contains(ascii_lowercase(item.title), query));
    }
    if desk.picker == Picker.Recovery {
        return desk.unresolved;
    }
    if desk.picker == Picker.Projects {
        let rows = desk.projects.iter().map(path => Choice { id = path, title = path }).collect();
        return [Choice { id = "", title = "+ Open folder by path" }].extend(rows);
    }
    return [Choice { id = "", title = "+ New conversation" }].extend(desk.sessions);
}

public flow completions(left: string, right: string) -> Array<string> {
    if right != "" || !std.text.starts_with(left, "/") || contains(left, " ") || !single_line(left) { return []; }
    let commands = ["/model", "/help", "/resume", "/new", "/open", "/diff", "/history", "/fork", "/compact",
        "/status", "/sessions", "/rename", "/projects", "/git", "/read", "/tree", "/glob", "/search", "/edits",
        "/undo", "/rollback", "/recover", "/check", "/config", "/exec", "/spawn", "/jobs", "/poll", "/send",
        "/close-input", "/stop", "/job-output", "/archived-output", "/terminal", "/runs", "/resolve-run",
        "/export", "/import", "/copies", "/resume-copy", "/discard-copy", "/page", "/events", "/prompt", "/quit", "/exit"];
    return commands.retain(name => std.text.starts_with(name, left));
}

public flow single_line(value: string) -> bool {
    return !contains(value, "\n") && !contains(value, "\r");
}

public flow navigate(desk: Desk, key: KeyCode, ctrl: bool, ready: bool) -> (Desk, Action) {
    if ready && ctrl {
        if key == KeyCode.Char('p') {
            return (desk { picker = Picker.Models, cursor = 0, path = "" }, Action.Handled);
        }
        if key == KeyCode.Char('r') && !desk.unresolved.is_empty() {
            return (desk { picker = Picker.Recovery, cursor = 0 }, Action.Handled);
        }
        if key == KeyCode.Char('o') || key == KeyCode.Char('s') {
            let picker = if key == KeyCode.Char('o') { Picker.Projects } else { Picker.Sessions };
            return (desk { picker, cursor = 0, path = "" }, Action.Handled);
        }
        if key == KeyCode.Char('n') {
            return (desk { picker = Picker.Closed }, Action.NewChat);
        }
    }
    if desk.picker != Picker.Closed {
        if key == KeyCode.Escape {
            return (desk { picker = Picker.Closed }, Action.Handled);
        }
        let field = desk.picker == Picker.Folder || desk.picker == Picker.ModelName;
        if field || desk.picker == Picker.Models || desk.picker == Picker.Files {
            match key {
                KeyCode.Enter => {
                    let path = trim(desk.path);
                    if field && path != "" && single_line(path) {
                        if desk.picker == Picker.ModelName {
                            return (desk { picker = Picker.Closed }, Action.Model(path));
                        }
                        return (desk { picker = Picker.Closed }, Action.Open(path));
                    }
                },
                KeyCode.Backspace => {
                    match std.text.unicode.grapheme_indices(desk.path).last() {
                        Some((at, _)) => { return (desk { path = std.text.get_byte_slice(desk.path, [0, at)).unwrap(), cursor = 0 }, Action.Handled); },
                        None() => (),
                    }
                },
                KeyCode.Char(value) => {
                    if ctrl && value == 'u' {
                        return (desk { path = "", cursor = 0 }, Action.Handled);
                    }
                    if !ctrl {
                        return (desk { path = desk.path + from_char(value), cursor = 0 }, Action.Handled);
                    }
                },
                _ => (),
            }
            if field { return (desk, Action.Handled); }
        }
        let items = choices(desk);
        if key == KeyCode.Up && desk.cursor > 0 {
            return (desk { cursor = desk.cursor - 1 }, Action.Handled);
        }
        if key == KeyCode.Down && desk.cursor + 1 < items.len() {
            return (desk { cursor = desk.cursor + 1 }, Action.Handled);
        }
        if key == KeyCode.Enter {
            let item = match items.get(desk.cursor) { Some(value) => value, None() => { return (desk, Action.Handled); } };
            if desk.picker == Picker.Files {
                if std.text.ends_with(item.id, "/") { return (desk, Action.BrowseFiles(std.text.strip_suffix(item.id, "/").unwrap())); }
                return (desk { picker = Picker.Closed }, Action.InsertFile(item.id));
            }
            if desk.picker == Picker.Projects && desk.cursor == 0 {
                return (desk { picker = Picker.Folder }, Action.Handled);
            }
            let closed = desk { picker = Picker.Closed };
            if desk.picker == Picker.Models {
                if item.id == "" {
                    return (desk { picker = Picker.ModelName, path = trim(desk.path) }, Action.Handled);
                }
                return (closed, Action.Model(item.id));
            }
            if desk.picker == Picker.Recovery {
                return (closed, Action.Resolve(item.id));
            }
            if desk.picker == Picker.Projects {
                return (closed, Action.Open(item.id));
            }
            if desk.cursor == 0 {
                return (closed, Action.NewChat);
            }
            return (closed, Action.Resume(item.id));
        }
        return (desk, Action.Handled);
    }
    if ctrl && key == KeyCode.Char('l') {
        return (desk { pane = if desk.pane == Pane.Activity { Pane.Chat } else { Pane.Activity } }, Action.Handled);
    }
    if key == KeyCode.Tab {
        return (desk { pane = if desk.pane == Pane.Graph { Pane.Chat } else { Pane.Graph } }, Action.Handled);
    }
    return (desk, Action.Pass);
}
