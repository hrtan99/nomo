module app.contract_probe;

import std.io.println;
import nomo.domain.sessions.user_context_chain_v4.RootIdentity;
import nomo.domain.sessions.user_context_chain_v4.Record;
import nomo.application.sessions.effects.session_user_context_chain_v4.RootObservation;
import nomo.domain.sessions.user_context_chain_v4.identity_error;
import nomo.domain.sessions.user_context_chain_v4.initial;
import nomo.domain.sessions.user_context_chain_v4.successor;
import nomo.domain.sessions.user_context_chain_v4.linked;
import nomo.domain.sessions.user_context_chain_v4.publish_partial;
import nomo.domain.sessions.user_context_chain_v4.confirm;
import nomo.domain.sessions.user_context_chain_v4.validate;
import nomo.application.sessions.user_context_chain.initial_observed;
import nomo.application.sessions.user_context_chain.successor_observed;
import nomo.domain.sessions.chain.Caps;
import nomo.domain.sessions.chain.turn_caps;
import nomo.domain.sessions.chain.zero;
import nomo.domain.sessions.chain.initial_user_context;
import nomo.domain.sessions.chain.successor as legacy_successor;
import nomo.domain.sessions.chain.publish_partial as legacy_partial;
import nomo.domain.sessions.chain.confirm as legacy_confirm;
import nomo.domain.sessions.work.StoredWorkRecord;
import nomo.domain.sessions.work.partial;
import nomo.domain.editing.prepare_original;
import nomo.domain.editing.bind;
import nomo.domain.harness.work.Evidence;
import nomo.domain.harness.loop.ReadLedger;

