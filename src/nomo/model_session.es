module nomo.model_session;

import std.io.println;
import std.text.to_string_i32;
import std.collections.len as count;
import std.memory.Match;
import std.fs.IOError as FileError;
import std.agent.session.Conversation;
import nomo.conversation.State;
import nomo.session_state.{Snapshot, Request};
import nomo.store_record.{Record, pending, restore, with_events, bundle};
import nomo.history_store.{empty, load, append};
import nomo.bundle_codec.encode;
import nomo.model_session_args.parse;
import nomo.model_session_state.{check, plan, transition};
import nomo.model_session_mapping.settled;
import nomo.model_session_store.{read, write};
import nomo.model_tool.run_turn;
import nomo.model_session_view.{load_current, rendered};

public flow run(args: Array<string>) -> i32 ![Console, Agentic, FileIO, Memory, Error<StorageError>, Error<IndexError>, Error<IOError>, Error<FileError>] {
    let options = match parse(args) { Ok(value) => value, Err(error) => { println("REFUSED " + error); return 3; } };
    let requested = Request { session_id = options.session_id, mode = "model-tool", binding = options.binding, caps = options.caps };
    if options.verb != "save" && options.verb != "continue" { println("REFUSED model work entry requires save/continue"); return 3; }
    let before = match load_current(options) { Ok(value) => value, Err(error) => { println("REFUSED " + error); return 3; } };
    let record = before.record;
    let row = record.row;
    let saved = before.saved;
    let admitted = match plan(record, saved, requested, options.allowed, options.turn, options.input) {
        Ok(value) => value, Err(error) => { println("REFUSED " + error); return 3; }
    };
    let current = match read() { Some(value) => value, None() => { println("REFUSED combined row disappeared"); return 3; } };
    if current.value != record || current.version.opaque != before.version.opaque { println("REFUSED combined predecessor changed"); return 3; }
    let descriptor = pending(admitted.prior, row.save_id);
    let fence = transition(admitted.record, Record { format = descriptor.format, phase = "fenced", save_id = descriptor.save_id,
        session_key = descriptor.session_key, snapshot = descriptor.snapshot }, record.reserved);
    let fenced = match write(fence, Match(before.version)) { Ok(value) => value, Err(error) => { println("REFUSED " + error); return 3; } };
    let target = if options.verb == "save" { options.save_id } else { options.next_save };
    let generation = if options.verb == "save" { 0 } else { 1 };
    let interrupted = Snapshot { format = saved.format, session_id = saved.session_id, generation = saved.generation,
        mode = saved.mode, binding = saved.binding, lifecycle = "recovery-required",
        history = State { events = saved.history.events, characters = saved.history.characters, spent = saved.history.spent, stopped = true },
        references = saved.references, operations = saved.operations, original_caps = saved.original_caps,
        current_caps = admitted.prior.current_caps, ledger = saved.ledger };
    let waiting = pending(interrupted, target);
    let admission = transition(admitted.record, Record { format = waiting.format, phase = "admitted", save_id = waiting.save_id,
        session_key = waiting.session_key, snapshot = waiting.snapshot }, admitted.reserved);
    let version = match write(admission, Match(fenced)) { Ok(value) => value, Err(error) => { println("REFUSED " + error); return 3; } };
    // Confirmed absolute admission precedes namespace initialization and ALL Model/File actions.
    let history = Conversation.load(SessionConfig.continue_or_new(admission.row.session_key));
    let terminal = match history.cursor { None() => true, _ => false };
    let no_summary = match history.summary { None() => true, _ => false };
    if count(history.messages) != 0 || !terminal || !no_summary || !empty(admission.row.session_key) {
        println("REFUSED model successor namespace is not empty; admission retained"); return 3;
    }
    let completed = run_turn(options.input, admitted.record.allowed, admitted.limits, admitted.session);
    let next = match settled(admitted, completed.state, completed.status, generation, target) {
        Ok(value) => value, Err(error) => { println("REFUSED " + error); return 3; }
    };
    let actual = with_events(next.row.snapshot, completed.state.history.events);
    let body = bundle(actual, target);
    match encode(body) { Err(error) => { println("REFUSED " + error); return 3; } Ok(_) => {} }
    match append(next.row.session_key, body) { Err(error) => { println("REFUSED " + error); return 3; } Ok(_) => {} }
    let observed = match load(next.row.session_key) { Ok(value) => value, Err(error) => { println("REFUSED " + error); return 3; } };
    let restored = match restore(next.row, observed) { Ok(value) => value, Err(error) => { println("REFUSED " + error); return 3; } };
    if observed != body || restored != actual { println("REFUSED combined bundle differs from intent"); return 3; }
    let committed_admission = match read() { Some(value) => value, None() => { println("REFUSED model admission missing"); return 3; } };
    if committed_admission.value != admission || committed_admission.version.opaque != version.opaque { println("REFUSED model admission changed"); return 3; }
    match write(next, Match(version)) { Err(error) => { println("REFUSED " + error); return 3; } Ok(_) => {} }
    let projection = match check(next, restored, requested) { Ok(value) => value, Err(error) => { println("STORED_DISPLAY_FAILED; do not retry: " + error); return 3; } };
    let output = match rendered(next, projection) { Ok(value) => value, Err(error) => { println("STORED_DISPLAY_FAILED; do not retry: " + error); return 3; } };
    println("SAVED turn_status=" + to_string_i32(completed.status) + " " + output); return 0;
}
