module nomo.adapters.tui.components.workspace;

import nomo.adapters.tui.core.ports.Action;
import nomo.adapters.tui.core.ports.Choice;
import nomo.adapters.tui.core.ports.Dashboard;
import nomo.adapters.tui.core.ports.Desk;
import nomo.adapters.tui.render.canvas.Frame;
import std.terminal.KeyCode;
import nomo.adapters.tui.render.canvas.Painter;
import nomo.adapters.tui.render.theme.Palette;
import nomo.adapters.tui.core.ports.Pane;
import nomo.adapters.tui.core.ports.Picker;
import nomo.adapters.tui.render.canvas.Size;
import std.text.TextBuilder;
import std.text.ascii_lowercase;
import nomo.adapters.tui.render.canvas.clipped;
import std.text.contains;
import nomo.adapters.tui.render.canvas.escape;
import nomo.adapters.tui.render.canvas.fitted;
import nomo.adapters.tui.components.composer.folder_editor;
import std.text.from_char;
import nomo.adapters.tui.render.canvas.logo;
import nomo.adapters.tui.components.composer.model_width;
import nomo.adapters.tui.render.canvas.rail_label;
import nomo.adapters.tui.render.canvas.rail_width;
import nomo.adapters.tui.render.canvas.reading_left;
import nomo.adapters.tui.render.canvas.reading_width;
import nomo.adapters.tui.core.session.single_line;
import nomo.adapters.tui.render.canvas.tab;
import std.text.trim;

flow selected_service(desk: Desk) -> string {
    let service = if desk.browsing_service == "" { desk.service } else { desk.browsing_service };
    return std.text.strip_suffix(service, "/").unwrap_or(service);
}

