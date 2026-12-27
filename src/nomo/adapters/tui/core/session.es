module nomo.adapters.tui.core.session;

import nomo.adapters.tui.core.ports.Dashboard;
import nomo.adapters.tui.core.ports.DashboardEvent;
import nomo.adapters.tui.core.ports.Desk;
import nomo.adapters.tui.core.ports.Draft;
import std.runtime.time.Duration;
import nomo.adapters.tui.core.ports.Event;
import nomo.adapters.tui.core.ports.InputMode;
import std.runtime.time.Instant;
import nomo.adapters.tui.core.ports.Link;
import nomo.adapters.tui.core.ports.Node;
import nomo.adapters.tui.core.ports.NodeKind;
import nomo.adapters.tui.core.ports.Pane;
import nomo.adapters.tui.core.ports.Picker;
import nomo.adapters.tui.core.ports.Provider;
import nomo.adapters.tui.core.ports.Progress;
import nomo.adapters.tui.core.ports.ReceivingReply;
import nomo.adapters.tui.core.ports.ScheduledQueue;
import nomo.adapters.tui.core.ports.Session;
import nomo.adapters.tui.core.ports.Snapshot;
import nomo.adapters.tui.core.ports.Status;
import nomo.application.conversation.ports.ToolProgress;
import nomo.adapters.tui.core.ports.Turn;
import std.text.contains;
import std.text.replace;

