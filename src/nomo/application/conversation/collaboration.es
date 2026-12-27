module nomo.application.conversation.collaboration;

import nomo.application.conversation.ports.{ConversationWriter, TurnControl, acquire_turn};

// Each wave can run concurrently. Parents refer to results in completed waves.
// Each recipe chooses which reports the lead needs for its final answer.
public type Assignment = { role: string, brief: string, parents: Array<usize> };
public type Plan = { waves: Array<Array<Assignment>>, reports: Array<usize> };
public type WorkerInput = { request: string, mission: string, role: string, brief: string, evidence: Array<string> };

public effect Delegation {
    action team(mode: string, mission: string, briefs: Array<string>) -> string;
}

public let Modes: string = "parallel, map_reduce, handoff, plan_execute, review_gate, revise, debate, consensus, compare, triangulate, panel, or plan_fanout";

flow node(role: string, brief: string, parents: Array<usize> = []) -> Assignment {
    return Assignment { role, brief, parents };
}

public flow plan(mode: string, briefs: Array<string>) -> Result<Plan, string> {
    if mode == "parallel" || mode == "map_reduce" || mode == "handoff" || mode == "plan_fanout" {
        if briefs.len() < 2 || briefs.len() > 4 {
            return Err("Provide two to four distinct specialist briefs for this mode.");
        }
        var workers: Array<Assignment> = [];
        var ids: Array<usize> = [];
        var waves: Array<Array<Assignment>> = [];
        let planned = mode == "plan_fanout";
        for (i, brief) in briefs.iter().enumerate() {
            let parents: Array<usize> = if planned { [0] } else if mode == "handoff" && i > 0 { [i - 1] } else { [] };
            let task = node("Specialist " + std.text.from_usize(i + 1), brief, parents);
            workers = workers.push(task);
            ids = ids.push(if planned { i + 1 } else { i });
            if mode == "handoff" { waves = waves.push([task]); }
        }
        if mode == "handoff" { return Ok(Plan { waves, reports = [workers.len() - 1] }); }
        if planned { waves = waves.push([node("Planner", "Define a shared approach and interfaces for the specialists.")]); }
        waves = waves.push(workers);
        if mode == "parallel" { return Ok(Plan { waves, reports = ids }); }
        return Ok(Plan { waves = waves.push([node("Integrator", "Integrate all specialist results, noting gaps and conflicting evidence.", ids)]),
            reports = [workers.len() + if planned { 1 } else { 0 }] });
    }
    let draft = node("Author", "Produce a concrete candidate answer.");
    let review = node("Reviewer", "Check the candidate against the request and identify specific corrections.", [0]);
    return match mode {
        "plan_execute" => Ok(Plan { waves = [[node("Planner", "Turn the request into an ordered plan.")],
            [node("Executor", "Work through the plan and deliver the result.", [0])]], reports = [1] }),
        "review_gate" => Ok(Plan { waves = [[draft], [review]], reports = [0, 1] }),
        "revise" => Ok(Plan { waves = [[draft], [review],
            [node("Editor", "Revise the original answer using the review.", [0, 1])]], reports = [2] }),
        "debate" => Ok(Plan { waves = [[node("Advocate", "Build the strongest argument in favor."), node("Challenger", "Build the strongest counterargument.")],
            [node("Rebuttal", "Reconcile the strongest objection with the original argument.", [0, 1])],
            [node("Judge", "Weigh both positions and the rebuttal, then give a reasoned verdict.", [0, 1, 2])]], reports = [3] }),
        "consensus" => Ok(Plan { waves = [[node("Analyst A", "Solve independently from first principles."),
            node("Analyst B", "Solve independently using concrete examples."), node("Analyst C", "Solve independently by checking constraints.")],
            [node("Moderator", "Compare the independent answers, identify agreement, and report unresolved differences.", [0, 1, 2])]], reports = [3] }),
        "compare" => Ok(Plan { waves = [[node("Option A", "Design the simplest viable solution."), node("Option B", "Design an alternative for extensibility.")],
            [node("Selector", "Compare tradeoffs against the mission and select one candidate.", [0, 1])]], reports = [2] }),
        "triangulate" => Ok(Plan { waves = [[node("Investigator", "Find evidence supporting the proposed explanation."),
            node("Verifier", "Look for counterexamples and missing evidence.")],
            [node("Fact checker", "Report only conclusions supported by the supplied evidence and list what remains uncertain.", [0, 1])]], reports = [2] }),
        "panel" => Ok(Plan { waves = [[draft], [node("Usability reviewer", "Review the candidate from the user's perspective.", [0]),
            node("Implementation reviewer", "Review feasibility and correctness.", [0])]], reports = [0, 1, 2] }),
        _ => Err("Unknown collaboration mode. Choose " + Modes + "."),
    };
}

