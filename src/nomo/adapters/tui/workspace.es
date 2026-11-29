module nomo.adapters.tui.workspace;

import std.terminal.KeyCode;
import std.text.{contains, from_char, trim};

public type Choice = {
    id: string,
    title: string
};

public type Turn = {
    role: string,
    text: string,
    elapsed: Option<std.runtime.time.Duration>
};

public flow duration_text(value: std.runtime.time.Duration) -> string {
    return std.text.from_u128(value.millis / 1000) + "."
        + std.text.from_u128(value.millis / 100 % 10) + "s";
}

// Typed application snapshots are mapped here by the Nomo presentation adapter.
public type Snapshot = {
    session: string,
    title: string,
    projects: Array<string>,
    sessions: Array<Choice>,
    unresolved: Array<Choice>,
    reset: bool,
    messages: Array<Turn>
};

public enum Pane { Chat, Activity, Graph }
public enum Picker { Closed, Projects, Sessions, Folder, Recovery, Models, ModelName }
public enum Action { Pass, Handled, Open(string), Resume(string), Resolve(string), Model(string), NewChat }

public type Desk = {
    session: string,
    title: string,
    projects: Array<string>,
    sessions: Array<Choice>,
    unresolved: Array<Choice>,
    turns: Array<Turn>,
    pending: string,
    pane: Pane,
    picker: Picker,
    cursor: usize,
    path: string,
    model: string,
    service: string,
    models: Array<string>
};

public flow empty() -> Desk {
    return Desk {
        session = "", title = "", projects = [], sessions = [], unresolved = [], turns = [], pending = "",
        pane = Pane.Chat, picker = Picker.Closed, cursor = 0, path = "",
        model = "demo model", service = "Offline demo", models = []
    };
}

public flow receive(desk: Desk, frame: Snapshot) -> Desk {
    let turns: Array<Turn> = if frame.reset { [] } else { desk.turns };
    return desk {
        session = frame.session,
        title = frame.title,
        projects = frame.projects,
        sessions = frame.sessions,
        unresolved = frame.unresolved,
        pending = "",
        pane = if frame.reset { Pane.Chat }
            else if desk.pending != "" && !frame.messages.iter().any(item => item.role == "assistant" || item.role == "error") { Pane.Activity }
            else { desk.pane },
        turns = turns.extend(frame.messages)
    };
}

public flow choices(desk: Desk) -> Array<Choice> {
    if desk.picker == Picker.Models {
        let names = [desk.model].extend(desk.models.retain(name => name != desk.model));
        return names.iter().map(name => Choice { id = name, title = name }).collect()
            .push(Choice { id = "", title = "+ Enter another model ID" });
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

public flow single_line(value: string) -> bool {
    return !contains(value, "\n") && !contains(value, "\r");
}

public flow navigate(desk: Desk, key: KeyCode, ctrl: bool, ready: bool) -> (Desk, Action) {
    if ready && ctrl {
        if key == KeyCode.Char('p') {
            return (desk { picker = Picker.Models, cursor = 0 }, Action.Handled);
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
        if desk.picker == Picker.Folder || desk.picker == Picker.ModelName {
            match key {
                KeyCode.Enter => {
                    let path = trim(desk.path);
                    if path != "" && single_line(path) {
                        if desk.picker == Picker.ModelName {
                            return (desk { picker = Picker.Closed }, Action.Model(path));
                        }
                        return (desk { picker = Picker.Closed }, Action.Open(path));
                    }
                },
                KeyCode.Backspace => {
                    match std.text.unicode.grapheme_indices(desk.path).last() {
                        Some((at, _)) => { return (desk { path = std.text.get_byte_slice(desk.path, [0, at)).unwrap() }, Action.Handled); },
                        None() => (),
                    }
                },
                KeyCode.Char(value) => {
                    if ctrl && value == 'u' {
                        return (desk { path = "" }, Action.Handled);
                    }
                    if !ctrl {
                        return (desk { path = desk.path + from_char(value) }, Action.Handled);
                    }
                },
                _ => (),
            }
            return (desk, Action.Handled);
        }
        let items = choices(desk);
        if key == KeyCode.Up && desk.cursor > 0 {
            return (desk { cursor = desk.cursor - 1 }, Action.Handled);
        }
        if key == KeyCode.Down && desk.cursor + 1 < items.len() {
            return (desk { cursor = desk.cursor + 1 }, Action.Handled);
        }
        if key == KeyCode.Enter {
            let item = items.get(desk.cursor).unwrap();
            if desk.picker == Picker.Projects && desk.cursor == 0 {
                return (desk { picker = Picker.Folder }, Action.Handled);
            }
            let closed = desk { picker = Picker.Closed };
            if desk.picker == Picker.Models {
                if item.id == "" {
                    return (desk { picker = Picker.ModelName, path = "" }, Action.Handled);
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
