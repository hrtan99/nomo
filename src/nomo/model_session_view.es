module nomo.model_session_view;

import std.text.len;
import std.collections.len as count;
import std.agent.message.Message;
import std.memory.MemoryVersion;
import std.json.{JsonValue, stringify};
import nomo.session_state.{Snapshot, Projection};
import nomo.store_record.{session_key, restore};
import nomo.history_store.load;
import nomo.model_session_args.Options;
import nomo.model_session_state.ModelRecord;
import nomo.model_session_store.read;
import nomo.model_tool_contract.Limits;

public type Current = { record: ModelRecord, saved: Snapshot, version: MemoryVersion };
type Display = { projection: Projection, original_allowed: Array<string>, allowed: Array<string>, original_turn: Limits, turn: Limits };

public flow rendered(record: ModelRecord, projection: Projection) -> Result<string, string> {
    let value = Display { projection = projection, original_allowed = record.original_allowed, allowed = record.allowed,
        original_turn = record.original_turn, turn = record.turn };
    let message = Message.new(value);
    let conversion: Option<Message<JsonValue>> = message.cast<JsonValue>();
    let json = match conversion { Some(value) => value.body, None() => { return Err("combined display conversion refused"); } };
    let output = match stringify(json) { Ok(value) => value, Err(_) => { return Err("combined display JSON refused"); } };
    if len(output) > 131072 { return Err("combined display bound exceeded"); }
    return Ok(output);
}

// Current, owned association only. No initialization, repair or historical show.
public flow load_current(options: Options) -> Result<Current, string> {
    let before = match read() { Some(value) => value, None() => { return Err("model session not initialized"); } };
    let record = before.value;
    let row = record.row;
    if before.key != "single-model" || record.format != 1 || row.format != 1 || row.save_id != options.save_id ||
        row.snapshot.session_id != options.session_id || row.snapshot.binding != options.binding || row.snapshot.mode != "model-tool" ||
        row.session_key != session_key(options.session_id, options.save_id) ||
        (row.snapshot.generation != 0 && row.snapshot.generation != 1) ||
        (row.snapshot.generation == 0 && row.save_id != record.initial_save) || (row.snapshot.generation == 1 && row.save_id == record.initial_save) {
        return Err("combined current checkpoint association mismatch");
    }
    var saved = row.snapshot;
    if options.verb == "save" {
        if row.phase != "ready" || saved.generation != 0 || count(saved.history.events) != 0 || saved.history.spent != 0 ||
            count(saved.operations) != 0 || saved.current_caps != saved.original_caps || record.turn != record.original_turn || record.allowed != record.original_allowed {
            return Err("initial model turn already fenced or saved; no retry");
        }
    } else {
        if row.phase != "published" { return Err("model session interrupted or unpublished; no retry"); }
        if options.verb == "continue" && (saved.generation != options.generation || saved.generation != 0) {
            return Err("stale model predecessor or generation; no further continuation");
        }
        let body = match load(row.session_key) { Ok(value) => value, Err(error) => { return Err(error); } };
        saved = match restore(row, body) { Ok(value) => value, Err(error) => { return Err(error); } };
    }
    return Ok(Current { record = record, saved = saved, version = before.version });
}
