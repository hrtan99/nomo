module nomo.adapters.tui.core.workbench;

import std.memory.{MemoryConflict, StorageError};
import nomo.adapters.tui.core.ports.Action;
import nomo.adapters.tui.core.ports.CommandParsing;
import nomo.application.conversation.ports.ConversationCatalog;
import nomo.adapters.tui.core.ports.Desk;
import nomo.adapters.tui.core.ports.Draft;
import nomo.adapters.tui.core.ports.DraftRepository;
import nomo.adapters.tui.core.ports.InputMode;
import nomo.adapters.tui.core.ports.MessageOutbox;
import nomo.adapters.tui.core.ports.ModelPreferences;
import nomo.adapters.tui.core.ports.Pane;
import nomo.adapters.tui.core.ports.Picker;
import nomo.adapters.tui.core.ports.Progress;
import nomo.application.workspace.ports.ProjectFileSource;
import nomo.adapters.tui.core.ports.Recall;
import nomo.domain.commands.Command as Request;
import nomo.adapters.tui.core.ports.Session;
import nomo.adapters.tui.core.ports.SessionStart;
import nomo.application.conversation.ports.ToolProgress;
import nomo.application.conversation.ports.TranscriptPageSize;
import nomo.application.conversation.ports.TranscriptReader;
import nomo.adapters.tui.core.ports.WorkbenchActions;
import nomo.adapters.tui.core.ports.WorkbenchOperations;
import nomo.adapters.tui.core.session.browsing_allowed;
import std.text.contains;
import nomo.adapters.tui.core.session.enqueue;
import nomo.adapters.tui.core.session.mention_fragment;
import std.runtime.time.monotonic;
import nomo.adapters.tui.core.session.notice;
import nomo.adapters.tui.core.session.observed;
import nomo.adapters.tui.core.session.single_line;
import std.text.starts_with;

public flow completions(left: string, right: string) -> Array<string> {
    if right != "" || !std.text.starts_with(left, "/") || contains(left, " ") || !single_line(left) { return []; }
    let commands = ["/model", "/provider", "/copy", "/context", "/help", "/resume", "/new", "/open", "/diff", "/history", "/fork", "/compact",
        "/status", "/sessions", "/rename", "/projects", "/git", "/read", "/tree", "/glob", "/search", "/edits",
        "/undo", "/rollback", "/recover", "/check", "/config", "/permissions", "/exec", "/spawn", "/jobs", "/poll", "/send",
        "/close-input", "/stop", "/job-output", "/archived-output", "/terminal", "/runs", "/resolve-run",
        "/export", "/import", "/copies", "/resume-copy", "/discard-copy", "/page", "/events", "/prompt", "/quit", "/exit"];
    return commands.retain(name => std.text.starts_with(name, left));
}

public flow recall<R ~ TranscriptReader>(state: Session, history: R, older: bool) -> Session {
    if !older && state.recall == None() { return state; }
    var cursor = match state.recall {
        Some(current) => current,
        None() => Recall { original = state.draft, earlier = state.desk.earlier, position = 0,
            prompts = state.desk.turns.iter().filter(turn => turn.role == "user").map(turn => turn.text).collect().reverse() },
    };
    if older {
        while cursor.position == cursor.prompts.len() && cursor.earlier > 0 {
            let page = history.transcript(state.desk.session, 0, cursor.earlier, Some(TranscriptPageSize));
            let prompts = page.messages.iter().filter(item => item.message.role == "user").map(item => item.message.text).collect();
            cursor = cursor { earlier = page.earlier, prompts = cursor.prompts.extend(prompts.reverse()) };
        }
        if cursor.position == cursor.prompts.len() { return state { recall = Some(cursor) }; }
        cursor = cursor { position = cursor.position + 1 };
    } else {
        if cursor.position <= 1 { return state { recall = None(), draft = cursor.original }; }
        cursor = cursor { position = cursor.position - 1 };
    }
    return state { recall = Some(cursor), draft = Draft { left = cursor.prompts.get(cursor.position - 1).unwrap(), right = "" } };
}

