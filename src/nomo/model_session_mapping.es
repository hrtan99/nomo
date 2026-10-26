module nomo.model_session_mapping;

import std.collections.len as count;
import std.text.to_string_usize;
import nomo.conversation.stop;
import nomo.session_state.{Snapshot, Request, Ledger, Operation, Reference};
import nomo.model_tool_contract.Session;
import nomo.model_session_state.{ModelRecord, Reservation, Plan, bounded_size, transition, check};
import nomo.store_record.{pending, published};

// Only an observed source-returned turn can settle a conservative admission.
public flow settled(plan: Plan, actual: Session, status: i32, generation: i32, save: string) -> Result<ModelRecord, string> {
    let old = plan.prior;
    if count(actual.history.events) > 32 || count(actual.history.events) < count(old.history.events) || actual.history.spent < old.history.spent ||
        actual.history.spent > plan.reserved.steps || actual.calls > plan.reserved.calls || actual.tokens > plan.reserved.tokens || actual.scan > plan.reserved.scan {
        return Err("combined settlement exceeds admission");
    }
    var operations = old.operations;
    var references = old.references;
    var index: usize = 0;
    var active = "";
    for event in actual.history.events limit Iterations(32) {
        if index < count(old.history.events) {
            if event != old.history.events[index] { return Err("combined predecessor prefix changed"); }
        } else if event.role == "model" && event.kind == "text" {
            active = "model-attempt-" + to_string_usize(index);
            operations = operations.push(Operation { id = active, status = "completed", attempts = 1, tokens = 2048, scan_bytes = 0 });
            references = references.push(Reference { operation = active, phase = "request" });
        } else if event.role == "tool" {
            operations = operations.push(Operation { id = "tool-dispatch-" + to_string_usize(index), status = "completed", attempts = 0, tokens = 0, scan_bytes = 4096 });
            references = references.push(Reference { operation = "tool-dispatch-" + to_string_usize(index), phase = "outcome" });
        } else if active != "" && (event.role == "assistant" || event.role == "error" || event.role == "model") {
            references = references.push(Reference { operation = active, phase = "outcome" }); active = "";
        } else { references = references.push(Reference { operation = "", phase = "" }); }
        index = index + 1;
    }
    var calls: i32 = 0;
    var scans: i32 = 0;
    for operation in operations limit Iterations(32) { calls = calls + operation.attempts; scans = scans + operation.scan_bytes; }
    if actual.calls != bounded_size(calls) || actual.tokens != bounded_size(calls * 2048) || actual.scan != bounded_size(scans) || actual.tools != bounded_size(scans / 4096) {
        return Err("combined observed ledger mismatch");
    }
    let caps = old.current_caps;
    let stopped = status == 4 || actual.history.stopped || actual.history.spent >= caps.steps || calls >= caps.attempts || calls * 2048 + 2048 > caps.tokens;
    let state = if stopped { stop(actual.history) } else { actual.history };
    let saved = Snapshot { format = 1, session_id = old.session_id, generation = generation, mode = "model-tool", binding = old.binding,
        lifecycle = if stopped { "stopped" } else { "active" }, history = state, references = references, operations = operations,
        original_caps = old.original_caps, current_caps = caps, ledger = Ledger { attempts = calls, tokens = calls * 2048, scan_bytes = scans,
            step_unit = "steps", attempt_unit = "attempts", token_unit = "total-input-output-tokens", scan_unit = "bytes" } };
    let reservation = Reservation { steps = state.spent, calls = actual.calls, tokens = actual.tokens, scan = actual.scan };
    let result = transition(plan.record, published(pending(saved, save)), reservation);
    let requested = Request { session_id = saved.session_id, mode = "model-tool", binding = saved.binding, caps = caps };
    match check(result, saved, requested) { Ok(_) => { return Ok(result); } Err(error) => { return Err(error); } }
}
