module gui.workspace;

import std.agent.message.Message;
import std.terminal.KeyCode;
import std.text.{contains, from_char, trim};

public type Choice = {
    id: string,
    title: string
};

public type Turn = {
    role: string,
    text: string
};

// Native sends the durable user/assistant messages added since its last frame.
type Frame = {
    session: string,
    title: string,
    projects: Array<string>,
    sessions: Array<Choice>,
    reset: bool,
    messages: Array<Recorded>
};
type Recorded = { id: string, role: string, name: string, text: string };

public enum Pane { Chat, Activity, Graph }
public enum Picker { Closed, Projects, Sessions, Folder }
public enum Action { Pass, Handled, Open(string), Resume(string), NewChat }

public type Desk = {
    session: string,
    title: string,
    projects: Array<string>,
    sessions: Array<Choice>,
    turns: Array<Turn>,
    pending: string,
    pane: Pane,
    picker: Picker,
    cursor: usize,
    path: string
};

public flow empty() -> Desk {
    return Desk {
        session = "", title = "", projects = [], sessions = [], turns = [], pending = "",
        pane = Pane.Chat, picker = Picker.Closed, cursor = 0, path = ""
    };
}

public flow receive(desk: Desk, json: string) -> Desk {
    let frame = Message.new(std.json.parse(json).unwrap()).cast<Frame>().unwrap().body;
    let turns: Array<Turn> = if frame.reset { [] } else { desk.turns };
    return desk {
        session = frame.session,
        title = frame.title,
        projects = frame.projects,
        sessions = frame.sessions,
        pending = "",
        pane = if frame.reset { Pane.Chat }
            else if desk.pending != "" && !frame.messages.iter().any(item => item.role == "assistant") { Pane.Activity }
            else { desk.pane },
        turns = turns.extend(frame.messages.iter().map(item => Turn { role = item.role, text = item.text }).collect())
    };
}

public flow choices(desk: Desk) -> Array<Choice> {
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
        if desk.picker == Picker.Folder {
            match key {
                KeyCode.Enter => {
                    let path = trim(desk.path);
                    if path != "" && single_line(path) {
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