flow identity(domain: string, instance: string) -> RootIdentity {
    return RootIdentity { version = 1, authority = "synthetic-observer", token = domain + ":" + instance };
}
flow work(id: string, before: string, target: string, replacement: string) -> Result<StoredWorkRecord, string> {
    let prepared = match prepare_original("target.txt", before, target, replacement) { Ok(value) => value, Err(error) => { return Err(error); } };
    let binding = match bind(id, "owned", "target.txt", prepared) { Ok(value) => value, Err(error) => { return Err(error); } };
    let evidence = Evidence { request = "update target from context", task = "Read context.txt", operation = "read", files = ["context.txt"],
        literal = "", outcome = "complete: blue", result = "Seen: complete: blue", summary = "Use the context result", allowed = ["context.txt"],
        ledger = ReadLedger { steps = 7, calls = 4, tokens = 8192, tools = 1, scan = 4096 } };
    return partial(binding, evidence, "replace selected text", prepared);
}
flow first(complete: bool) -> Result<Record, string> {
    let row = match initial("root-op", "owned", "target.txt", "update target from context", ["context.txt"], turn_caps(), identity("fixture", "root-a")) { Ok(value) => value, Err(error) => { return Err(error); } };
    let saved = match work("root-op", "old", "old", "blue") { Ok(value) => value, Err(error) => { return Err(error); } };
    let pending = match publish_partial(row, saved) { Ok(value) => value, Err(error) => { return Err(error); } };
    return if complete { confirm(pending, "first result") } else { Ok(pending) };
}
flow admit(parent: Record, observed: RootIdentity) -> Result<Record, string> {
    return successor(parent, "opaque-version", "child-op", "update target from context", ["context.txt"], turn_caps(), observed);
}
flow contract() -> bool {
    let parent = match first(true) { Ok(value) => value, Err(_) => { return false; } };
    let child = match admit(parent, identity("fixture", "root-a")) { Ok(value) => value, Err(_) => { return false; } };
    let changed = match admit(parent, identity("fixture", "root-b")) { Ok(_) => false, Err(_) => true };
    let other_authority = RootIdentity { version = 1, authority = "other-observer", token = "fixture:root-a" };
    let authority_refused = match admit(parent, other_authority) { Ok(_) => false, Err(_) => true };
    let wrong_version = linked(parent, "different-version", child) != "";
    let forged = Record { format = 4, root = child.root, parent_proof = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", base = child.base };
    let wrong_proof = linked(parent, "opaque-version", forged) != "";
    let saved = match work("child-op", "blue", "blue", "green") { Ok(value) => value, Err(_) => { return false; } };
    let partial_child = match publish_partial(child, saved) { Ok(value) => value, Err(_) => { return false; } };
    let complete_child = match confirm(partial_child, "second result") { Ok(value) => value, Err(_) => { return false; } };
    let third = match successor(complete_child, "version-2", "third-op", "update target from context", ["context.txt"], turn_caps(), identity("fixture", "root-a")) { Ok(_) => false, Err(_) => true };
    let unfinished = match first(false) { Ok(value) => value, Err(_) => { return false; } };
    let incomplete = match admit(unfinished, identity("fixture", "root-a")) { Ok(_) => false, Err(_) => true };
    let allowed_changed = match successor(parent, "opaque-version", "child-op", "update target from context", ["different.txt"], turn_caps(), identity("fixture", "root-a")) { Ok(_) => false, Err(_) => true };
    return validate(parent) == "" && validate(child) == "" && parent.format == 4 && child.format == 4 &&
        parent.base.remaining == turn_caps() && child.base.remaining == zero() && linked(parent, "opaque-version", child) == "" &&
        linked(parent, "opaque-version", complete_child) == "" && changed && authority_refused && wrong_version && wrong_proof && third && incomplete && allowed_changed;
}
flow observed() -> bool {
    let parent = match first(true) { Ok(value) => value, Err(_) => { return false; } };
    var calls: i32 = 0;
    let good = handle { successor_observed(parent, "opaque-version", "child-op", "update target from context", ["context.txt"], turn_caps()) } with {
        RootObservation::observe() => { calls = calls + 1; resume Ok(identity("fixture", "root-a")); }
    };
    let valid = match good { Ok(value) => linked(parent, "opaque-version", value) == "", Err(_) => false };
    let wrong = handle { successor_observed(parent, "opaque-version", "child-op", "update target from context", ["context.txt"], turn_caps()) } with {
        RootObservation::observe() => { calls = calls + 1; resume Ok(identity("fixture", "root-b")); }
    };
    let refused = match wrong { Ok(_) => false, Err(_) => true };
    let bad = match first(false) { Ok(value) => value, Err(_) => { return false; } };
    let premature = handle { successor_observed(bad, "opaque-version", "child-op", "update target from context", ["context.txt"], turn_caps()) } with {
        RootObservation::observe() => { calls = calls + 1; resume Ok(identity("fixture", "root-a")); }
    };
    let preflight_refused = match premature { Ok(_) => false, Err(_) => true };
    let cap = turn_caps();
    let lower = Caps { steps = cap.steps, calls = cap.calls - 1, generation = cap.generation, native_tokens = cap.native_tokens,
        read_tools = cap.read_tools, scan = cap.scan, edit_reads = cap.edit_reads, edit_read_bytes = cap.edit_read_bytes,
        atomic = cap.atomic, atomic_bytes = cap.atomic_bytes };
    let insufficient = handle { successor_observed(parent, "opaque-version", "child-op", "update target from context", ["context.txt"], lower) } with {
        RootObservation::observe() => { calls = calls + 1; resume Ok(identity("fixture", "root-a")); }
    };
    let budget_refused = match insufficient { Ok(_) => false, Err(_) => true };
    let failed = handle { successor_observed(parent, "opaque-version", "child-op", "update target from context", ["context.txt"], turn_caps()) } with {
        RootObservation::observe() => { calls = calls + 1; resume Err("synthetic identity unavailable"); }
    };
    let observation_refused = match failed { Ok(_) => false, Err(error) => error == "synthetic identity unavailable" };
    return valid && refused && calls == 3 && preflight_refused && budget_refused && observation_refused;
}
flow observed_initial() -> bool {
    var calls: i32 = 0;
    let valid = handle { initial_observed("root-op", "owned", "target.txt", "update target from context", ["context.txt"], turn_caps()) } with {
        RootObservation::observe() => { calls = calls + 1; resume Ok(identity("fixture", "root-a")); }
    };
    let accepted = match valid { Ok(row) => validate(row) == "", Err(_) => false };
    let invalid = handle { initial_observed("", "owned", "target.txt", "update target from context", ["context.txt"], turn_caps()) } with {
        RootObservation::observe() => { calls = calls + 1; resume Ok(identity("fixture", "root-a")); }
    };
    let refused = match invalid { Ok(_) => false, Err(_) => true };
    return accepted && refused && calls == 1;
}
flow legacy() -> bool {
    let row = match initial_user_context("root-op", "owned", "target.txt", "update target from context", ["context.txt"], turn_caps()) { Ok(value) => value, Err(_) => { return false; } };
    let saved = match work("root-op", "old", "old", "blue") { Ok(value) => value, Err(_) => { return false; } };
    let partial_row = match legacy_partial(row, saved) { Ok(value) => value, Err(_) => { return false; } };
    let completed = match legacy_confirm(partial_row, "first result") { Ok(value) => value, Err(_) => { return false; } };
    let refused = match legacy_successor(completed, "opaque-version", "child-op", "update target from context", ["context.txt"], turn_caps()) { Ok(_) => false, Err(_) => true };
    return completed.format == 3 && refused;
}
flow identities() -> bool {
    let invalid_version = RootIdentity { version = 2, authority = "synthetic-observer", token = "opaque" };
    let empty_authority = RootIdentity { version = 1, authority = "", token = "opaque" };
    let empty_token = RootIdentity { version = 1, authority = "synthetic-observer", token = " " };
    return identity_error(identity("fixture", "root-a")) == "" && identity_error(invalid_version) != "" &&
        identity_error(empty_authority) != "" && identity_error(empty_token) != "";
}
public flow user_context_v4_probe(args: Array<string>) -> i32 {
    if !identities() || !contract() || !observed() || !observed_initial() || !legacy() { abort("v4 pure contract failed"); }
    println("PASS v4 pure identity and two-turn contract; no production root observation");
    return 0;
}
