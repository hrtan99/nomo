module nomo.adapters.tui.state;

// Presentation values only. Scheduling, approvals and model calls belong to Nomo.
public enum Status {
    Waiting,
    Working,
    UsingTool(string),
    Complete,
    Blocked,
    Failed,
}

public enum NodeKind { Agent, Tool(usize) }

public type Node = {
    kind: NodeKind,
    id: string,
    label: string,
    model: string,
    status: Status,
    task: string,
    branch: string,
    context_percent: Option<usize>,
    output: Array<string>,
};

public type Link = {
    source: string,
    target: string,
};

public type Activity = {
    time: string,
    text: string,
};

public type Dashboard = {
    project: string,
    title: string,
    nodes: Array<Node>,
    links: Array<Link>,
    activity: Array<Activity>,
    demo: bool,
};

public enum Event {
    NodeChanged(Node),
    LinksChanged(Array<Link>),
    ActivityAdded(Activity),
}

// Updates come from the application, never from the animation clock.
public flow update(state: Dashboard, event: Event) -> Dashboard {
    return match event {
        Event.NodeChanged(agent) => {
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
        Event.LinksChanged(links) => state {
            links
        },
        Event.ActivityAdded(item) => state {
            activity = state.activity.push(item)
        },
    };
}

flow connect(state: Dashboard, sources: Array<string>, node: Node) -> Dashboard {
    let added = sources.retain(id => !state.links.iter().any(link => link.source == id && link.target == node.id))
        .iter().map(id => Link { source = id, target = node.id }).collect();
    let next = update(state, Event.NodeChanged(node));
    return next { links = next.links.extend(added) };
}

flow delegation(state: Dashboard, entry: nomo.application.conversation.ports.TranscriptMessage, history: bool) -> Dashboard {
    let item = entry.message;
    let working = if history { Status.Waiting } else { Status.Working };
    if item.role == "agent" {
        let event = match nomo.application.conversation.collaboration.event(item.text) {
            Some(value) => value, None() => { return state; },
        };
        let old = state.nodes.iter().find(node => node.id == event.id);
        // Loading older pages must not move a completed node back to running.
        if event.phase == "running" && old != None() { return state; }
        let node = Node { kind = NodeKind.Agent, id = event.id, label = event.role, model = event.model,
            status = match event.phase { "complete" => Status.Complete, "failed" => Status.Failed, "blocked" => Status.Blocked, _ => working },
            task = event.brief, branch = event.mode, context_percent = None(), output = if event.detail == "" { [] } else { [event.detail] } };
        return connect(state, event.parents, node);
    }
    let start = item.role == "team";
    let call = match (if start { std.text.parse_usize(item.id).ok() } else { entry.reply_to }) {
        Some(index) => index, None() => { return state; },
    };
    let id = "team-" + std.text.from_usize(call);
    let old = state.nodes.iter().find(node => node.id == id);
    let status = if start { old.map(node => node.status).unwrap_or(working) }
        else if item.text == "complete" { Status.Complete } else if item.text == "stopped" { Status.Blocked } else { Status.Failed };
    let node = Node { kind = NodeKind.Tool(call), id, label = item.name, model = "Delegation", status,
        task = if start { item.text } else { old.map(node => node.task).unwrap_or(item.name) },
        branch = "", context_percent = None(), output = [] };
    return connect(state, [state.nodes.get(0).unwrap().id], node);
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
        let status = if request { if history { Status.Waiting } else { Status.Working } }
            else if failure { Status.Failed } else { Status.Complete };
        match found {
            Some(index) => {
                let old = state.nodes.get(index).unwrap();
                let node = if request { old { task = item.text } } else { old { status, output = [item.text] } };
                state = state { nodes = state.nodes.set(index, node) };
            },
            None() => {
                let node = Node { kind = NodeKind.Tool(call), id, label = item.name, model = "Tool call",
                    status, task = if request { item.text } else { item.name }, branch = "", context_percent = None(),
                    output = if request { [] } else { [item.text] } };
                // Keep most recent calls closest to the agent, also when loading older pages.
                let at = state.nodes.iter().position(other => match other.kind {
                    NodeKind.Tool(n) => n < call, NodeKind.Agent => false,
                }).unwrap_or(state.nodes.len());
                let nodes = state.nodes.iter().take(at).collect().push(node).extend(state.nodes.iter().skip(at).collect());
                state = state { nodes, links = state.links.push(Link { source = owner, target = id }) };
            },
        }
    }
    return state;
}

public flow is_working(status: Status) -> bool {
    return match status { Status.Working => true, Status.UsingTool(_) => true, _ => false };
}

public flow status_text(value: Status) -> string {
    return match value {
        Status.Waiting => "waiting",
        Status.Working => "working",
        Status.UsingTool(label) => "Tool · " + label,
        Status.Complete => "complete",
        Status.Blocked => "blocked",
        Status.Failed => "failed",
    };
}