public flow send(state: Session, dequeuing: bool = false) -> (Session, Option<Request>) {
    let text = state.draft.left + state.draft.right;
    if (state.input == InputMode::Prompt || browsing_allowed(state)) && std.text.trim(text) == "/rename" {
        return (state { desk = state.desk { picker = Picker::Rename, path = state.desk.title }, draft = Draft { left = "", right = "" } }, None());
    }
    if text == "" && state.input == InputMode::Prompt {
        return (state, None());
    }
    if (state.input == InputMode::Prompt || browsing_allowed(state)) && starts_with(text, "/") && single_line(text) {
        let command = perform CommandParsing::parse(std.text.trim(text));
        let cleared = state { draft = Draft { left = "", right = "" } };
        match command {
            Request::New(title) => { return (cleared { visit = Some(SessionStart::New(title)) }, None()); },
            Request::Resume(Some(id)) => {
                if state.desk.sessions.iter().any(item => item.id == id) {
                    return (cleared { visit = if id == state.desk.session { None() } else { Some(SessionStart::Existing(id)) } }, None());
                }
                if state.other_busy || browsing_allowed(state) { return (notice(state, "Choose a conversation in this project while a turn is running."), None()); }
            },
            Request::Resume(None()) => { return (cleared { desk = state.desk { picker = Picker::Sessions, cursor = 0 } }, None()); },
            Request::Open(_) => { if state.other_busy { return (notice(state, "Open a different project after the other turn finishes."), None()); } },
            _ => (),
        }
    }
    let command = std.text.trim(text);
    if (state.input == InputMode::Prompt || browsing_allowed(state)) && (command == "/model" || command == "/provider") {
        let picker = if command == "/provider" && (state.desk.manage_providers || !state.desk.providers.is_empty()) { Picker::Providers } else { Picker::Models };
        return (state { desk = state.desk { picker, browsing_service = "", path = "", cursor = 0 }, draft = Draft { left = "", right = "" } }, None());
    }
    let parallel = browsing_allowed(state) && std.text.trim(text) != "" && !starts_with(text, "/");
    if state.input == InputMode::Starting || (state.input == InputMode::Running && !parallel) {
        return (state, None());
    }
    if state.input == InputMode::Reply && contains(text, "\n") {
        return (state {
            lines = state.lines.push("This prompt expects one line. Edit the draft, then press Enter.")
        }, None());
    }
    let prompt = parallel || state.input == InputMode::Prompt && (!starts_with(text, "/") || contains(text, "\n"));
    if prompt && !state.desk.unresolved.is_empty() {
        return (state { desk = state.desk { picker = Picker::Recovery, cursor = 0 } }, None());
    }
    let request = if state.input == InputMode::Reply {
        perform WorkbenchOperations::answer(state.endpoint, text);
        None()
    } else { Some(if prompt { Request::Ask(text) } else { perform CommandParsing::parse(std.text.trim(text)) }) };
    let uses_model = match request { Some(Request::Ask(_)) => true, Some(Request::Compact) => true, _ => false };
    if uses_model && !dequeuing && (!state.desk.models.iter().any(model => model == state.desk.model) || state.sendable > 0) {
        return (enqueue(state, text), None());
    }
    let agent = state.dashboard.nodes.get(0).unwrap();
    return (observed(
        state {
            draft = state.message_draft.unwrap_or(Draft { left = "", right = "" }),
            message_draft = None(), recall = None(), completion = 0,
            desk = if prompt { state.desk { pending = text, pending_at = Some(std.runtime.time.now().unix_millis),
                graph_node = state.dashboard.nodes.get(0).unwrap().id, pane = Pane::Chat } }
                else if state.input == InputMode::Prompt { state.desk { pane = Pane::Activity } }
                else { state.desk },
            scroll = 0,
            tool_progress = ToolProgress::Preparing, progress = if prompt { Progress::Thinking(monotonic()) } else { Progress::Working(monotonic()) },
            lines = state.lines.push(
                "› "
                    + text
            ),
            dashboard = nomo.adapters.tui.core.session.update(state.dashboard, nomo.adapters.tui.core.ports.DashboardEvent::NodeChanged(agent {
                task = text
            })),
        },
        InputMode::Running
    ), request);
}