public flow choices(desk: Desk) -> Array<Choice> {
    if desk.picker == Picker::Providers {
        let items = desk.providers.iter().map(provider => {
            let note = if provider.models.is_empty() { "  ·  Add key" }
                else if provider.service == desk.service { "  ·  current" } else { "" };
            return Choice { id = provider.service, title = provider.title + note };
        }).collect();
        return if desk.manage_providers { items.push(Choice { id = "", title = "+ Add provider" }) } else { items };
    }
    if desk.picker == Picker::Models {
        let query = ascii_lowercase(trim(desk.path));
        let endpoint = selected_service(desk);
        let catalog = desk.providers.iter().find(provider => provider.service == endpoint).map(provider => provider.models).unwrap_or([]);
        let models = if desk.browsing_service == "" || endpoint == desk.service { std.collections.unique(desk.models.extend(catalog)) } else { catalog };
        return models.iter().filter(name => contains(ascii_lowercase(name), query))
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
    if desk.picker == Picker::Files {
        let query = ascii_lowercase(desk.path);
        return desk.files.retain(item => contains(ascii_lowercase(item.title), query));
    }
    if desk.picker == Picker::Recovery {
        return desk.unresolved;
    }
    if desk.picker == Picker::Projects {
        let rows = desk.projects.iter().map(path => Choice { id = path, title = path }).collect();
        return [Choice { id = "", title = "+ Open folder by path" }].extend(rows);
    }
    return [Choice { id = "", title = "+ New conversation" }].extend(desk.sessions);
}

public flow navigate(desk: Desk, key: KeyCode, ctrl: bool, ready: bool, browsing: bool = false) -> (Desk, Action) {
    if desk.picker == Picker::AgentHelp {
        return (if key == KeyCode::Escape || key == KeyCode::Char('?') || key == KeyCode::Tab { desk { picker = Picker::Closed } } else { desk }, Action::Handled);
    }
    if !ctrl && desk.pane == Pane::Graph && desk.picker == Picker::Closed && key == KeyCode::Char('?') {
        return (desk { picker = Picker::AgentHelp }, Action::Handled);
    }
    if (ready || browsing) && key == KeyCode::Function(2) && desk.session != "" && desk.picker == Picker::Closed {
        return (desk { picker = Picker::Rename, path = desk.title }, Action::Handled);
    }
    if browsing && ctrl && key == KeyCode::Char('p') { return (desk { picker = Picker::Models, cursor = 0, path = "", browsing_service = "" }, Action::Handled); }
    if browsing && ctrl && key == KeyCode::Char('n') { return (desk { picker = Picker::Closed }, Action::NewChat); }
    if browsing && ctrl && key == KeyCode::Char('s') {
        let selected = desk.sessions.iter().position(item => item.id == desk.session).unwrap_or(0);
        return (desk { picker = Picker::Sessions, cursor = selected + 1, path = "" }, Action::Handled);
    }
    if ready && ctrl {
        if key == KeyCode::Char('p') {
            return (desk { picker = Picker::Models, cursor = 0, path = "", browsing_service = "" }, Action::Handled);
        }
        if key == KeyCode::Char('r') && !desk.unresolved.is_empty() {
            return (desk { picker = Picker::Recovery, cursor = 0 }, Action::Handled);
        }
        if key == KeyCode::Char('o') || key == KeyCode::Char('s') {
            let picker = if key == KeyCode::Char('o') { Picker::Projects } else { Picker::Sessions };
            return (desk { picker, cursor = 0, path = "" }, Action::Handled);
        }
        if key == KeyCode::Char('n') {
            return (desk { picker = Picker::Closed }, Action::NewChat);
        }
    }
    if desk.picker != Picker::Closed {
        if key == KeyCode::Escape {
            return (desk { picker = Picker::Closed }, Action::Handled);
        }
        if key == KeyCode::Tab && (desk.manage_providers || !desk.providers.is_empty()) {
            if desk.picker == Picker::Models {
                let cursor = desk.providers.iter().position(item => item.service == selected_service(desk)).unwrap_or(0);
                return (desk { picker = Picker::Providers, cursor, path = "" }, Action::Handled);
            }
            if desk.picker == Picker::Providers {
                return (desk { picker = Picker::Models, cursor = 0, path = "" }, Action::Handled);
            }
        }
        let field = desk.picker == Picker::Folder || desk.picker == Picker::ModelName || desk.picker == Picker::Rename;
        if field || desk.picker == Picker::Models || desk.picker == Picker::Files {
            match key {
                KeyCode::Enter => {
                    let path = trim(desk.path);
                    if field && path != "" && single_line(path) {
                        if desk.picker == Picker::Rename {
                            return (desk { picker = Picker::Closed }, Action::Rename(path));
                        }
                        if desk.picker == Picker::ModelName {
                            return (desk { picker = Picker::Closed }, Action::Model(path));
                        }
                        return (desk { picker = Picker::Closed }, Action::Open(path));
                    }
                },
                KeyCode::Backspace => {
                    match std.text.unicode.grapheme_indices(desk.path).last() {
                        Some((at, _)) => { return (desk { path = std.text.get_byte_slice(desk.path, [0, at)).unwrap(), cursor = 0 }, Action::Handled); },
                        None() => (),
                    }
                },
                KeyCode::Char(value) => {
                    if ctrl && value == 'u' {
                        return (desk { path = "", cursor = 0 }, Action::Handled);
                    }
                    if !ctrl {
                        return (desk { path = desk.path + from_char(value), cursor = 0 }, Action::Handled);
                    }
                },
                _ => (),
            }
            if field { return (desk, Action::Handled); }
        }
        let items = choices(desk);
        if desk.manage_providers && desk.picker == Picker::Providers && key == KeyCode::Char('e') {
            return (desk { picker = Picker::Closed }, Action::ConfigureProvider(items.get(desk.cursor).unwrap().id));
        }
        if key == KeyCode::Up && desk.cursor > 0 {
            return (desk { cursor = desk.cursor - 1 }, Action::Handled);
        }
        if key == KeyCode::Down && desk.cursor + 1 < items.len() {
            return (desk { cursor = desk.cursor + 1 }, Action::Handled);
        }
        if key == KeyCode::Enter {
            let item = match items.get(desk.cursor) { Some(value) => value, None() => { return (desk, Action::Handled); } };
            if desk.picker == Picker::Files {
                if std.text.ends_with(item.id, "/") { return (desk, Action::BrowseFiles(std.text.strip_suffix(item.id, "/").unwrap())); }
                return (desk { picker = Picker::Closed }, Action::InsertFile(item.id));
            }
            if desk.picker == Picker::Projects && desk.cursor == 0 {
                return (desk { picker = Picker::Folder }, Action::Handled);
            }
            let closed = desk { picker = Picker::Closed };
            if desk.picker == Picker::Providers {
                if item.id == "" || desk.providers.get(desk.cursor).unwrap().models.is_empty() {
                    if desk.manage_providers { return (closed, Action::ConfigureProvider(item.id)); }
                    return (desk, Action::Handled);
                }
                return (desk { picker = Picker::Models, browsing_service = item.id, path = "", cursor = 0 }, Action::Handled);
            }
            if desk.picker == Picker::Models {
                if item.id == "" {
                    return (desk { picker = Picker::ModelName, path = trim(desk.path) }, Action::Handled);
                }
                return (closed, Action::Model(item.id));
            }
            if desk.picker == Picker::Recovery {
                return (closed, Action::Resolve(item.id));
            }
            if desk.picker == Picker::Projects {
                return (closed, Action::Open(item.id));
            }
            if desk.cursor == 0 {
                return if ready || browsing { (closed, Action::NewChat) } else { (desk, Action::Handled) };
            }
            return (closed, Action::Resume(item.id));
        }
        return (desk, Action::Handled);
    }
    if ctrl && key == KeyCode::Char('l') {
        return (desk { pane = if desk.pane == Pane::Activity { Pane::Chat } else { Pane::Activity } }, Action::Handled);
    }
    if key == KeyCode::Tab {
        return (desk { pane = if desk.pane == Pane::Graph { Pane::Chat } else { Pane::Graph } }, Action::Handled);
    }
    return (desk, Action::Pass);
}

public flow help(size: Size, palette: Palette) -> Frame {
    if size.columns < 64 || size.rows < 18 {
        return Frame::empty();
    }
    var painter = Painter {
        palette,
        prefix = "".utf8, text = TextBuilder::new(), rows = []
    };
    let width = if size.columns > 70 {
        62
    } else {
        size.columns - 4
    };
    painter = painter.fill(3, 3, width, 12, palette.selected);
    let lines = agent_help();
    for (index, line) in lines.iter().enumerate() {
        painter = painter.put(5, 4 + index, clipped(line, width - 4), palette.ink, palette.selected);
    }
    return painter.finish();
}

// Terminal column layout. Keep the measured width with the row so prompt
// padding does not need a second Unicode pass.

public flow picker_view(input: Painter, desk: Desk, x: usize, top: usize, width: usize, height: usize) -> Painter {
    if desk.picker == Picker::AgentHelp {
        var painter = input;
        for (index, line) in agent_help().iter().enumerate().take(height) {
            painter = painter.put(x, top + index, clipped(line, width), input.palette.ink);
        }
        return painter;
    }
    var painter = input;
    let colors = input.palette;
    let folder = desk.picker == Picker::Folder;
    let recovery = desk.picker == Picker::Recovery;
    let model = desk.picker == Picker::Models || desk.picker == Picker::ModelName;
    let providers = desk.picker == Picker::Providers;
    let custom = desk.picker == Picker::ModelName;
    let rename = desk.picker == Picker::Rename;
    let title = if rename { "Rename conversation" } else if desk.picker == Picker::Files { "Mention a project file" } else if providers { "Choose provider" } else if model { "Choose model" } else if recovery { "Recover previous turn" } else if folder { "Open folder" }
        else if desk.picker == Picker::Projects { "Choose project" } else { "Choose session" };
    painter = painter.put(x, top, title, colors.ink, "49", true);
    let inset: usize = if recovery || model || providers || desk.picker == Picker::Files { 6 } else { 2 };
    if providers {
        let provider = desk.providers.get(desk.cursor);
        let url = provider.map(item => item.service).unwrap_or("OpenAI-compatible provider");
        let hint = provider.map(item => if item.models.is_empty() { "Enter to add an API key and load models." }
            else { "Key  " + item.key_hint }).unwrap_or("Enter a name, base URL and key. Model IDs are optional.");
        painter = painter.put(x, top + 1, clipped(url, width), colors.secondary);
        painter = painter.put(x, top + 2, clipped(hint, width), colors.quiet);
        painter = painter.put(x, top + 3, clipped("Provider applies to this project. Press e to refresh models or edit.", width), colors.accent);
        painter = painter.put(x, top + 4, clipped("Future prompts include conversation context.", width), colors.secondary);
    }
    if model {
        let service = selected_service(desk);
        let name = desk.providers.iter().find(item => item.service == service).map(item => item.title).unwrap_or(service);
        let label = if custom || (desk.providers.is_empty() && !desk.manage_providers) { name } else { "Tab  ·  Provider   " + name + "  ›" };
        let scope = if service != desk.service || (custom && desk.bound_catalog) { "A new provider or unregistered ID reopens this project." }
            else { "Changes this conversation." };
        painter = painter.put(x, top + 1, clipped(label, width), colors.accent);
        painter = painter.put(x, top + 2, clipped("Current  " + desk.model, width), colors.jade);
        painter = painter.put(x, top + 3, clipped(scope, width), colors.secondary);
        if !custom {
            painter = folder_editor(painter, "Filter: " + desk.path, x, top + 4, width);
        }
    }
    if desk.picker == Picker::Files {
        painter = painter.put(x, top + 1, clipped(desk.directory, width), colors.secondary);
        painter = folder_editor(painter, "Filter: " + desk.path, x, top + 3, width);
        if desk.file_error != "" { painter = painter.put(x, top + 2, clipped(desk.file_error, width), colors.failed); }
        else if choices(desk).is_empty() { painter = painter.put(x, top + inset, "No matching files", colors.quiet); }
    }
    if recovery {
        painter = painter.put(x, top + 1, clipped("A previous request or command has no saved completion.", width), colors.secondary);
        painter = painter.put(x, top + 2, clipped("Inspect Activity /runs for unfinished tool work.", width), colors.secondary);
        painter = painter.put(x, top + 3, clipped("Enter closes this record. The outcome stays unknown.", width), colors.accent);
        painter = painter.put(x, top + 4, clipped("Your draft stays here. Enter again to send it later.", width), colors.secondary);
    }
    if folder || custom || rename {
        painter = painter.put(x, top + (if custom { 6 } else { 2 }), if rename { "Title" } else if custom { "Model ID" } else { "Folder path" }, colors.secondary);
        painter = folder_editor(painter, desk.path, x, top + (if custom { 7 } else { 3 }), width);
    } else {
        let items = choices(desk);
        let count = height - inset - 2;
        let first = if desk.cursor >= count { desk.cursor + 1 - count } else { 0 };
        for (index, item) in items.iter().enumerate().skip(first).take(count) {
            let selected = index == desk.cursor;
            let surface = if selected { colors.selected } else { "49" };
            let detail = if (desk.picker == Picker::Sessions || recovery) && item.id != "" {
                "  ·  " + item.id
            } else if model && item.id == desk.model && selected_service(desk) == desk.service { "  ·  current" }
            else { "" };
            let line = (if selected { "› " } else { "  " }) + item.title + detail;
            painter = painter.put(x, top + inset + index - first, fitted(line, width), colors.ink, surface, selected);
        }
    }
    painter = painter.put(x, top + height - 1, clipped(if recovery { "Enter close record   Esc cancel" }
        else if rename { "Enter save   Ctrl+U clear   Esc cancel" }
        else if custom { "Enter use ID   Esc cancel" }
        else if providers && desk.manage_providers { "↑↓ select   Enter open   e edit / refresh   Esc cancel" }
        else if providers { "↑↓ select   Enter models   Esc cancel" }
        else if model { "↑↓ select   Enter switch   Esc cancel" }
        else if folder { "Enter open   Esc cancel" } else { "↑↓ select   Enter open   Esc cancel" }, width), colors.accent);
    return painter;
}

// Static terminal cells and their selection spans share a lifetime. A change
// to the transcript or editor can reuse both without measuring the rail again.

public flow point(desk: Desk, size: Size, x: usize, y: usize, ready: bool, height: usize = 1, browsing: bool = false) -> (Desk, Action) {
    if size.columns < 64 || size.rows < 18 { return (desk, Action::Handled); }
    let rail = rail_width(size);
    let tabs = rail + 3;
    if y == 1 || y == 2 {
        if x >= tabs && x < tabs + 14 { return (desk { pane = Pane::Chat, picker = Picker::Closed }, Action::Handled); }
        if x >= tabs + 15 && x < tabs + 23 { return (desk { pane = Pane::Graph, picker = Picker::Closed }, Action::Handled); }
        if size.columns >= 86 && x >= tabs + 24 && x < tabs + 34 {
            return (desk { pane = Pane::Activity, picker = Picker::Closed }, Action::Handled);
        }
    }
    if desk.pane == Pane::Graph && desk.picker == Picker::Closed && y == size.rows && x >= tabs && x < tabs + 8 {
        return (desk { pane = Pane::Chat }, Action::Handled);
    }
    if x < rail {
        if y == 4 || y == 5 { return navigate(desk, KeyCode::Char('o'), true, ready); }
        if y == 7 { return navigate(desk, KeyCode::Char('s'), true, ready, browsing); }
        if y == 8 { return navigate(desk, KeyCode::Char('n'), true, ready, browsing); }
        if y == size.rows - 2 { return navigate(desk, KeyCode::Char('l'), true, ready); }
        let count = size.rows - 13;
        let active = desk.sessions.iter().position(item => item.id == desk.session).unwrap_or(0);
        let first = if active >= count { active + 1 - count } else { 0 };
        if (ready || browsing) && y >= 10 && y < 10 + count {
            match desk.sessions.get(first + y - 10) {
                Some(item) => {
                    if item.id == desk.session && x >= rail - 3 { return navigate(desk, KeyCode::Function(2), false, ready, browsing); }
                    return (desk { picker = Picker::Closed, pane = Pane::Chat }, Action::Resume(item.id));
                },
                None() => (),
            }
        }
    } else if x >= reading_left(size) && x < reading_left(size) + reading_width(size) && desk.picker != Picker::Closed {
        if desk.picker == Picker::Folder || desk.picker == Picker::ModelName || desk.picker == Picker::Rename {
            if y == size.rows - 2 { return navigate(desk, KeyCode::Enter, false, ready); }
            return (desk, Action::Handled);
        }
        if desk.picker == Picker::Models && y == 6 { return navigate(desk, KeyCode::Tab, false, ready); }
        let inset: usize = if desk.picker == Picker::Models || desk.picker == Picker::Providers || desk.picker == Picker::Recovery || desk.picker == Picker::Files { 6 } else { 2 };
        let count = size.rows - 6 - inset - 2;
        let first = if desk.cursor >= count { desk.cursor + 1 - count } else { 0 };
        if y >= 5 + inset && y < 5 + inset + count {
            let index = first + y - 5 - inset;
            if index < choices(desk).len() { return navigate(desk { cursor = index }, KeyCode::Enter, false, ready); }
        }
    } else if desk.pane == Pane::Chat && desk.picker == Picker::Closed && y == 3 && x >= reading_left(size) && x < reading_left(size) + reading_width(size) {
        return navigate(desk, KeyCode::Function(2), false, ready, browsing);
    } else if desk.pane == Pane::Chat && desk.picker == Picker::Closed && y == size.rows - 2 - height
        && x >= reading_left(size) + reading_width(size) - model_width(size) && x < reading_left(size) + reading_width(size) {
        return navigate(desk, KeyCode::Char('p'), true, ready, browsing);
    } else if x >= rail + 3 && y == size.rows - 2 - height && !desk.unresolved.is_empty() {
        return navigate(desk, KeyCode::Char('r'), true, ready);
    }
    return (desk, Action::Pass);
}

public flow sidebar_progress(desk: Desk, size: Size, tick: usize, palette: Palette) -> Frame {
    if size.columns < 64 || size.rows < 18 { return Frame::empty(); }
    let rail = rail_width(size);
    let count = size.rows - 13;
    let active = desk.sessions.iter().position(item => item.id == desk.session).unwrap_or(0);
    let first = if active >= count { active + 1 - count } else { 0 };
    let frames = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];
    var painter = Painter { palette, prefix = "".utf8, text = TextBuilder::new(), rows = [] };
    for (index, item) in desk.sessions.iter().enumerate().skip(first).take(count) {
        let chosen = item.id == desk.session;
        let glyph = if desk.running.iter().any(id => id == item.id) { frames.get(tick % frames.len()).unwrap() } else { " " };
        painter = painter.put(rail - 5, 10 + index - first, glyph, palette.accent, if chosen { palette.selected } else { palette.panel });
    }
    return painter.finish();
}

