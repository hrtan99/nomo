module app.store_probe;

import std.io.println;
import nomo.domain.sessions.user_context_chain_v4.RootIdentity;
import nomo.adapters.storage.legacy.user_context_chain_v4_store.admit_first;
import nomo.adapters.storage.legacy.user_context_chain_v4_store.read_parent;
import nomo.adapters.storage.legacy.user_context_chain_v4_store.admit_continue;
import nomo.adapters.storage.legacy.user_context_chain_v4_store.publish_partial;
import nomo.adapters.storage.legacy.user_context_chain_v4_store.complete;
import nomo.adapters.storage.legacy.user_context_chain_v4_store.inspect;
import nomo.adapters.storage.legacy.user_context_chain_v4_journal.begin;
import nomo.adapters.storage.legacy.user_context_chain_v4_journal.complete as complete_edit;
import nomo.domain.sessions.user_context_chain_v4_context.parent_facts;
import std.collections.len as count;
import nomo.adapters.storage.chains.admit_user_context as legacy_first;
import nomo.adapters.storage.chains.admit_new as v2_first;
import nomo.adapters.storage.chains.admit_continue as v2_continue;
import nomo.adapters.storage.chains.read_parent_access;
import nomo.adapters.storage.chains.ParentAccess;
import nomo.adapters.storage.chains.publish_partial as legacy_partial;
import nomo.adapters.storage.chains.work_chain_store_complete as legacy_complete;
import nomo.adapters.storage.chains.work_chain_store_inspect as legacy_inspect;
import nomo.adapters.storage.chains.begin as legacy_begin;
import nomo.adapters.storage.chains.work_chain_journal_complete as legacy_complete_edit;
import nomo.domain.sessions.chain.Caps;
import nomo.domain.sessions.chain.turn_caps;
import nomo.domain.sessions.chain.zero;
import nomo.domain.sessions.work.StoredWorkRecord;
import nomo.domain.sessions.work.partial;
import nomo.domain.sessions.work.validate as validate_work;
import nomo.domain.editing.prepare_original;
import nomo.domain.editing.bind;
import nomo.domain.harness.work.Evidence;
import nomo.domain.harness.loop.ReadLedger;

