module nomo.model_session_state;

import std.collections.len as count;
import std.text.{len, trim, split, to_string_i32};
import nomo.text.printable;
import nomo.conversation.{State, Event, fresh, add, stop, capacity_error};
import nomo.session_state.{Caps, Ledger, Operation, Reference, Snapshot, Request, Projection, validate};
import nomo.model_tool_contract.{Session, Limits, Context, fresh_loop, question_error, allowed_error, decode_reply, context_error, budget_error};
import nomo.store_record.{Record, pending, published, valid_id, session_key};

public type Reservation = { steps: i32, calls: usize, tokens: usize, scan: usize };
// Distinct combined contract. Old Record/codec and old-mode rows stay unchanged.
public type ModelRecord = { format: i32, row: Record, initial_save: string,
    original_allowed: Array<string>, allowed: Array<string>, original_turn: Limits, turn: Limits, reserved: Reservation };
public type Plan = { record: ModelRecord, prior: Snapshot, session: Session, limits: Limits, reserved: Reservation };

public flow default_caps() -> Caps { return Caps { steps = 6, turn_steps = 3, attempts = 4, tokens = 8192, scan_bytes = 8192 }; }

flow minimum(a: usize, b: usize) -> usize { if a < b { return a; } return b; }
public flow bounded_size(value: i32) -> usize {
    if value <= 0 { return 0; }
    if value > 8192 { return 8192; }
    var result: usize = 0;
    for character in split(to_string_i32(value), "") limit Iterations(6) {
        if character != "" {
            let digit: usize = match character { "0" => 0, "1" => 1, "2" => 2, "3" => 3, "4" => 4,
                "5" => 5, "6" => 6, "7" => 7, "8" => 8, "9" => 9, _ => 0 };
            result = result * 10 + digit;
        }
    }
    return result;
}

flow turn_valid(turn: Limits) -> bool {
    return turn.steps >= 1 && turn.steps <= 3 && turn.calls <= 2 && turn.tokens <= 4096 && turn.scan <= 4096;
}

public flow allowed_subset(names: Array<string>, prior: Array<string>) -> bool {
    if allowed_error(names) != "" || allowed_error(prior) != "" { return false; }
    for name in names limit Iterations(2) {
        var found = false;
        for old in prior limit Iterations(2) { if old == name { found = true; } }
        if !found { return false; }
    }
    return true;
}

public flow session(saved: Snapshot) -> Session {
    return Session { history = saved.history, calls = bounded_size(saved.ledger.attempts),
        tokens = bounded_size(saved.ledger.tokens), tools = bounded_size(saved.ledger.scan_bytes / 4096),
        scan = bounded_size(saved.ledger.scan_bytes) };
}

// Validate causal combined events in addition to the common typed invariants.
// A model-selected action is that model attempt's outcome; the actual tool has
// its own completed operation, not another model call or a fabricated request.
flow turn_error(calls: i32, tools: i32, limits: Limits) -> bool {
    return calls + tools > limits.steps || bounded_size(calls) > limits.calls ||
        bounded_size(calls * 2048) > limits.tokens || bounded_size(tools * 4096) > limits.scan;
}