public flow agent_help() -> Array<string> {
    return [
        "Agent controls",
        "",
        "↑ ↓ / j k           Select an agent",
        "1–9 / home / end    Jump to an agent",
        "space              Pause / resume motion",
        "?                  Close this help",
        "q / Ctrl+Q          Exit workspace",
        "",
        "Tab                Return to conversation"
    ];
}

public flow graph_key(desk: Desk, dashboard: nomo.adapters.tui.core.ports.Dashboard, key: KeyCode) -> Option<Desk> {
    let selected = dashboard.nodes.iter().position(node => node.id == desk.graph_node).unwrap_or(0);
    let count = dashboard.nodes.len();
    let index = match key {
        KeyCode::Down => std.math.min(count - 1, selected + 1),
        KeyCode::Char('j') => std.math.min(count - 1, selected + 1),
        KeyCode::Up => if selected > 0 { selected - 1 } else { 0 },
        KeyCode::Char('k') => if selected > 0 { selected - 1 } else { 0 },
        KeyCode::PageDown => std.math.min(count - 1, selected + 5),
        KeyCode::PageUp => if selected > 5 { selected - 5 } else { 0 },
        KeyCode::Home => 0,
        KeyCode::End => count - 1,
        KeyCode::Char(value) => match std.text.parse_usize(std.text.from_char(value)) {
            Ok(number) => if number > 0 && number <= count { number - 1 } else { return None(); },
            Err(_) => { return None(); },
        },
        _ => { return None(); },
    };
    return Some(desk { graph_node = dashboard.nodes.get(index).unwrap().id });
}