flow identity(token: string) -> RootIdentity { return RootIdentity { version = 1, authority = "synthetic", token = token }; }
flow work_for(id: string, before: string, target: string, replacement: string) -> Result<StoredWorkRecord, string> {
    let prepared = match prepare_original("target.txt", before, target, replacement) { Ok(value) => value, Err(error) => { return Err(error); } };
    let binding = match bind(id, "owned", "target.txt", prepared) { Ok(value) => value, Err(error) => { return Err(error); } };
    let evidence = Evidence { request = "update target from context", task = "Read context.txt", operation = "read", files = ["context.txt"],
        literal = "", outcome = "complete: blue", result = "Seen: complete: blue", summary = "Use the context result", allowed = ["context.txt"],
        ledger = ReadLedger { steps = 7, calls = 4, tokens = 8192, tools = 1, scan = 4096 } };
    return partial(binding, evidence, "replace selected text", prepared);
}
flow work() -> Result<StoredWorkRecord, string> { return work_for("root-op", "old", "old", "blue"); }
public flow user_context_v4_store_probe(args: Array<string>) -> i32 ![Console, Memory, Error<StorageError>, Error<IndexError>, Error<IOError>] {
    let root = identity("root-a");
    if args[0] == "legacy-first" || args[0] == "v2-first" {
        let admission = if args[0] == "legacy-first" {
            legacy_first("root-op", "owned", "target.txt", "update target from context", ["context.txt"], turn_caps())
        } else { v2_first("root-op", "owned", "target.txt", "update target from context", ["context.txt"], turn_caps()) };
        let ticket = match admission { Ok(value) => value, Err(_) => { abort("legacy admission failed"); } };
        let saved = match work() { Ok(value) => value, Err(_) => { abort("synthetic legacy work failed"); } };
        let edit = match legacy_begin("root-op", 1, saved.binding) { Ok(value) => value, Err(_) => { abort("legacy intent failed"); } };
        match legacy_complete_edit(edit) { Ok(_) => {} Err(_) => { abort("legacy completion failed"); } }
        let partial = match legacy_partial(ticket, saved) { Ok(value) => value, Err(_) => { abort("legacy partial failed"); } };
        match legacy_complete(partial, "first result") { Ok(_) => {} Err(_) => { abort("legacy confirmation failed"); } }
        println(if args[0] == "legacy-first" { "LEGACY_CONFIRMED" } else { "V2_CONFIRMED" }); return 0;
    }
    if args[0] == "legacy-restart" {
        let shown = match legacy_inspect("root-op", "owned", "target.txt") { Ok(Some(value)) => value, _ => { abort("legacy show failed"); } };
        if shown.format != 3 || shown.phase != "summary-confirmed" { abort("legacy show changed"); }
        match read_parent_access("root-op", "owned", "target.txt") { ParentAccess.UserContext => {} _ => { abort("legacy continuation not refused"); } }
        match inspect("root-op", "owned", "target.txt", root) { Ok(None()) => {} _ => { abort("legacy record silently upgraded"); } }
        println("LEGACY_SHOW_AND_REFUSAL"); return 0;
    }
    if args[0] == "v2-restart" {
        let shown = match legacy_inspect("root-op", "owned", "target.txt") { Ok(Some(value)) => value, _ => { abort("v2 show failed"); } };
        if shown.format != 2 || shown.phase != "summary-confirmed" { abort("v2 show changed"); }
        let parent = match read_parent_access("root-op", "owned", "target.txt") { ParentAccess.Found(value) => value, _ => { abort("v2 parent refused"); } };
        match v2_continue("root-op", "child-op", "owned", "target.txt", "update target from context", ["context.txt"], turn_caps(), parent) {
            Ok(_) => {} Err(_) => { abort("v2 continuation refused"); }
        }
        match inspect("root-op", "owned", "target.txt", root) { Ok(None()) => {} _ => { abort("v2 record appeared in v4"); } }
        println("V2_SHOW_AND_CONTINUE"); return 0;
    }
    if args[0] == "first" || args[0] == "interrupted" || args[0] == "admitted-only" {
        let ticket = match admit_first("root-op", "owned", "target.txt", "update target from context", ["context.txt"], turn_caps(), root) { Ok(value) => value, Err(_) => { abort("first admission failed"); } };
        if args[0] == "admitted-only" { println("ADMISSION_ONLY"); return 0; }
        let saved = match work() { Ok(value) => value, Err(_) => { abort("synthetic work failed"); } };
        let edit = match begin("root-op", 1, root, saved.binding) { Ok(value) => value, Err(_) => { abort("journal intent failed"); } };
        if args[0] == "interrupted" { println("INTENT_ONLY"); return 0; }
        match complete_edit(edit) { Ok(_) => {} Err(_) => { abort("journal completion failed"); } }
        let partial = match publish_partial(ticket, saved) { Ok(value) => value, Err(_) => { abort("partial publication failed"); } };
        match complete(partial, "first result") { Ok(_) => {} Err(_) => { abort("confirmation failed"); } }
        println("FIRST_CONFIRMED"); return 0;
    }
    if args[0] == "continue" || args[0] == "continue-interrupted" || args[0] == "continue-intent" {
        let shown = match inspect("root-op", "owned", "target.txt", root) { Ok(Some(value)) => value, _ => { abort("confirmed show failed"); } };
        if shown.base.phase != "summary-confirmed" { abort("confirmed show phase mismatch"); }
        let saved = match shown.base.work { Some(value) => value, None() => { abort("saved work missing"); } };
        let captured = match validate_work(saved) { Ok(value) => value, Err(_) => { abort("saved work invalid"); } };
        if captured.evidence.request != "update target from context" || captured.evidence.files != ["context.txt"] ||
            captured.evidence.outcome != "complete: blue" || captured.evidence.result != "Seen: complete: blue" ||
            captured.evidence.summary != "Use the context result" || captured.summary != "first result" { abort("saved context changed"); }
        match inspect("root-op", "owned", "target.txt", identity("root-b")) { Ok(_) => { abort("show accepted changed root"); } Err(_) => {} }
        let wrong = read_parent("root-op", "owned", "target.txt", identity("root-b"));
        match wrong { Ok(_) => { abort("changed root accepted"); } Err(_) => {} }
        let parent = match read_parent("root-op", "owned", "target.txt", root) { Ok(value) => value, Err(_) => { abort("parent reload failed"); } };
        let facts = match parent_facts(parent.value, root) { Ok(value) => value, Err(_) => { abort("parent projection failed"); } };
        if count(facts) != 1 || facts[0].request != "update target from context" || facts[0].read_task != "Read context.txt" ||
            facts[0].outcome != "complete: blue" || facts[0].result != "Seen: complete: blue" || facts[0].final_summary != "first result" {
            abort("parent projection changed");
        }
        match parent_facts(parent.value, identity("root-b")) { Ok(_) => { abort("parent projection accepted changed root"); } Err(_) => {} }
        let cap = turn_caps();
        let lower = Caps { steps = cap.steps, calls = cap.calls - 1, generation = cap.generation, native_tokens = cap.native_tokens,
            read_tools = cap.read_tools, scan = cap.scan, edit_reads = cap.edit_reads, edit_read_bytes = cap.edit_read_bytes,
            atomic = cap.atomic, atomic_bytes = cap.atomic_bytes };
        match admit_continue("root-op", "child-op", "owned", "target.txt", "update target from context", ["context.txt"], lower, root, parent) {
            Ok(_) => { abort("insufficient reservation accepted"); } Err(_) => {}
        }
        match admit_continue("root-op", "child-op", "owned", "target.txt", "update target from context", ["different.txt"], cap, root, parent) {
            Ok(_) => { abort("changed read allowlist accepted"); } Err(_) => {}
        }
        let ticket = match admit_continue("root-op", "child-op", "owned", "target.txt", "update target from context", ["context.txt"], turn_caps(), root, parent) { Ok(value) => value, Err(_) => { abort("successor admission failed"); } };
        if ticket.row.base.remaining != zero() { abort("cumulative budget not reserved"); }
        if args[0] == "continue-interrupted" { println("CHILD_ADMISSION_ONLY"); return 0; }
        let second = match work_for("child-op", "blue", "blue", "green") { Ok(value) => value, Err(_) => { abort("second synthetic work failed"); } };
        let edit = match begin("root-op", 2, root, second.binding) { Ok(value) => value, Err(_) => { abort("second journal intent failed"); } };
        if args[0] == "continue-intent" { println("CHILD_INTENT_ONLY"); return 0; }
        match complete_edit(edit) { Ok(_) => {} Err(_) => { abort("second journal completion failed"); } }
        let partial = match publish_partial(ticket, second) { Ok(value) => value, Err(_) => { abort("second partial publication failed"); } };
        match complete(partial, "second result") { Ok(_) => {} Err(_) => { abort("second confirmation failed"); } }
        println("SECOND_CONFIRMED_WRONG_ROOT_REFUSED"); return 0;
    }
    if args[0] == "bad-proof" || args[0] == "bad-version" || args[0] == "bad-journal" {
        let wanted = if args[0] == "bad-proof" { "v4 parent proof changed" } else {
            if args[0] == "bad-version" { "work-chain parent or workspace binding mismatch" }
            else { "v4 edit journal selected binding mismatch" }
        };
        match inspect("child-op", "owned", "target.txt", root) {
            Ok(_) => { abort("corrupt chain accepted"); }
            Err(error) => { if error != wanted { abort("unexpected corrupt chain refusal"); } }
        }
        println("CORRUPT_CHAIN_REFUSED"); return 0;
    }
    if args[0] == "child-interrupted-restart" {
        let shown = match inspect("child-op", "owned", "target.txt", root) { Ok(Some(value)) => value, _ => { abort("incomplete child show failed"); } };
        if shown.base.phase != "admitted" || shown.base.remaining != zero() { abort("incomplete child reservation changed"); }
        let parent = match read_parent("root-op", "owned", "target.txt", root) { Ok(value) => value, Err(_) => { abort("parent missing"); } };
        match admit_continue("root-op", "other-child", "owned", "target.txt", "update target from context", ["context.txt"], turn_caps(), root, parent) {
            Ok(_) => { abort("incomplete child replayed"); } Err(_) => {}
        }
        println("INCOMPLETE_CHILD_REFUSED"); return 0;
    }
    if args[0] == "repeat" || args[0] == "interrupted-restart" {
        let repeated = admit_first("other-op", "owned", "target.txt", "update target from context", ["context.txt"], turn_caps(), root);
        match repeated { Ok(_) => { abort("root slot reused"); } Err(_) => {} }
        let parent = read_parent("root-op", "owned", "target.txt", root);
        if args[0] == "interrupted-restart" {
            let shown = match inspect("root-op", "owned", "target.txt", root) { Ok(Some(value)) => value, _ => { abort("incomplete show failed"); } };
            if shown.base.phase == "summary-confirmed" { abort("incomplete show misreported confirmation"); }
            match parent { Ok(_) => { abort("incomplete parent accepted"); } Err(_) => {} }
            println("INCOMPLETE_REFUSED"); return 0;
        }
        let confirmed = match parent { Ok(value) => value, Err(_) => { abort("confirmed parent missing"); } };
        let child = match inspect("child-op", "owned", "target.txt", root) { Ok(Some(value)) => value, _ => { abort("confirmed child show failed"); } };
        if child.base.phase != "summary-confirmed" || child.base.remaining != zero() { abort("confirmed child state changed"); }
        let again = admit_continue("root-op", "other-child", "owned", "target.txt", "update target from context", ["context.txt"], turn_caps(), root, confirmed);
        match again { Ok(_) => { abort("successor slot reused"); } Err(_) => {} }
        println("CONSUMED_SLOTS_REFUSED"); return 0;
    }
    abort("unknown synthetic test action");
}