flow events_error(saved: Snapshot, allowed: Array<string>, current_allowed: Array<string>, expected_turns: i32, original: Limits, current: Limits) -> string {
    var model = "";
    var selected = "";
    var calls: i32 = 0;
    var tools: i32 = 0;
    var turns: i32 = 0;
    var final_only = false;
    var ended = true;
    var index: usize = 0;
    for event in saved.history.events limit Iterations(32) {
        let reference = saved.references[index];
        index = index + 1;
        if event.role == "user" {
            if !ended || model != "" || selected != "" || question_error(event.text) != "" { return "invalid combined turn boundary"; }
            turns = turns + 1; calls = 0; tools = 0; final_only = false; ended = false;
        } else if ended { return "combined event after turn end"; }
        else if event.role == "model" && event.kind == "text" {
            if model != "" || selected != "" || event.name != "qwen" || event.text != "" || reference.phase != "request" { return "invalid model attempt event"; }
            calls = calls + 1;
            if calls > 2 { return "combined per-turn calls exceeded"; }
            model = reference.operation;
        } else if event.role == "model" && event.kind == "request" {
            if model == "" || reference.operation != model || reference.phase != "outcome" || final_only { return "invalid selected-action association"; }
            let permitted = if turns == expected_turns { current_allowed } else { allowed };
            let action = match decode_reply(event.text, permitted, false) { Ok(value) => value, Err(_) => { return "invalid saved selected action"; } };
            if action.operation == "final" || action.operation != event.name { return "invalid saved tool selection"; }
            selected = event.name; model = "";
        } else if event.role == "tool" {
            if selected == "" || event.name != selected || reference.phase != "outcome" { return "tool outcome has no validated selection"; }
            let status = split(event.text, ": ")[0];
            if len(event.text) < len(status) + 2 { return "saved tool result missing status/body delimiter"; }
            if len(event.text) - len(status) - 2 > 256 || !printable(event.text) || (event.kind == "complete" && status != "complete") ||
                (event.kind == "error" && status != "refused" && status != "unsupported" && status != "truncated") { return "invalid saved tool status/body"; }
            tools = tools + 1;
            if tools > 1 || calls + tools > 3 || len(event.text) > 283 { return "invalid combined tool outcome"; }
            selected = ""; final_only = true;
            if event.kind == "error" { ended = true; }
        } else if event.role == "assistant" {
            if model == "" || selected != "" || reference.operation != model || reference.phase != "outcome" ||
                len(event.text) == 0 || len(event.text) > 512 || !printable(event.text) || trim(event.text) == "" {
                return "invalid combined final association";
            }
            model = ""; ended = true;
        } else if event.role == "error" {
            if len(event.text) == 0 || len(event.text) > 128 || !printable(event.text) { return "invalid bounded combined error"; }
            if model != "" && (reference.operation != model || reference.phase != "outcome") { return "invalid model error association"; }
            if model == "" && reference.operation != "" { return "unexpected terminal operation reference"; }
            model = ""; selected = ""; ended = true;
        } else { return "unsupported combined event"; }
        if turn_error(calls, tools, original) || (turns == expected_turns && turn_error(calls, tools, current)) {
            return "saved combined turn charges exceed per-turn caps";
        }
    }
    if turns != expected_turns || turns > 2 || (count(saved.history.events) > 0 && (!ended || model != "" || selected != "")) {
        return "combined generation/history mismatch or incomplete turn";
    }
    return "";
}

public flow check(record: ModelRecord, saved: Snapshot, requested: Request) -> Result<Projection, string> {
    if record.row.format != 1 || (record.row.phase != "ready" && record.row.phase != "published") ||
        !valid_id(record.row.save_id) || record.row.session_key != session_key(saved.session_id, record.row.save_id) ||
        record.row.snapshot != pending(saved, record.row.save_id).snapshot ||
        (record.row.phase == "ready" && (saved.generation != 0 || saved.history.spent != 0)) ||
        (saved.generation == 0 && record.row.save_id != record.initial_save) ||
        (saved.generation == 1 && record.row.save_id == record.initial_save) {
        return Err("combined metadata/state association mismatch");
    }
    if record.format != 1 || saved.mode != "model-tool" || !valid_id(record.initial_save) || saved.generation > 1 ||
        !allowed_subset(record.allowed, record.original_allowed) || !turn_valid(record.original_turn) || !turn_valid(record.turn) ||
        record.turn.steps > record.original_turn.steps || record.turn.calls > record.original_turn.calls ||
        record.turn.tokens > record.original_turn.tokens || record.turn.scan > record.original_turn.scan ||
        record.turn.steps != saved.current_caps.turn_steps || record.original_turn.steps != saved.original_caps.turn_steps {
        return Err("invalid combined envelope or immutable limits");
    }
    let projected = match validate(saved, requested) { Ok(value) => value, Err(error) => { return Err(error); } };
    let expected_turns = if record.row.phase == "ready" { 0 } else { saved.generation + 1 };
    let error = events_error(saved, record.original_allowed, record.allowed, expected_turns, record.original_turn, record.turn);
    if error != "" { return Err(error); }
    let expected = Reservation { steps = saved.history.spent, calls = bounded_size(saved.ledger.attempts),
        tokens = bounded_size(saved.ledger.tokens), scan = bounded_size(saved.ledger.scan_bytes) };
    if record.reserved != expected {
        return Err("combined published reservation mismatch");
    }
    return Ok(projected);
}