public flow shell_background(state: Dashboard, size: Size, palette: Palette) -> Frame {
    if size.columns < 64 || size.rows < 18 { return Frame::empty(); }
    var painter = Painter { palette, prefix = "".utf8, text = TextBuilder::new(), rows = [] };
    painter.append(escape() + "0;49m" + escape() + "2J");
    let rail = rail_width(size);
    if palette.panel == "49" { painter = painter.vertical(rail, 3, size.rows - 3, palette.rule); }
    else { painter = painter.fill(1, 1, rail - 1, size.rows, palette.panel); }
    painter = logo(painter, 2, 1, palette.panel);
    painter = painter.put(7, 1, "n o m o", palette.ink, palette.panel, true);
    painter = painter.horizontal(rail, 2, size.columns - rail + 1, palette.rule);
    let mode = if state.demo { "Demo" } else { "Live" };
    painter = painter.put(size.columns - 6, 1, mode, palette.quiet);
    painter = rail_label(painter, rail, 4, "Project", "Ctrl+O");
    let parts = std.text.split(state.project, "/");
    let folder = parts.iter().last().unwrap_or(state.project);
    painter = painter.put(3, 5, clipped(if folder == "" { state.project } else { folder }, rail - 5), palette.ink, palette.panel, true);
    painter = rail_label(painter, rail, 7, "Sessions", "Ctrl+S");
    painter = painter.put(3, 8, "+ New", palette.accent, palette.panel);
    painter = painter.put(rail - 7, 8, "Ctrl+N", palette.quiet, palette.panel);
    painter = rail_label(painter, rail, size.rows - 2, "Activity", "Ctrl+L");
    return painter.finish();
}