public flow submit(state: Session, request: Request) -> unit {
    let title = state.desk.earlier == 0 && state.desk.turns.iter().all(item => item.role != "user")
        && (state.desk.title == "New conversation" || state.desk.title == "");
    perform WorkbenchOperations::submit(state.endpoint, state.desk.session, state.desk.model, title, request);
}

public flow browse_files<F ~ ProjectFileSource>(desk: Desk, source: F, directory: string, query: string) -> Desk {
    let folders = if directory == "." { [] } else {
        [nomo.adapters.tui.core.ports.Choice { id = nomo.domain.changes.parent(directory) + "/", title = "../" }]
    };
    let next = desk { picker = Picker::Files, directory, path = query, cursor = 0, file_error = "" };
    let listing: Option<Array<nomo.domain.workspace.PathInfo>> = handle Some(source.entries(directory)) with {
        Error<std.fs.IOError>::raise(_) => finish None();
    };
    return match listing {
        Some(entries) => next { files = folders.extend(entries.iter().filter(item => item.is_file || item.is_dir).map(item => {
            let suffix = if item.is_dir { "/" } else { "" };
            let name = std.text.rsplit_once(item.path, "/").map(pair => { let (_, last) = pair; return last; }).unwrap_or(item.path);
            return nomo.adapters.tui.core.ports.Choice { id = item.path + suffix, title = name + suffix };
        }).collect()) },
        None() => next { files = folders, file_error = "Could not list this directory." },
    };
}