public flow command_failure(text: string) -> string {
    if !std.text.starts_with(text, "{") { return text; }
    match std.json.parse(text) {
        Ok(std.json.JsonValue::Object(fields)) => match (fields.get("exit_code"), fields.get("stderr"), fields.get("stdout")) {
            (Some(std.json.JsonValue::Number(code)), Some(std.json.JsonValue::String(reason)), Some(std.json.JsonValue::String(output))) =>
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

public flow two(value: i128) -> string = std.text.pad_start(std.text.from_i128(value), 2, '0');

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

public flow empty() -> Desk {
    return Desk {
        earlier = 0, session = "", title = "", projects = [], sessions = [], running = [], unresolved = [], turns = [], queued = [], queue_paused = false, pending = "", pending_at = None(), utc_offset = 0,
        pane = Pane::Chat, graph_node = "nomo", tool_before = -1, picker = Picker::Closed, cursor = 0, path = "",
        directory = ".", file_error = "", files = [], model = "demo model", service = "Offline demo", models = ["demo model"], providers = [], browsing_service = "", bound_catalog = false, manage_providers = false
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
        pane = if frame.reset { Pane::Chat } else { desk.pane },
        turns = turns.extend(frame.messages)
    };
}

public flow single_line(value: string) -> bool = !contains(value, "\n") && !contains(value, "\r");

public flow update(state: Dashboard, event: DashboardEvent) -> Dashboard {
    return match event {
        DashboardEvent::NodeChanged(agent) => {
            let found = state.nodes.iter().any(item => item.id == agent.id);
            let nodes = if found {
                state.nodes.iter().map(item => if item.id == agent.id {
                    agent
                } else {
                    item
                }).collect()
            } else {
                state.nodes.push(agent)
            };
            state {
                nodes
            }
        },
        DashboardEvent::LinksChanged(links) => state {
            links
        },
        DashboardEvent::ActivityAdded(item) => state {
            activity = state.activity.push(item)
        },
    };
}

public flow team_id(kind: NodeKind) -> Option<usize> {
    return match kind {
        NodeKind::Team(call) => Some(call),
        NodeKind::Member(call) => Some(call),
        _ => None(),
    };
}

// A page can start with a result. Keep the team and its members together in
// execution order, newest calls first, regardless of which page arrived first.
flow insert_call(nodes: Array<Node>, call: usize, node: Node) -> Array<Node> {
    let at = nodes.iter().position(other => match other.kind {
        NodeKind::Tool(id) => id < call,
        NodeKind::Team(id) => id < call,
        NodeKind::Member(id) => id <= call,
        NodeKind::Agent => false,
    }).unwrap_or(nodes.len());
    let tail: Array<Node> = nodes.iter().skip(at).collect();
    let head: Array<Node> = nodes.iter().take(at).collect();
    if node.kind == NodeKind::Member(call) {
        let count = tail.iter().position(item => item.kind != node.kind).unwrap_or(tail.len());
        let members: Array<Node> = tail.iter().take(count).collect();
        return head.extend(std.collections.sort_by_key(members.push(node), item => item.id))
            .extend(tail.iter().skip(members.len()).collect());
    }
    return head.push(node).extend(tail);
}

flow connect(state: Dashboard, call: usize, sources: Array<string>, node: Node) -> Dashboard {
    let added = sources.retain(id => !state.links.iter().any(link => link.source == id && link.target == node.id))
        .iter().map(id => Link { source = id, target = node.id }).collect();
    let nodes = match state.nodes.iter().position(old => old.id == node.id) {
        Some(index) => state.nodes.set(index, node),
        None() => insert_call(state.nodes, call, node),
    };
    return state { nodes, links = state.links.extend(added) };
}

public flow delegation(state: Dashboard, entry: nomo.application.conversation.ports.TranscriptMessage, history: bool) -> Dashboard {
    let item = entry.message;
    let working = if history { Status::Waiting } else { Status::Working };
    if item.role == "agent" {
        let call = match entry.reply_to { Some(index) => index, None() => { return state; } };
        let event = match nomo.application.conversation.collaboration.event(item.text) {
            Some(value) => value, None() => { return state; },
        };
        let old = state.nodes.iter().find(node => node.id == event.id);
        // Loading older pages must not move a completed node back to running.
        if event.phase == "running" && old != None() { return state; }
        let node = Node { kind = NodeKind::Member(call), id = event.id, label = event.role, model = event.model,
            status = match event.phase { "complete" => Status::Complete, "failed" => Status::Failed, "blocked" => Status::Blocked, _ => working },
            task = event.brief, branch = event.mode, context_percent = None(), output = if event.detail == "" { [] } else { [event.detail] } };
        return connect(state, call, event.parents, node);
    }
    let start = item.role == "team";
    let call = match (if start { std.text.parse_usize(item.id).ok() } else { entry.reply_to }) {
        Some(index) => index, None() => { return state; },
    };
    let id = "team-" + std.text.from_usize(call);
    let old = state.nodes.iter().find(node => node.id == id);
    let status = if start { old.map(node => node.status).unwrap_or(working) }
        else if item.text == "complete" { Status::Complete } else if item.text == "stopped" { Status::Blocked } else { Status::Failed };
    let node = Node { kind = NodeKind::Team(call), id, label = item.name, model = "Team", status,
        task = if start { item.text } else { old.map(node => node.task).unwrap_or(item.name) },
        branch = "", context_percent = None(), output = [] };
    return connect(state, call, [state.nodes.get(0).unwrap().id], node);
}

// A return carries the durable request index, including across transcript pages.

public flow tool_nodes(dashboard: Dashboard, messages: Array<nomo.application.conversation.ports.TranscriptMessage>, history: bool) -> Dashboard {
    var state = dashboard;
    let owner = state.nodes.get(0).unwrap().id;
    for entry in messages {
        let item = entry.message;
        if nomo.application.conversation.collaboration.is_event(item.role) { state = delegation(state, entry, history); continue; }
        let request = item.role == "observation_call" || item.role == "tool_call";
        let failure = item.role == "error" && (item.name == "command" || item.name == "count_file");
        if !request && !failure && item.role != "tool" { continue; }
        let call = match (if request { std.text.parse_usize(item.id).ok() } else { entry.reply_to }) {
            Some(index) => index,
            None() => { continue; },
        };
        let id = "tool-" + std.text.from_usize(call);
        let found = state.nodes.iter().position(node => node.id == id);
        let status = if request { if history { Status::Waiting } else { Status::Working } }
            else if failure { Status::Failed } else { Status::Complete };
        match found {
            Some(index) => {
                let old = state.nodes.get(index).unwrap();
                let node = if request { old { task = item.text } } else { old { status, output = [item.text] } };
                state = state { nodes = state.nodes.set(index, node) };
            },
            None() => {
                let node = Node { kind = NodeKind::Tool(call), id, label = item.name, model = "Tool call",
                    status, task = if request { item.text } else { item.name }, branch = "", context_percent = None(),
                    output = if request { [] } else { [item.text] } };
                state = state { nodes = insert_call(state.nodes, call, node), links = state.links.push(Link { source = owner, target = id }) };
            },
        }
    }
    return state;
}

public flow is_working(status: Status) -> bool {
    return match status { Status::Working => true, Status::UsingTool(_) => true, _ => false };
}

public flow status_text(value: Status) -> string {
    return match value {
        Status::Waiting => "waiting",
        Status::Working => "working",
        Status::UsingTool(label) => "Tool · " + label,
        Status::Complete => "complete",
        Status::Blocked => "blocked",
        Status::Failed => "failed",
    };
}

public flow option(args: Array<string>, name: string, fallback: string) -> string {
    return match args.iter().position(item => item == name) {
        Some(at) => args.get(at + 1).unwrap(),
        None() => fallback,
    };
}

// The host publishes available model IDs. Credentials never enter the desk.
public flow providers(args: Array<string>) -> Array<Provider> {
    let catalog = option(args, "--gui-providers", "");
    if catalog == "" { return []; }
    let value = std.json.parse(catalog).unwrap();
    let decoded: Option<std.agent.message.Message<Array<Provider>>> = std.agent.message.Message::new(value).cast<Array<Provider>>();
    return decoded.unwrap().content;
}

// The launcher appends its own settings after the application argv.

public flow initial(project: string, args: Array<string>, draft: Draft, endpoint: usize) -> Session {
    let desk = nomo.adapters.tui.core.session.empty();
    let model = option(args, "--gui-model", "MiniMax-M3.1-Flash");
    let service = option(args, "--gui-service", "https://api.minimax.cn/v1");
    return Session {
        execution = nomo.adapters.tui.core.ports.ExecutionSnapshot { lanes = std.collections.Set::new(), tools = None(), context = None() },
        saved_context = None(),
        dashboard = Dashboard {
            project,
            title = "Opening workspace",
            demo = false,
            nodes = [
                Node {
                    kind = NodeKind::Agent, id = "nomo",
                    label = "Nomo",
                    model,
                    status = Status::Working,
                    task = "Opening conversation",
                    branch = "",
                    context_percent = None(),
                    output = [],
                }
            ],
            links = [],
            activity = [],
        },
        lines = [],
        partial = "",
        draft, saved_draft = Draft { left = "", right = "" }, message_draft = None(), recall = None(), completion = 0,
        input = InputMode::Starting,
        exit = None(),
        scroll = 0,
        desk = desk {
            providers = providers(args), browsing_service = "", bound_catalog = args.iter().any(value => value == "--gui-bound-catalog"),
            manage_providers = args.iter().any(value => value == "--gui-providers"),
            model, service, utc_offset = nomo.adapters.tui.core.session.zone_minutes(option(args, "--gui-utc-offset", "+0000")),
            models = std.collections.unique([model].extend(std.text.split(option(args, "--gui-models", ""), ",").retain(name => name != ""))),
        },
        restart = None(), sendable = 0, visit = None(), endpoint, other_busy = false, host_model = model, preview_start = 0,
        progress = Progress::Idle, tool_progress = ToolProgress::Preparing, receiving = [], presented = None(), loading_before = None(), loading_tools = false, earlier_page = None(),
    };
}

public flow label(input: InputMode) -> string {
    return match input {
        InputMode::Starting => "OPENING SESSION",
        InputMode::Prompt => "READY",
        InputMode::Reply => "INPUT REQUESTED",
        InputMode::Running => "WORKING",
        InputMode::Ended => "SESSION ENDED",
    };
}

public flow context_summary(state: Session, detail: bool) -> string {
    let current = state.execution.context;
    let size = match current {
        Some(item) => item.bytes,
        None() => match state.saved_context {
            Some((id, bytes)) => if id == state.desk.session { bytes } else { 0 },
            None() => 0,
        },
    };
    if size == 0 { return if detail { "Send a message to see its context size." } else { "" }; }
    let estimate = std.text.from_usize((size + 2) / 3);
    var label = if detail { "Context JSON " + std.text.from_usize(size) + " bytes" }
        else { "Context " + std.text.from_usize((size + 1023) / 1024) + " KiB" };
    label = label + " · ~" + estimate + " tokens";
    match current {
        Some(item) => {
            if detail { label = label + " · " + std.text.from_usize(item.history) + " history messages"; }
            match item.usage {
                Some(usage) => {
                    if usage.input_tokens != None() || usage.output_tokens != None() {
                        label = label + " · Model call " + std.text.from_usize(item.step) + " (tokens)";
                        match usage.input_tokens { Some(count) => { label = label + " " + std.text.from_u64(count) + " in"; }, None() => () }
                        match usage.output_tokens { Some(count) => { label = label + " / " + std.text.from_u64(count) + " out"; }, None() => () }
                    }
                },
                None() => (),
            }
        },
        None() => (),
    }
    if detail { label = label + ". Estimate covers the initial context JSON only. Model counts appear when reported by the provider."; }
    return label;
}

public flow turn_phase(state: Session) -> string {
    if state.input != InputMode::Running { return ""; }
    match state.progress {
        Progress::Stopping => { return "Stopping request…"; },
        Progress::Thinking(_) => (),
        _ => { return ""; },
    }
    let turns = state.execution.lanes.len();
    let prefix = if turns > 1 { "Latest of " + std.text.from_usize(turns) + " turns  ·  " } else { "" };
    return prefix + match state.tool_progress {
        ToolProgress::Preparing => "Preparing request…",
        ToolProgress::ReadingHistory => "Loading conversation context…",
        ToolProgress::EncodingContext => "Encoding conversation context…",
        ToolProgress::Reserving => "Recording model request…",
        ToolProgress::Compacting => "Summarizing conversation…",
        ToolProgress::AwaitingModel => "Waiting for model reply…",
        ToolProgress::RetryingModel(reason) => "Retrying model in 1s  ·  " + reason,
        ToolProgress::Requested(label) => "Using tool  ·  " + label,
        ToolProgress::ProcessingReply => "Processing model reply…",
    };
}

public flow status(state: Session, tick: usize, frame_time: Instant) -> string {
    match state.restart {
        Some(nomo.adapters.tui.core.ports.Outcome::Restart(route)) => { return "Starting " + route.model + "…"; },
        Some(nomo.adapters.tui.core.ports.Outcome::Configure(_, _)) => { return "Opening provider settings…"; },
        _ => (),
    }
    if state.input == InputMode::Prompt && state.sendable > 0 && !state.desk.models.iter().any(model => model == state.desk.model) {
        return "Queued for " + state.desk.model + (if state.other_busy { " · waiting for " + state.host_model } else { "" });
    }
    if state.input == InputMode::Running {
        if match state.progress { Progress::Opening(_, _) => true, _ => false } { return "Opening conversation…"; }
        let frames = ["◐", "◓", "◑", "◒"];
        let text = match state.progress {
            Progress::Thinking(start) => (if state.execution.lanes.len() > 1 { std.text.from_usize(state.execution.lanes.len()) + " turns · " } else { "" }) + (match state.tool_progress {
                ToolProgress::Requested(_) => "Working…",
                ToolProgress::ProcessingReply => "Working…",
                _ => "Thinking…",
            })
                + "  ·  " + nomo.adapters.tui.core.session.duration_text(frame_time.since(start).unwrap_or(Duration::from_millis(0))),
            Progress::Stopping => "Stopping…",
            Progress::Working(start) => "Working…  ·  " + nomo.adapters.tui.core.session.duration_text(frame_time.since(start).unwrap_or(Duration::from_millis(0))),
            _ => label(state.input),
        };
        return frames.get(tick % frames.len()).unwrap() + " " + text;
    }
    if state.input == InputMode::Reply {
        let question = std.text.trim(state.partial);
        return if question == "" { "INPUT REQUESTED" } else { "INPUT REQUESTED  ·  " + question };
    }
    return label(state.input) + match state.progress {
        Progress::Complete(value) => "  ·  Completed in " + nomo.adapters.tui.core.session.duration_text(value),
        _ => "",
    };
}

public flow finished(state: Session, at: Instant) -> Session {
    let started = match state.progress {
        Progress::Thinking(start) => Some(start),
        Progress::Working(start) => Some(start),
        Progress::Opening(_, start) => Some(start),
        _ => None(),
    };
    return match started {
        Some(start) => match at.since(start) {
            Ok(duration) => state { progress = Progress::Complete(duration) },
            Err(reason) => perform Error<std.runtime.time.TimeError>::raise(reason),
        },
        None() => state,
    };
}

public flow observed(state: Session, mode: InputMode) -> Session {
    let agent = state.dashboard.nodes.get(0).unwrap();
    let status = match mode {
        InputMode::Starting => Status::Working,
        InputMode::Running => Status::Working,
        InputMode::Reply => Status::Waiting,
        InputMode::Prompt => Status::Waiting,
        InputMode::Ended => if state.exit == Some(0) {
            Status::Complete
        } else {
            Status::Failed
        },
    };
    let changed = agent {
        status
    };
    return state {
        input = mode,
        dashboard = nomo.adapters.tui.core.session.update(state.dashboard, nomo.adapters.tui.core.ports.DashboardEvent::NodeChanged(changed)),
    };
}

public flow append_output(state: Session, text: string) -> Session {
    let parts = std.text.split(state.partial + replace(text, "\r", ""), "\n");
    let partial = parts.iter().last().unwrap();
    let lines = state.lines.extend(parts.iter().take(parts.len() - 1).collect());
    return state { lines, partial };
}

// Only the view sees a returned reply while its immutable event is being saved.

public flow present_replies(state: Session, receiving: Array<ReceivingReply>) -> Session {
    if receiving.is_empty() { return state { receiving, presented = None() }; }
    var turns = state.desk.turns;
    for item in receiving {
        if !turns.is_empty() && turns[turns.length - 1]?.unwrap().id > item.turn.id {
            let all = state.desk.turns.extend(receiving.iter().map(reply => reply.turn).collect());
            return state { receiving, presented = Some(std.collections.sort_by_key(all, turn => turn.id)) };
        }
        turns = turns.push(item.turn);
    }
    return state { receiving, presented = Some(turns) };
}

public flow events(state: Session, incoming: Array<Event>, received_at: Option<Instant>, wall_time: Option<i128>) -> Session {
    var next = state;
    for event in incoming {
        match event {
            Event::Agents(dashboard) => { next = next { dashboard }; },
            Event::StreamText(lane, request, chunk) => {
                let previous = next.receiving.iter().find(item => item.lane == lane && item.stream == Some(request));
                let partial = match previous {
                    Some(item) => item.turn { text = item.turn.text + chunk },
                    None() => Turn { id = usize::maximum() / 2 + lane, role = "streaming", text = chunk,
                        reply_to = None(), sent_at = wall_time, elapsed = None() },
                };
                let others = next.receiving.retain(item => item.lane != lane);
                next = present_replies(next, others.push(ReceivingReply { lane, stream = Some(request), turn = partial }));
            },
            Event::StreamClosed(lane) => {
                let remaining = next.receiving.retain(item => item.lane != lane || item.stream == None());
                if remaining.length != next.receiving.length { next = present_replies(next, remaining); }
            },
            Event::Receiving(session, lane, message) => {
                let item = turn(message);
                if next.desk.session == session {
                    let others = next.receiving.retain(reply => reply.lane != lane);
                    let replies = if next.desk.turns.iter().any(saved => saved.id == item.id) { others }
                        else { others.push(ReceivingReply { lane, stream = None(), turn = item }) };
                    next = present_replies(next, replies);
                }
            },
            Event::Workspace(frame) => {
                let desk = receive(next.desk, nomo.adapters.tui.core.ports.Snapshot {
                    session = frame.session, title = frame.title, projects = frame.projects,
                    sessions = frame.sessions.iter().map(item => nomo.adapters.tui.core.ports.Choice { id = item.id, title = item.title }).collect(),
                    unresolved = frame.unresolved.iter().map(item => nomo.adapters.tui.core.ports.Choice { id = item.id, title = item.title }).collect(),
                    reset = frame.reset, earlier = frame.earlier,
                    messages = frame.messages.iter().map(turn).collect(),
                });
                let changed_session = frame.reset && (next.desk.session != frame.session || next.desk.tool_before < 0);
                let graph = if changed_session && !next.dashboard.demo {
                    let root = next.dashboard.nodes.get(0).unwrap();
                    next.dashboard { nodes = [root { task = frame.title, model = desk.model }], links = [] }
                } else { next.dashboard };
                let failed = !frame.reset && frame.messages.iter().last().map(item => item.message.role == "error").unwrap_or(false);
                next = next { saved_context = Some((frame.session, frame.context_bytes)), earlier_page = if frame.reset { None() } else { next.earlier_page },
                    loading_tools = if changed_session { false } else { next.loading_tools },
                    loading_before = if frame.reset { None() } else { next.loading_before }, sendable = if failed { 0 } else { next.sendable }, desk = if failed { desk { pane = Pane::Chat, queue_paused = true } } else if changed_session && !next.dashboard.demo { desk { graph_node = "nomo" } } else { desk },
                    scroll = if frame.reset || failed { 0 } else { next.scroll },
                    progress = if failed { Progress::Idle } else { next.progress },
                    dashboard = nomo.adapters.tui.core.session.tool_nodes(graph { title = frame.title }, frame.messages, frame.reset) };
                if !next.receiving.is_empty() {
                    let remaining = next.receiving.retain(item => next.execution.lanes.contains(item.lane) && !changed_session
                        && !desk.turns.iter().any(saved => saved.id == item.turn.id));
                    next = present_replies(next, remaining);
                }
            },
            Event::ToolHistory(session, end, result) => {
                if next.desk.session == session { next = next { loading_tools = false }; }
                if next.desk.session == session && next.desk.tool_before == end {
                    match result {
                        Some(page) => { next = next { desk = next.desk { tool_before = page.earlier },
                            dashboard = nomo.adapters.tui.core.session.tool_nodes(next.dashboard, page.messages, true) }; },
                        None() => {
                            next = notice(next { desk = next.desk { tool_before = -1 } }, "Could not load earlier tool calls.");
                        },
                    }
                }
            },
            Event::Earlier(session, end, page) => {
                if next.desk.session == session && next.loading_before == Some(end) && next.desk.earlier == end {
                    next = next { earlier_page = page, loading_before = None(), dashboard = match page {
                        Some(older) => if next.desk.tool_before > older.earlier {
                            nomo.adapters.tui.core.session.tool_nodes(next.dashboard, older.messages, true)
                        } else { next.dashboard },
                        None() => next.dashboard,
                    } };
                    match page {
                        Some(older) => {
                            if next.desk.tool_before <= end && next.desk.tool_before > older.earlier {
                                next = next { desk = next.desk { tool_before = older.earlier } };
                            }
                        },
                        _ => (),
                    }
                    if page == None() { next = notice(next, "Could not load earlier messages. Return to the conversation to try again."); }
                }
            },
            Event::Output(text) => { next = append_output(next, text); },
            Event::ModelTiming(_) => (),
            Event::Renamed(id, title) => {
                next = next { desk = nomo.adapters.tui.core.session.renamed(next.desk, id, title),
                    dashboard = if next.desk.session == id { next.dashboard { title } } else { next.dashboard } };
            },
            Event::Titled(id, title) => {
                next = next { desk = nomo.adapters.tui.core.session.renamed(next.desk, id, title),
                    dashboard = if next.desk.session == id { next.dashboard { title } } else { next.dashboard } };
            },
            Event::Ready => {
                if next.execution.lanes.len() == 0 {
                    next = observed(finished(next { desk = next.desk { pending = "", pending_at = None() } }, received_at.unwrap()), InputMode::Prompt);
                }
                else {
                    let progress = match next.progress { Progress::Thinking(start) => Progress::Thinking(start), _ => Progress::Thinking(received_at.unwrap()) };
                    next = observed(next { progress }, InputMode::Running);
                }
            },
            Event::Reply => {
                next = observed(next { message_draft = Some(next.draft), draft = Draft { left = "", right = "" },
                    recall = None(), completion = 0, scroll = 0 }, InputMode::Reply);
            },
            Event::Completed(code) => { next = observed(next { exit = Some(code) }, InputMode::Ended); },
        }
    }
    return next;
}

// The foreground occupies one slot. Only fully settled sessions enter the
// other slots, so the idle TUI never has to poll these mailboxes.

public let RecentSessionLimit: usize = 16;

public flow updated_titles(titles: Map<string, string>, incoming: Array<Event>) -> Map<string, string> {
    var result = titles;
    for event in incoming {
        match event {
            Event::Renamed(id, title) => { result = result.insert(id, title); },
            Event::Titled(id, title) => { if !result.contains_key(id) { result = result.insert(id, title); } },
            _ => (),
        }
    }
    return result;
}

public flow with_titles(state: Session, titles: Map<string, string>) -> Session {
    let desk = state.desk;
    let title = titles.get(desk.session).unwrap_or(desk.title);
    return state { desk = desk { title, sessions = desk.sessions.iter().map(item => item { title = titles.get(item.id).unwrap_or(item.title) }).collect() },
        dashboard = state.dashboard { title } };
}

public flow browsing_allowed(state: Session) -> bool {
    return state.input == InputMode::Running && match state.progress {
        Progress::Thinking(_) => true, _ => false,
    };
}

// Only the leading sendable messages may run automatically. The suffix stays held after recovery.

public flow enqueue(state: Session, text: string) -> Session {
    let queued = state.desk.queued;
    let prefix: Array<string> = queued.iter().take(state.sendable).collect();
    let messages = prefix.push(text).extend(queued.iter().skip(state.sendable).collect());
    return state { sendable = state.sendable + 1, draft = Draft { left = "", right = "" },
        desk = state.desk { queued = messages, queue_paused = false, pane = Pane::Chat } };
}

public flow scheduled(state: Session) -> Option<ScheduledQueue> {
    if state.sendable == 0 { return None(); }
    return Some(ScheduledQueue { session = state.desk.session, model = state.desk.model,
        messages = state.desk.queued.iter().take(state.sendable).collect() });
}

public flow restore_queue(queued: Array<string>, session: string, model: string, queues: Array<ScheduledQueue>) -> usize {
    match queues.iter().find(item => item.session == session && item.model == model) {
        Some(item) => {
            if queued.iter().take(item.messages.len()).collect() == item.messages { return item.messages.len(); }
        },
        None() => (),
    }
    return 0;
}

public flow copy_command(draft: Draft) -> bool {
    let size = draft.left.length + draft.right.length;
    if size < 5 || size > 6 { return false; }
    let text = draft.left + draft.right;
    return text == "/copy" || text == "/copy ";
}

public flow latest_reply(desk: Desk) -> Option<string> {
    var index = desk.turns.len();
    while index > 0 {
        index = index - 1;
        let turn = desk.turns.get(index).unwrap();
        if turn.role == "assistant" { return Some(turn.text); }
    }
    return None();
}

public flow notice(state: Session, message: string) -> Session {
    return state { lines = state.lines.push(message), desk = state.desk { pane = Pane::Activity, picker = Picker::Closed } };
}

// A file reference inserts a path; the agent reads it through the usual tools.

public flow mention_fragment(left: string) -> Option<string> {
    let line = std.text.replace(left, "\n", " ");
    let (_, token) = std.text.rsplit_once(line, " ").unwrap_or(("", line));
    return std.text.strip_prefix(token, "@");
}

public type SessionDeck = {
    current: Session,
    background: Array<Session>,
    recent: Array<Session>
};
impl SessionDeck {
    public flow new(current: Session) -> SessionDeck {
        return SessionDeck { current, background = [], recent = [] };
    }
    public flow recall_queue(self) -> SessionDeck {
        let state = self.current;
        let count = if state.sendable == 0 { 0 } else { state.sendable - 1 };
        return self { current = state { sendable = count,
            draft = Draft { left = state.desk.queued.get(0).unwrap(), right = "" },
            desk = state.desk { queued = state.desk.queued.iter().skip(1).collect(), queue_paused = count == 0 } } };
    }
    public flow retain(self, session: Session) -> SessionDeck {
        let retained = self.recent.retain(item => item.endpoint != session.endpoint);
        let recent = if retained.len() >= RecentSessionLimit - 1 { retained.iter().skip(1).collect() } else { retained };
        return self { recent = recent.push(session) };
    }
    public flow take(self, id: string) -> (SessionDeck, Option<Session>) {
        if id == "" { return (self, None()); }
        let retained = self.recent.iter().find(item => item.desk.session == id);
        match retained {
            Some(session) => (self { recent = self.recent.retain(item => item.desk.session != id) }, Some(session)),
            None() => (self { background = self.background.retain(item => item.desk.session != id) }, self.background.iter().find(item => item.desk.session == id)),
        }
    }
    public flow park(self, session: Session) -> SessionDeck {
        return self { background = self.background.push(session) };
    }
}