public flow shell(state: Dashboard, desk: Desk, size: Size, palette: Palette, background: Option<Frame>) -> Painter {
    let base = match background { Some(value) => value, None() => shell_background(state, size, palette) };
    var painter = Painter { palette, prefix = base.ansi, text = TextBuilder::new(), rows = base.layers[0]?.unwrap() };
    let rail = rail_width(size);
    let x = rail + 3;
    painter = tab(painter, x, " Conversation ", desk.pane == Pane::Chat);
    painter = tab(painter, x + 15, " Agents ", desk.pane == Pane::Graph);
    if size.columns >= 86 {
        painter = tab(painter, x + 24, " Activity ", desk.pane == Pane::Activity);
    }
    let count = size.rows - 13;
    let active = desk.sessions.iter().position(item => item.id == desk.session).unwrap_or(0);
    let first = if active >= count { active + 1 - count } else { 0 };
    for (index, item) in desk.sessions.iter().enumerate().skip(first).take(count) {
        let chosen = item.id == desk.session;
        let surface = if chosen { palette.selected } else { palette.panel };
        let line = (if chosen { "▎ " } else { "  " }) + fitted(item.title, rail - 8);
        painter = painter.put(2, 10 + index - first, line,
            if chosen { palette.accent } else { palette.secondary }, surface, chosen);
        if chosen { painter = painter.put(rail - 3, 10 + index - first, "✎", palette.quiet, surface); }
    }
    return painter;
}

public flow graph_shell(state: nomo.adapters.tui.core.ports.Dashboard, desk: Desk, size: Size, palette: Palette, background: Option<Frame> = None()) -> Frame {
    if size.columns < 64 || size.rows < 18 { return Frame::empty(); }
    return shell(state, desk { pane = nomo.adapters.tui.core.ports.Pane::Graph }, size, palette, background).finish();
}