public flow dispatch<S ~ DraftRepository + MessageOutbox + ModelPreferences, F ~ ProjectFileSource, R ~ ConversationCatalog>(state: Session, desk: Desk, action: Action, store: S, files: F, history: R) -> Session {
    match action {
        Action::Rename(title) => {
            let saved = handle {
                history.rename(desk.session, title);
                true
            } with {
                Error<StorageError>::raise(_) => finish false;
                Error<MemoryConflict>::raise(_) => finish false;
            };
            if !saved { return notice(state, "Could not save the conversation title. Please try again."); }
            perform WorkbenchOperations::renamed(state.endpoint, desk.session, title);
            return state { desk = nomo.adapters.tui.core.session.renamed(desk, desk.session, title) };
        },
        Action::ConfigureProvider(endpoint) => {
            if state.input != InputMode::Prompt || state.other_busy || !desk.queued.is_empty() {
                return notice(state { desk }, "Finish running turns and recall queued messages before configuring a provider.");
            }
            let setup = nomo.adapters.tui.core.ports.Outcome::Configure(desk.session, endpoint);
            perform WorkbenchOperations::submit(state.endpoint, desk.session, desk.model, false, Request::Quit);
            return observed(state { desk, restart = Some(setup) }, InputMode::Running);
        },
        Action::Model(name) => {
            let service = if desk.browsing_service == "" { desk.service } else { desk.browsing_service };
            let closed = desk { picker = Picker::Closed, browsing_service = "", path = "" };
            let rebind = service != desk.service || (desk.bound_catalog && !desk.models.iter().any(id => id == name));
            if rebind && (state.input != InputMode::Prompt || state.other_busy || !desk.queued.is_empty()) {
                return notice(state { desk = closed }, "Finish running turns and recall queued messages before switching providers or models.");
            }
            if state.sendable > 0 && name != desk.model {
                return notice(state { desk = closed }, "Queued messages use " + desk.model + ". Recall them with ↑ before changing model.");
            }
            if rebind {
                store.set_model(desk.session, service, name);
                let route = nomo.adapters.tui.core.ports.ModelTransfer { session = desk.session, service, model = name,
                    pane = desk.pane, scroll = state.scroll, queues = [] };
                perform WorkbenchOperations::submit(state.endpoint, desk.session, desk.model, false, Request::Quit);
                return observed(state { desk = closed, restart = Some(nomo.adapters.tui.core.ports.Outcome::Restart(route)) }, InputMode::Running);
            }
            store.set_model(desk.session, desk.service, name);
            return state { desk = closed { model = name } };
        },
        Action::Open(_) => {
            if state.other_busy { return notice(state, "Another conversation is running. Open a different project after it finishes."); }
        },
        Action::BrowseFiles(directory) => { return state { desk = browse_files(desk, files, directory, "") }; },
        Action::InsertFile(path) => {
            let left = state.draft.left;
            let prefix = match mention_fragment(left) {
                Some(fragment) => std.text.strip_suffix(left, "@" + fragment).unwrap_or(left),
                None() => if left == "" || std.text.ends_with(left, " ") || std.text.ends_with(left, "\n") { left } else { left + " " },
            };
            let name = if std.text.contains(path, " ") || std.text.contains(path, "\"") || !single_line(path) {
                nomo.domain.wire.encode(path, "invalid file reference", "invalid file reference").unwrap()
            } else { path };
            return state { desk, draft = state.draft { left = prefix + "@" + name + " " }, recall = None() };
        },
        _ => (),
    }
    match action {
        Action::Resume(id) => { return state { desk, visit = if id == desk.session { None() } else { Some(SessionStart::Existing(id)) } }; },
        Action::NewChat => { return state { desk, visit = Some(SessionStart::New("")) }; },
        _ => (),
    }
    let request = match action {
        Action::Open(path) => Some(Request::Open(path)),
        Action::Resolve(id) => Some(Request::ResolveRun(id, "Closed the unfinished request from the recovery panel; retain its history and do not replay it.")),
        _ => None(),
    };
    let next = state { desk, scroll = if desk.pane != state.desk.pane { 0 } else { state.scroll } };
    return match request {
        Some(value) => {
            std.io.eprintln("NOMO_TUI_REQUEST");
            perform WorkbenchOperations::submit(state.endpoint, desk.session, desk.model, false, value);
            observed(next {
                desk = desk { pane = Pane::Chat },
                scroll = 0,
                progress = match action {
                    Action::Resume(id) => Progress::Opening(id, monotonic()),
                    _ => Progress::Working(monotonic()),
                },
            }, InputMode::Running)
        },
        None() => next,
    };
}

public flow save_draft<S ~ DraftRepository + MessageOutbox + ModelPreferences>(state: Session, store: S, session: string) -> Session {
    let draft = state.message_draft.unwrap_or(state.draft);
    if draft == state.saved_draft { return state; }
    store.save(session, draft);
    return state { saved_draft = draft };
}

public flow dequeue(state: Session) -> (Session, Option<Request>) {
    let queued = state.desk.queued;
    let (sent, request) = send(state { sendable = state.sendable - 1,
        desk = state.desk { queued = queued.iter().skip(1).collect(), queue_paused = state.sendable == 1 && queued.len() > 1 },
        draft = Draft { left = queued.get(0).unwrap(), right = "" } }, true);
    return (sent { draft = state.draft, preview_start = state.lines.len() }, request);
}