// A durable event has enough information to rebuild the topology from any page.
public type NodeEvent = { id: string, parents: Array<string>, mode: string, role: string, model: string, brief: string, phase: string, detail: string };
public flow event(text: string) -> Option<NodeEvent> {
    return std.json.parse(text).ok().and_then(value => std.agent.message.Message::new(value).cast<NodeEvent>()).map(item => item.content);
}

type Outcome = { role: string, reply: Result<string, string> };
type Job = { input: WorkerInput, event: NodeEvent, blocked: bool };

flow publish<H ~ ConversationWriter>(history: H, session: string, team: i64, event: NodeEvent, control: TurnControl) -> unit {
    let encoded = nomo.domain.wire.encode(event, "Invalid delegation event", "Could not encode delegation event").unwrap();
    history.append(session, "agent", event.role, encoded, team);
    control.history_changed();
}

public flow execute<H ~ ConversationWriter>(mode: string, mission: string, briefs: Array<string>, request: string, session: string,
    control: TurnControl, history: H, infer_worker: (WorkerInput) -> Result<string, string> ![]) -> string {
    let recipe = match plan(mode, briefs) {
        Ok(value) => value,
        Err(reason) => { return reason; },
    };
    if std.text.trim(mission) == "" { return "Provide a mission and relevant project facts for the delegated team."; }
    let group = history.append(session, "team", mode, mission, -1);
    let prefix = "team-" + std.text.from_i64(group);
    let model = control.selected_model();
    nomo.application.conversation.ports.release_turn(control);
    var results: Array<Outcome> = [];
    for wave in recipe.waves {
        if control.requested() { break; }
        var jobs: Array<Job> = [];
        for (index, task) in wave.iter().enumerate() {
            let parents = task.parents.iter().map(i => results.get(i).unwrap()).collect();
            let evidence = parents.iter().map(item => item.role + ": " + match item.reply { Ok(text) => text, Err(reason) => reason }).collect();
            let input = WorkerInput { request, mission, role = task.role, brief = task.brief, evidence };
            let id = prefix + "-" + std.text.from_usize(results.len() + index);
            let event = NodeEvent { id, mode, role = task.role, model, brief = task.brief, phase = "running", detail = "",
                parents = if task.parents.is_empty() { [prefix] } else { task.parents.iter().map(i => prefix + "-" + std.text.from_usize(i)).collect() } };
            let blocked = parents.iter().any(item => match item.reply { Err(_) => true, _ => false });
            jobs = jobs.push(Job { input, event, blocked });
            if !blocked { publish(history, session, group, event, control); }
        }
        let finished = handle std.task.map_concurrent(jobs, job => {
            let reply: Result<string, string> = if job.blocked { Err("A prerequisite did not complete.") }
                else if control.requested() { Err("Turn stopped.") }
                else { infer_worker(job.input) };
            let (phase, message) = match reply {
                Ok(text) => ("complete", text), Err(reason) => (if job.blocked { "blocked" } else { "failed" }, reason),
            };
            let detail = if message.length <= 240 { message } else { string { scalars = std.text.chars(message).take(160).collect() } + "…" };
            let event = job.event;
            publish(history, session, group, event { phase, detail }, control);
            return Outcome { role = event.role, reply };
        }) with {
            Error<std.task.TaskError>::raise(_) => finish jobs.iter().map(job =>
                Outcome { role = job.event.role, reply = Err("Could not schedule the team.") }
            ).collect();
        };
        results = results.extend(finished);
    }
    acquire_turn(control);
    let stopped = control.requested();
    let failed = results.iter().any(item => item.reply.is_err());
    history.append(session, "team_result", mode, if stopped { "stopped" } else if failed { "failed" } else { "complete" }, group);
    control.history_changed();
    if stopped { return "Delegation stopped."; }
    // A blocked integrator has no report. Preserve the original worker
    // errors and any successful contributions from the same wave.
    let reports = if failed { results } else { recipe.reports.iter().map(i => results.get(i).unwrap()).collect() };
    let report = std.text.join(reports.iter().map(item => {
        return item.role + ": " + match item.reply { Ok(value) => value, Err(reason) => "Failed: " + reason };
    }).collect(), "\n\n");
    if failed && results.iter().all(item => item.reply.is_err()) {
        control.fail_tool("No agent returned a result.\n" + report);
    }
    return report;
}

public flow is_event(role: string) -> bool = role == "team" || role == "team_result" || role == "agent";
