module nomo.adapters.tui.state;

// Presentation values only. Scheduling, approvals and model calls belong to Nomo.
public enum Status {
    Waiting,
    Working,
    Complete,
    Blocked,
    Failed,
}

public type Agent = {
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
    agents: Array<Agent>,
    links: Array<Link>,
    activity: Array<Activity>,
    demo: bool,
};

public enum Event {
    AgentChanged(Agent),
    LinksChanged(Array<Link>),
    ActivityAdded(Activity),
}

// Updates come from the application, never from the animation clock.
public flow update(state: Dashboard, event: Event) -> Dashboard {
    return match event {
        Event.AgentChanged(agent) => {
            let found = state.agents.iter().any(item => item.id == agent.id);
            let agents = if found {
                state.agents.iter().map(item => if item.id == agent.id {
                    agent
                } else {
                    item
                }).collect()
            } else {
                state.agents.push(agent)
            };
            state {
                agents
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

public flow status_text(value: Status) -> string {
    return match value {
        Status.Waiting => "waiting",
        Status.Working => "working",
        Status.Complete => "complete",
        Status.Blocked => "blocked",
        Status.Failed => "failed",
    };
}
