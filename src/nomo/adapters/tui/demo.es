module nomo.adapters.tui.demo;

import nomo.adapters.tui.core.ports.Activity;
import nomo.adapters.tui.render.theme.Appearance;
import nomo.adapters.tui.core.ports.Choice;
import nomo.application.conversation.ports.ConversationCatalog;
import nomo.application.conversation.ports.ConversationReader;
import nomo.adapters.tui.core.ports.Dashboard;
import nomo.adapters.tui.core.ports.Desk;
import nomo.adapters.tui.core.ports.Draft;
import nomo.adapters.tui.core.ports.DraftRepository;
import nomo.adapters.tui.core.ports.Event;
import std.io.IOError;
import nomo.adapters.tui.core.ports.Link;
import nomo.adapters.tui.core.ports.MessageOutbox;
import nomo.adapters.tui.core.ports.ModelPreferences;
import nomo.adapters.tui.core.ports.Node;
import nomo.adapters.tui.core.ports.NodeKind;
import nomo.adapters.tui.core.ports.Pane;
import nomo.domain.commands.Command as Request;
import nomo.adapters.tui.core.ports.SessionStart;
import nomo.adapters.tui.render.canvas.Size;
import nomo.adapters.tui.core.ports.Status;
import nomo.application.conversation.ports.TranscriptReader;
import nomo.adapters.tui.core.ports.Turn;
import nomo.adapters.tui.render.graph.animate;
import nomo.adapters.tui.render.graph.compose;
import nomo.adapters.tui.core.session.empty;
import nomo.adapters.tui.runtime.mailbox.next_request;
import nomo.adapters.tui.render.theme.palette;
import std.text.parse_usize;
import std.io.print;
import std.io.println;
import nomo.adapters.tui.runtime.mailbox.publish;

public flow example() -> Dashboard {
    return Dashboard {
        project = "reading-room / build",
        title = "A quieter place to read.",
        demo = true,
        nodes = [
            Node {
                kind = NodeKind.Agent, id = "architect",
                label = "architect",
                model = "local / demo",
                status = Status.Complete,
                task = "Shape the reading experience",
                branch = "feat/reading-room",
                context_percent = None(),
                output = ["Plan accepted", "Assigned engine and storage"],
            },
            Node {
                kind = NodeKind.Agent, id = "storage",
                label = "storage",
                model = "sample model",
                status = Status.Complete,
                task = "Keep bookmarks and reading position",
                branch = "feat/reading-memory",
                context_percent = Some(23),
                output = ["Saved bookmark state", "Persistence checks passed"],
            },
            Node {
                kind = NodeKind.Agent, id = "engine",
                label = "engine",
                model = "sample model",
                status = Status.UsingTool("read_file · reader.es"),
                task = "Keep reading state uninterrupted",
                branch = "feat/reading-engine",
                context_percent = Some(25),
                output = [
                    "Read document state and navigation",
                    "Resolve the focus boundary",
                    "Prepare the state transition"
                ],
            },
            Node {
                kind = NodeKind.Agent, id = "review",
                label = "review",
                model = "sample model",
                status = Status.Working,
                task = "Review persistence and recovery",
                branch = "review/reading-memory",
                context_percent = Some(7),
                output = [
                    "Read the persistence changes",
                    "Inspect recovery behavior",
                    "Check bookmark restoration"
                ],
            },
            Node {
                kind = NodeKind.Agent, id = "interface",
                label = "interface",
                model = "sample model",
                status = Status.Waiting,
                task = "Compose a focused reading surface",
                branch = "feat/reading-surface",
                context_percent = None(),
                output = ["Waiting for engine", "No work has started"],
            },
            Node {
                kind = NodeKind.Tool(1), id = "read-reader", label = "read_file", model = "Tool call",
                status = Status.Working, task = "reader.es", branch = "", context_percent = None(), output = [],
            },
        ],
        links = [
            Link { source = "engine", target = "read-reader" },
            Link {
                source = "architect",
                target = "storage"
            },
            Link {
                source = "architect",
                target = "engine"
            },
            Link {
                source = "storage",
                target = "review"
            },
            Link {
                source = "engine",
                target = "interface"
            },
        ],
        activity = [
            Activity {
                time = "12:07",
                text = "plan accepted"
            },
            Activity {
                time = "12:10",
                text = "engine started"
            },
            Activity {
                time = "12:19",
                text = "storage complete"
            },
            Activity {
                time = "12:20",
                text = "review started"
            },
        ],
    };
}

