module nomo.adapters.tui.samples;

import nomo.adapters.tui.state.Dashboard;
import nomo.adapters.tui.workspace.{Action, Choice, Desk, Pane, Turn, empty};

public let ActivityLines = ["Offline demo. Open a real project with ./gui/run PATH."];

flow conversation(desk: Desk, item: Choice) -> Desk {
    let turns = match item.id {
        "reading-1" => [
            Turn { reply_to = None(), id = 0, sent_at = Some(1796000640000), elapsed = None(), role = "user", text = "Where does the reader save its position?" },
            Turn { reply_to = None(), id = 1, sent_at = Some(1796000677000), elapsed = None(), role = "assistant", text = "Bookmarks and the last reading position live in storage. The engine restores both when a reader reopens the document." },
            Turn { reply_to = None(), id = 2, sent_at = Some(1796000714000), elapsed = None(), role = "user", text = "Which agent owns that handoff?" },
            Turn { reply_to = None(), id = 3, sent_at = Some(1796000751000), elapsed = None(), role = "assistant",
                text = "Engine restores the reading position. Storage owns the saved bookmark, and Review checks that reopening returns to the same passage." }
        ],
        "reading-2" => [
            Turn { reply_to = None(), id = 0, sent_at = Some(1796000640000), elapsed = None(), role = "user", text = "What happens if I close the reader during a save?" },
            Turn { reply_to = None(), id = 1, sent_at = Some(1796000677000), elapsed = None(), role = "assistant", text = "The previous bookmark stays available until the new save completes. The recovery check exercises that handoff." }
        ],
        "notes-1" => [
            Turn { reply_to = None(), id = 0, sent_at = Some(1796000640000), elapsed = None(), role = "user", text = "Show me how notes are organized." },
            Turn { reply_to = None(), id = 1, sent_at = Some(1796000677000), elapsed = None(), role = "assistant", text = "Each notebook has a title and an ordered list of entries. Open a notebook to review its entries." }
        ],
        _ => [],
    };
    return desk { session = item.id, title = item.title, turns, pane = Pane.Chat };
}

public flow workspace(project: string) -> Desk {
    let base = empty();
    let sessions = if project == "reading-room" {
        [Choice { id = "reading-1", title = "Reading position" }, Choice { id = "reading-2", title = "Bookmark recovery" }]
    } else {
        [Choice { id = "notes-1", title = "Notebook layout" }]
    };
    return conversation(base { projects = ["reading-room", "field-notes"], sessions }, sessions.get(0).unwrap());
}

public flow apply(desk: Desk, dashboard: Dashboard, action: Action) -> (Desk, Dashboard) {
    match action {
        Action.Rename(title) => { return (nomo.adapters.tui.workspace.renamed(desk, desk.session, title), dashboard); },
        Action.Open(path) => {
            if desk.projects.iter().any(item => item == path) {
                return (workspace(path), dashboard { project = path });
            }
            return (desk { pane = Pane.Activity }, dashboard);
        },
        Action.Resume(id) => {
            let item = desk.sessions.iter().find(item => item.id == id).unwrap();
            return (conversation(desk, item), dashboard);
        },
        Action.NewChat => {
            let item = Choice { id = "sample-" + std.text.from_usize(desk.sessions.len() + 1), title = "New conversation" };
            return (conversation(desk { sessions = desk.sessions.push(item) }, item), dashboard);
        },
        Action.Model(name) => { return (desk { model = name, models = std.collections.unique([name].extend(desk.models)) }, dashboard); },
        _ => { return (desk, dashboard); },
    }
}

public flow render(desk: Desk, dashboard: Dashboard, size: nomo.adapters.tui.view.Size, colors: nomo.adapters.tui.theme.Palette, scroll: usize = 0,
    cache: Option<nomo.adapters.tui.view.TranscriptCache> = None()) -> nomo.adapters.tui.view.Frame {
    return nomo.adapters.tui.view.conversation(dashboard, desk, size,
        ActivityLines, "",
        "", "", "Demo conversation", scroll, colors, cache);
}