public flow initialized(id: string, save: string, binding: string, allowed: Array<string>, caps: Caps, turn: Limits) -> ModelRecord {
    let saved = Snapshot { format = 1, session_id = id, generation = 0, mode = "model-tool", binding = binding,
        lifecycle = "active", history = fresh(), references = [], operations = [], original_caps = caps, current_caps = caps,
        ledger = Ledger { attempts = 0, tokens = 0, scan_bytes = 0, step_unit = "steps", attempt_unit = "attempts",
            token_unit = "total-input-output-tokens", scan_unit = "bytes" } };
    let descriptor = pending(saved, save);
    return ModelRecord { format = 1, row = Record { format = descriptor.format, phase = "ready", save_id = descriptor.save_id,
        session_key = descriptor.session_key, snapshot = descriptor.snapshot }, initial_save = save,
        original_allowed = allowed, allowed = allowed, original_turn = turn, turn = turn,
        reserved = Reservation { steps = 0, calls = 0, tokens = 0, scan = 0 } };
}

public flow plan(record: ModelRecord, saved: Snapshot, requested: Request, allowed: Array<string>, turn: Limits, input: string) -> Result<Plan, string> {
    let projection = match check(record, saved, requested) { Ok(value) => value, Err(error) => { return Err(error); } };
    if saved.lifecycle != "active" || projection.disposition != "validated" || projection.history.stopped ||
        !allowed_subset(allowed, record.allowed) || !turn_valid(turn) { return Err("combined turn not runnable or allowlist expanded"); }
    let error = question_error(input);
    if error != "" { return Err(error); }
    let full = capacity_error(saved.history, 6, 1436);
    if full != "" { return Err(full); }
    let question = add(saved.history, Event { role = "user", kind = "input", name = "", text = input });
    let context = context_error(Context { history = question.events, allowed = allowed, final_only = false });
    if context != "" { return Err(context); }
    let caps = projection.caps;
    var steps = turn.steps;
    if record.turn.steps < steps { steps = record.turn.steps; }
    if caps.turn_steps < steps { steps = caps.turn_steps; }
    if caps.steps - saved.history.spent < steps { steps = caps.steps - saved.history.spent; }
    let current = session(saved);
    if current.scan > bounded_size(caps.scan_bytes) { return Err("narrowed scan below saved spending"); }
    let effective = Limits { steps = steps, calls = minimum(minimum(turn.calls, record.turn.calls), bounded_size(caps.attempts) - current.calls),
        tokens = minimum(minimum(turn.tokens, record.turn.tokens), bounded_size(caps.tokens) - current.tokens),
        scan = minimum(minimum(turn.scan, record.turn.scan), bounded_size(caps.scan_bytes) - current.scan) };
    // validate() marks exhausted Model budgets stopped before these subtractions.
    let empty = fresh_loop();
    let exhausted = budget_error(empty, effective, false);
    if exhausted != "" { return Err(exhausted); }
    let narrowed_turn = Limits { steps = caps.turn_steps, calls = minimum(turn.calls, record.turn.calls),
        tokens = minimum(turn.tokens, record.turn.tokens), scan = minimum(turn.scan, record.turn.scan) };
    let prior = Snapshot { format = saved.format, session_id = saved.session_id, generation = saved.generation,
        mode = saved.mode, binding = saved.binding, lifecycle = saved.lifecycle, history = saved.history,
        references = saved.references, operations = saved.operations, original_caps = saved.original_caps, current_caps = caps, ledger = saved.ledger };
    let narrowed = ModelRecord { format = record.format, row = record.row, initial_save = record.initial_save,
        original_allowed = record.original_allowed, allowed = allowed, original_turn = record.original_turn, turn = narrowed_turn, reserved = record.reserved };
    let max_calls = minimum(effective.calls, minimum(bounded_size(effective.steps), effective.tokens / 2048));
    let max_scan = if effective.steps >= 2 && effective.scan >= 4096 { 4096 } else { 0 };
    return Ok(Plan { record = narrowed, prior = prior, session = current, limits = effective,
        reserved = Reservation { steps = saved.history.spent + effective.steps, calls = current.calls + max_calls,
            tokens = current.tokens + max_calls * 2048, scan = current.scan + max_scan } });
}

public flow transition(record: ModelRecord, row: Record, reservation: Reservation) -> ModelRecord {
    return ModelRecord { format = record.format, row = row, initial_save = record.initial_save,
        original_allowed = record.original_allowed, allowed = record.allowed, original_turn = record.original_turn,
        turn = record.turn, reserved = reservation };
}