public type WorkbenchService<S ~ DraftRepository + MessageOutbox + ModelPreferences, R ~ ConversationCatalog, F ~ ProjectFileSource> = { store: S, history: R, files: F };
impl WorkbenchService<S ~ DraftRepository + MessageOutbox + ModelPreferences, R ~ ConversationCatalog, F ~ ProjectFileSource> ~ WorkbenchActions {
    public flow enter(self, state: Session) -> nomo.adapters.tui.core.ports.DraftResult
        ![WorkbenchOperations, CommandParsing, std.effects.Clock, Error<std.runtime.time.TimeError>] {
        let result = nomo.adapters.tui.core.ports.DraftResult { state, intent = nomo.adapters.tui.core.ports.DraftIntent::Handled, redraw = false };
        let interactive = state.input == InputMode::Prompt || browsing_allowed(state);
        let cleared = state { draft = Draft { left = "", right = "" }, recall = None(), completion = 0 };
        if interactive && std.text.trim(state.draft.left + state.draft.right) == "/context" {
            return result { state = notice(cleared, nomo.adapters.tui.core.session.context_summary(state, true)), redraw = true };
        }
        if interactive && nomo.adapters.tui.core.session.copy_command(state.draft) {
            let desk = state.desk { turns = state.presented.unwrap_or(state.desk.turns) };
            return match nomo.adapters.tui.core.session.latest_reply(desk) {
                Some(text) => result { state = cleared { lines = cleared.lines.push("Copied the last reply as Markdown.") },
                    intent = nomo.adapters.tui.core.ports.DraftIntent::Copy(text) },
                None() => result { state = notice(cleared, "There is no assistant reply to copy."), redraw = true },
            };
        }
        let (sent, request) = send(state);
        return result { state = sent { preview_start = if request != None() || state.input == InputMode::Reply { state.lines.len() } else { state.preview_start } },
            intent = match request {
                Some(command) => nomo.adapters.tui.core.ports.DraftIntent::Send(command),
                None() => nomo.adapters.tui.core.ports.DraftIntent::Handled,
            } };
    }

    public flow mention(self, state: Session) -> Session
        ![std.effects.Fs::list<nomo.application.resources.ProjectRoot>, std.effects.Fs::stat<nomo.application.resources.ProjectRoot>, Error<BudgetExceeded>] {
        let query = mention_fragment(state.draft.left).unwrap_or("");
        let (directory, name) = std.text.rsplit_once(query, "/").unwrap_or((".", query));
        return match std.fs.path<nomo.application.resources.ProjectRoot>(directory) {
            Ok(_) => state { desk = browse_files(state.desk, self.files, directory, name) },
            Err(_) => state,
        };
    }

    public flow restore(self, state: Session, first: bool, defaults: nomo.adapters.tui.core.ports.WorkbenchDefaults) -> Session
        ![std.task.Async, Memory, Error<StorageError>, Error<std.task.TaskError>, Error<BudgetExceeded>] {
        let store = self.store;
        let id = state.desk.session;
        let service = state.desk.service;
        let (saved, model, queued) = std.task.join((
            () => store.load(id),
            () => {
                if first && defaults.override_model { return defaults.initial_model; }
                let selected = store.model(id, service).unwrap_or(defaults.default_model);
                if state.desk.bound_catalog && !state.desk.models.iter().any(name => name == selected) {
                    return defaults.default_model;
                }
                return selected;
            },
            () => store.queued(id)
        ));
        let empty = Draft { left = "", right = "" };
        let draft = saved.unwrap_or(if first { defaults.initial_draft } else { empty });
        let route = if first { defaults.transfer } else { None() };
        let queues = route.map(value => value.queues).unwrap_or([]);
        let count = if first { nomo.adapters.tui.core.session.restore_queue(queued, id, model, queues) } else { 0 };
        return state { draft, saved_draft = saved.unwrap_or(empty), sendable = count,
            scroll = route.map(value => value.scroll).unwrap_or(state.scroll),
            message_draft = None(), recall = None(), completion = 0,
            desk = state.desk { model, pane = route.map(value => value.pane).unwrap_or(state.desk.pane),
                queued, queue_paused = count == 0 && !queued.is_empty() } };
    }
    public flow dispatch(self, state: Session, desk: Desk, action: Action) -> Session {
        return dispatch(state, desk, action, self.store, self.files, self.history);
    }
    public flow save(self, state: Session) -> Session = save_draft(state, self.store, state.desk.session);
}