public type Options = {
    size: Size,
    frames: usize,
    bounded: bool,
    selected: string,
    demo: bool,
    export_frames: bool,
    help: bool,
};

public flow options(args: Array<string>) -> Result<Options, string> {
    var config = Options {
        size = Size {
            columns = 132,
            rows = 48
        },
        frames = 120,
        bounded = false,
        selected = "engine",
        demo = false,
        export_frames = false,
        help = false,
    };
    var index: usize = 0;
    while index < args.len() {
        let argument = args.get(index).unwrap();
        if argument == "--demo" {
            config = config {
                demo = true
            };
        }
        else if argument == "--export-frames" {
            config = config {
                export_frames = true
            };
        }
        else if argument == "--help" {
            config = config {
                help = true
            };
        }
        else if argument == "--agent" || argument == "--columns" || argument == "--rows"
            || argument == "--frames" {
            index = index + 1;
            let value = match args.get(index) {
                Some(value) => value,
                None() => {
                    return Err("Missing value after " + argument);
                },
            };
            if argument == "--agent" {
                config = config {
                    selected = value
                };
            }
            else {
                let number = match parse_usize(value) {
                    Ok(value) => value,
                    Err(_) => {
                        return Err("Expected a positive integer after " + argument);
                    },
                };
                if argument == "--columns" {
                    config = config {
                        size = config.size {
                            columns = number
                        }
                    };
                }
                else if argument == "--rows" {
                    config = config {
                        size = config.size {
                            rows = number
                        }
                    };
                }
                else {
                    config = config {
                        frames = number,
                        bounded = true
                    };
                }
            }
        } else {
            return Err("Unknown option: " + argument);
        }
        index = index + 1;
    }
    if config.size.columns == 0 || config.size.rows == 0 {
        return Err("Preview dimensions must be positive.");
    }
    if !example().nodes.iter().any(item => item.id == config.selected) {
        return Err("Unknown demo agent; use architect, engine, storage, interface or review.");
    }
    return Ok(config);
}

public flow usage() -> unit {
    println("Usage: nomo-gui --demo [--agent ID] [--frames N]");
    println("Ctrl+O projects, Ctrl+S sessions, Tab topology, arrows select agents, q exits.");
    println("--export-frames --frames N writes N ANSI frames, separated by form feed, without a timer.");
    println("--snapshot exports one frame. --columns / --rows set export dimensions. Demo data is synthetic.");
}

public flow main(args: Array<string>) -> i32 ![Console, Error<IOError>, Error<IndexError>] {
    let config = match options(args) {
        Ok(value) => value,
        Err(error) => {
            println(error);
            return 2;
        },
    };
    if config.help || !config.demo {
        usage();
        return 0;
    }
    let colors = palette(Appearance.Terminal);
    if !config.export_frames && !args.iter().any(item => item == "--agent") {
        let desk = nomo.adapters.tui.demo.workspace("reading-room");
        let dashboard = example();
        print(std.codec.text.utf8_decode(nomo.adapters.tui.demo.render(desk, dashboard { project = "reading-room" }, config.size, colors).ansi, std.codec.text.Strict).unwrap() + "\u{1b}[0m\n");
        return 0;
    }
    let sample = example();
    let scene = compose(sample { project = "reading-room" }, nomo.adapters.tui.demo.workspace("reading-room"), config.size, config.selected, colors, nomo.adapters.tui.components.workspace.graph_shell(sample { project = "reading-room" }, nomo.adapters.tui.demo.workspace("reading-room"), config.size, colors));
    let count = if config.export_frames {
        config.frames
    } else {
        1
    };
    var tick: usize = 0;
    while tick < count {
        if tick > 0 {
            print("\u{c}");
        }
        print(std.codec.text.utf8_decode(scene.background.ansi + animate(scene, tick).ansi, std.codec.text.Strict).unwrap());
        tick = tick + 1;
    }
    print("\u{1b}[0m\u{1b}[" + std.text.from_usize(config.size.rows) + ";1H\n");
    return 0;
}

