module nomo.adapters.tui.workspace;

import std.terminal.KeyCode;
import std.text.{ascii_lowercase, contains, from_char, trim};

public type Choice = {
    id: string,
    title: string
};

public type Turn = {
    id: usize,
    reply_to: Option<usize>,
    role: string,
    text: string,
    sent_at: Option<i128>,
    elapsed: Option<std.runtime.time.Duration>
};

// Older command substeps recorded a synthetic process result for a denied launch.
flow command_failure(text: string) -> string {
    if !std.text.starts_with(text, "{") { return text; }
    match std.json.parse(text) {
        Ok(std.json.JsonValue.Object(fields)) => match (fields.get("exit_code"), fields.get("stderr"), fields.get("stdout")) {
            (Some(std.json.JsonValue.Number(code)), Some(std.json.JsonValue.String(reason)), Some(std.json.JsonValue.String(output))) =>
                if code == 126.0 && reason == nomo.domain.commands.PermissionNotGranted && output == "" {
                    return "The Host did not authorize this command. The command did not run.";
                } else { () },
            _ => (),
        },
        _ => (),
    }
    return text;
}

public flow turn(entry: nomo.application.conversation.ports.TranscriptMessage) -> Turn {
    let item = entry.message;
    return Turn { reply_to = entry.reply_to, sent_at = entry.sent_at, id = std.text.parse_usize(item.id).unwrap(),
        role = if item.role == "error" && item.name == "operation" { "operation_error" }
            else if item.role == "error" && (item.name == "command" || item.name == "count_file") { "tool_error" } else { item.role },
        text = if item.role == "error" && item.name == "command" { command_failure(item.text) } else if item.role == "agent" {
            nomo.application.conversation.collaboration.event(item.text).map(node => node.role + " · " + node.phase + "\n"
                + (if node.detail == "" { node.brief } else { node.detail })).unwrap_or(item.name)
        } else if item.role == "team" || item.role == "team_result" { item.name + " · " + item.text } else { item.text }, elapsed = entry.elapsed };
}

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
public enum Picker { Closed, Projects, Sessions, Folder, Recovery, Models, ModelName, Files, Rename }
public enum Action { Pass, Handled, Open(string), Resume(string), Resolve(string), Model(string), BrowseFiles(string), InsertFile(string), NewChat, Rename(string) }

public type Desk = {
    earlier: i64,
    session: string,
    title: string,
    projects: Array<string>,
    sessions: Array<Choice>,
    running: Array<string>,
    unresolved: Array<Choice>,
    turns: Array<Turn>,
    queued: Array<string>,
    queue_paused: bool,
    pending: string,
    pending_at: Option<i128>,
    utc_offset: i128,
    pane: Pane,
    graph_node: string,
    tool_before: i64,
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
        earlier = 0, session = "", title = "", projects = [], sessions = [], running = [], unresolved = [], turns = [], queued = [], queue_paused = false, pending = "", pending_at = None(), utc_offset = 0,
        pane = Pane.Chat, graph_node = "nomo", tool_before = -1, picker = Picker.Closed, cursor = 0, path = "",
        directory = ".", file_error = "", files = [], model = "demo model", service = "Offline demo", models = ["demo model"]
    };
}

public flow renamed(desk: Desk, id: string, title: string) -> Desk {
    return desk {
        title = if desk.session == id { title } else { desk.title },
        sessions = desk.sessions.iter().map(item => if item.id == id { item { title } } else { item }).collect()
    };
}

public flow receive(desk: Desk, frame: Snapshot) -> Desk {
    let turns: Array<Turn> = if frame.reset { [] } else { desk.turns };
    let keep_pending = !frame.reset && desk.pending != "" && !frame.messages.iter().any(item =>
        item.role == "user" && item.text == desk.pending
    );
    return desk {
        session = frame.session,
        tool_before = if frame.reset && (desk.tool_before < 0 || desk.session != frame.session) { frame.earlier } else { desk.tool_before },
        earlier = if frame.reset { frame.earlier } else { desk.earlier },
        title = frame.title,
        projects = frame.projects,
        sessions = frame.sessions,
        unresolved = frame.unresolved,
        pending = if keep_pending { desk.pending } else { "" }, pending_at = if keep_pending { desk.pending_at } else { None() },
        pane = if frame.reset { Pane.Chat } else { desk.pane },
        turns = turns.extend(frame.messages)
    };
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
    let commands = ["/model", "/copy", "/context", "/help", "/resume", "/new", "/open", "/diff", "/history", "/fork", "/compact",
        "/status", "/sessions", "/rename", "/projects", "/git", "/read", "/tree", "/glob", "/search", "/edits",
        "/undo", "/rollback", "/recover", "/check", "/config", "/exec", "/spawn", "/jobs", "/poll", "/send",
        "/close-input", "/stop", "/job-output", "/archived-output", "/terminal", "/runs", "/resolve-run",
        "/export", "/import", "/copies", "/resume-copy", "/discard-copy", "/page", "/events", "/prompt", "/quit", "/exit"];
    return commands.retain(name => std.text.starts_with(name, left));
}

public flow single_line(value: string) -> bool {
    return !contains(value, "\n") && !contains(value, "\r");
}

public flow navigate(desk: Desk, key: KeyCode, ctrl: bool, ready: bool, browsing: bool = false) -> (Desk, Action) {
    if (ready || browsing) && key == KeyCode.Function(2) && desk.session != "" && desk.picker == Picker.Closed {
        return (desk { picker = Picker.Rename, path = desk.title }, Action.Handled);
    }
    if browsing && ctrl && key == KeyCode.Char('p') { return (desk { picker = Picker.Models, cursor = 0, path = "" }, Action.Handled); }
    if browsing && ctrl && key == KeyCode.Char('n') { return (desk { picker = Picker.Closed }, Action.NewChat); }
    if browsing && ctrl && key == KeyCode.Char('s') {
        let selected = desk.sessions.iter().position(item => item.id == desk.session).unwrap_or(0);
        return (desk { picker = Picker.Sessions, cursor = selected + 1, path = "" }, Action.Handled);
    }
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
        let field = desk.picker == Picker.Folder || desk.picker == Picker.ModelName || desk.picker == Picker.Rename;
        if field || desk.picker == Picker.Models || desk.picker == Picker.Files {
            match key {
                KeyCode.Enter => {
                    let path = trim(desk.path);
                    if field && path != "" && single_line(path) {
                        if desk.picker == Picker.Rename {
                            return (desk { picker = Picker.Closed }, Action.Rename(path));
                        }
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
                return if ready || browsing { (closed, Action.NewChat) } else { (desk, Action.Handled) };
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