public let ActivityLines = ["Offline demo. Open a real project with ./gui/run PATH."];

public flow conversation(desk: Desk, item: Choice) -> Desk {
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

public flow render(desk: Desk, dashboard: Dashboard, size: nomo.adapters.tui.render.canvas.Size, colors: nomo.adapters.tui.render.theme.Palette, scroll: usize = 0,
    cache: Option<nomo.adapters.tui.render.transcript.TranscriptCache> = None()) -> nomo.adapters.tui.render.canvas.Frame {
    return nomo.adapters.tui.runtime.presenter.conversation(dashboard, desk, size,
        ActivityLines, "",
        "", "", "Demo conversation", scroll, colors, cache);
}

public agent DemoWorkbench = { drafts: Map<string, Draft>, queues: Map<string, Array<string>>, models: Map<string, string>, desks: Map<string, Desk>, chosen: Map<string, string>, workspaces: Map<string, string>, opened: string };
impl DemoWorkbench {
    public flow new() -> DemoWorkbench {
        let books = workspace("reading-room");
        let notes = workspace("field-notes");
        let desks = books.sessions.extend(notes.sessions).iter().fold(Map.new(), (saved: Map<string, Desk>, item: Choice) => saved.insert(item.id,
            conversation(if item.id == "notes-1" { notes } else { books }, item)));
        let workspaces = desks.keys().iter().fold(Map.new(), (saved: Map<string, string>, id: string) => saved.insert(id, if id == "notes-1" { "field-notes" } else { "reading-room" }));
        return DemoWorkbench { drafts = Map.new(), queues = Map.new(), models = Map.new(), desks, chosen = Map.new(), workspaces, opened = "reading-room" };
    }
    public flow saved(self, id: string) -> nomo.domain.conversation.SavedSession {
        let desk = self.desks.get(id).unwrap();
        return nomo.domain.conversation.SavedSession { id, workspace = self.workspaces.get(id).unwrap(), title = desk.title,
            next_event = i64 { bits = desk.turns.len().bits }, first_user = 0, summary_event = -1, summary_through = -1, pending = "",
            ledger = nomo.domain.conversation.ConversationLedger { turns = 0, compactions = 0, tools = 0, generation_allowance = 0, context_bytes = 0 } };
    }
    public flow transcript_message(self, value: Turn) -> nomo.application.conversation.ports.TranscriptMessage {
        return nomo.application.conversation.ports.TranscriptMessage { reply_to = value.reply_to, sent_at = value.sent_at, elapsed = value.elapsed,
            message = nomo.domain.conversation.ChatMessage { id = std.text.from_usize(value.id), role = value.role, name = "", text = value.text } };
    }
    public flow frame(self, id: string) -> nomo.application.conversation.ports.WorkspaceSnapshot {
        let desk = self.desks.get(id).unwrap();
        return nomo.application.conversation.ports.WorkspaceSnapshot { context_bytes = 0, session = id, title = desk.title,
            projects = ["reading-room", "field-notes"], sessions = self.saved_sessions(self.workspaces.get(id).unwrap()).iter().map(item => nomo.application.conversation.ports.SessionChoice { id = item.id, title = item.title }).collect(),
            unresolved = [], reset = true, earlier = 0, messages = desk.turns.iter().map(item => self.transcript_message(item)).collect() };
    }
    public flow reply(var self, id: string, text: string) -> unit {
        let desk = self.desks.get(id).unwrap();
        let user = Turn { id = desk.turns.len(), reply_to = None(), role = "user", text, sent_at = None(), elapsed = None() };
        let answer = user { id = user.id + 1, role = "assistant", text = "This is the offline demo. Open a project to work with a model." };
        self.desks = self.desks.insert(id, desk { turns = desk.turns.push(user).push(answer) });
    }
}
impl DemoWorkbench ~ DraftRepository {
    flow load(self, key: string) -> Option<Draft> { return self.drafts.get(key); }
    flow save(self, key: string, draft: Draft) -> unit { self.write_draft(key, draft); }
}
impl DemoWorkbench ~ MessageOutbox {
    flow queued(self, session: string) -> Array<string> { return self.queues.get(session).unwrap_or([]); }
    flow save_queue(self, session: string, messages: Array<string>) -> unit { self.write_queue(session, messages); }
}
impl DemoWorkbench ~ ModelPreferences {
    flow model(self, session: string, service: string) -> Option<string> { return self.models.get(session); }
    flow set_model(self, session: string, service: string, model: string) -> unit { self.write_model(session, service, model); }
}
impl DemoWorkbench ~ ConversationReader {
    flow load(self, id: string) -> nomo.domain.conversation.SavedSession { return self.saved(id); }
    flow message(self, id: string, index: i64) -> nomo.domain.conversation.ChatMessage { return self.transcript_message(self.desks.get(id).unwrap().turns.get(usize { bits = index.bits }).unwrap()).message; }
    flow messages(self, id: string, after: i64, end: Option<i64>) -> Array<nomo.domain.conversation.ChatMessage> {
        return self.desks.get(id).unwrap().turns.iter().map(item => self.transcript_message(item).message).collect();
    }
}
impl DemoWorkbench ~ TranscriptReader {
    flow tool_history(self, id: string, end: i64) -> nomo.application.conversation.ports.TranscriptPage { return nomo.application.conversation.ports.TranscriptPage { earlier = 0, messages = [] }; }
    flow transcript(self, id: string, first: i64, end: i64, count: Option<usize>) -> nomo.application.conversation.ports.TranscriptPage {
        return nomo.application.conversation.ports.TranscriptPage { earlier = 0, messages = self.desks.get(id).unwrap().turns.iter().map(item => self.transcript_message(item)).collect() };
    }
}
impl DemoWorkbench ~ ConversationCatalog {
    flow rename(self, id: string, title: string) -> unit { self.rename_session(id, title); }
    flow create(self, workspace: string, title: string) -> nomo.domain.conversation.SavedSession { return self.create_session(workspace, title); }
    flow selected(self, workspace: string) -> Option<string> { return self.chosen.get(workspace); }
    flow select(self, workspace: string, id: string) -> nomo.domain.conversation.SavedSession { return self.select_session(workspace, id); }
    flow sessions(self, workspace: string) -> Array<nomo.domain.conversation.SavedSession> {
        return self.saved_sessions(workspace);
    }
    flow all_sessions(self) -> Array<nomo.domain.conversation.SavedSession> { return self.desks.keys().iter().map(id => self.saved(id)).collect(); }
}
impl DemoWorkbench ~ nomo.application.workspace.ports.ProjectFileSource {
    flow text(self, path: string) -> string { return "Offline demo"; }
    flow entries(self, path: string) -> Array<nomo.domain.workspace.PathInfo> { return []; }
    flow metadata(self, path: string) -> nomo.domain.workspace.PathInfo { return nomo.domain.workspace.PathInfo { path, is_file = true, is_dir = false, bytes = 12 }; }
}

impl DemoWorkbench {
    public flow write_draft(var self, key: string, draft: Draft) -> unit { self.drafts = self.drafts.insert(key, draft); }
    public flow write_queue(var self, session: string, messages: Array<string>) -> unit { self.queues = self.queues.insert(session, messages); }
    public flow write_model(var self, session: string, service: string, model: string) -> unit { self.models = self.models.insert(session, model); }
    public flow rename_session(var self, id: string, title: string) -> unit {
        self.desks = self.desks.iter().fold(Map.new(), (saved: Map<string, Desk>, pair: (string, Desk)) => { let (key, desk) = pair; return saved.insert(key, nomo.adapters.tui.core.session.renamed(desk, id, title)); });
    }
    public flow create_session(var self, workspace: string, title: string) -> nomo.domain.conversation.SavedSession {
        let id = "sample-" + std.text.from_usize(self.desks.len());
        let base = nomo.adapters.tui.demo.workspace(workspace);
        let choice = Choice { id, title = if title == "" { "New conversation" } else { title } };
        let desk = base { session = id, title = choice.title, turns = [], sessions = base.sessions.push(choice) };
        self.desks = self.desks.insert(id, desk);
        self.workspaces = self.workspaces.insert(id, workspace);
        return self.saved(id);
    }
    public flow select_session(var self, workspace: string, id: string) -> nomo.domain.conversation.SavedSession { self.chosen = self.chosen.insert(workspace, id); return self.saved(id); }
}

public type DemoRuntime = { fixture: DemoWorkbench };
impl DemoRuntime ~ nomo.adapters.tui.runtime.ports.SessionWorker {
    flow run(self, start: nomo.adapters.tui.core.ports.SessionStart, channel: nomo.adapters.tui.runtime.mailbox.Mailbox) -> i32 {
        let fixture = self.fixture;
        match start {
            SessionStart.Title(_, _, _) => { return 0; },
            SessionStart.Turn(id, text, _) => {
                fixture.reply(id, text);
                publish(channel, Event.Workspace(fixture.frame(id)));
                return 0;
            },
            _ => (),
        }
        var id = match start {
            SessionStart.Existing(id) => id,
            SessionStart.New(title) => fixture.create(fixture.opened_project(), title).id,
            _ => "reading-1",
        };
        publish(channel, Event.Workspace(fixture.frame(id)));
        publish(channel, Event.Agents(fixture.agents(id)));
        while true {
            match next_request(channel) {
                Some(Request.Quit) => { return 0; },
                Some(request) => {
                    match request {
                        Request.Open(project) => match fixture.open_project(project) {
                            Some(selected) => { id = selected; },
                            None() => publish(channel, Event.Output("The offline demo contains reading-room and field-notes.\n")),
                        },
                        Request.New(title) => { id = fixture.create(fixture.opened_project(), title).id; },
                        Request.Resume(Some(selected)) => { id = selected; },
                        Request.Rename(title) => fixture.rename(id, title),
                        _ => (),
                    }
                    publish(channel, Event.Workspace(fixture.frame(id)));
                    publish(channel, Event.Agents(fixture.agents(id)));
                },
                None() => { return 0; },
            }
        }
        return 0;

    }
}

impl DemoWorkbench {
    public flow agents(self, id: string) -> Dashboard {
        let sample = example();
        return sample { project = self.saved(id).workspace };
    }
    public flow opened_project(self) -> string { return self.opened; }
    public flow open_project(var self, project: string) -> Option<string> {
        let first = self.saved_sessions(project).get(0).map(item => item.id);
        if first != None() { self.opened = project; }
        return first;
    }
    public flow saved_sessions(self, project: string) -> Array<nomo.domain.conversation.SavedSession> {
        let sessions: Array<nomo.domain.conversation.SavedSession> = self.desks.keys().iter().map(id => self.saved(id)).filter(item => item.workspace == project).collect();
        return std.collections.sort_by_key(sessions, item => item.id);
    }
}
