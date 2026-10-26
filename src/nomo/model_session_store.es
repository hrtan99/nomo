module nomo.model_session_store;

import std.memory.{get_entry, prepare_put, operation_ref, commit, WriteCondition, MemoryVersion, MemoryEntry,
    WriteOutcome, MemoryWriteChange, StorageDurability};
import nomo.model_session_state.ModelRecord;

alias Schema = MemoryRegion<{ Rows: Store<string, ModelRecord> }>;
let Metadata = std.memory.region<Schema>(stable_id = "nomo-model-session-v1", store = "model-session");

public flow read() -> Option<MemoryEntry<string, ModelRecord>> { return get_entry(Metadata.Rows, "single-model"); }

flow commit_row(row: ModelRecord, condition: WriteCondition) -> Result<MemoryVersion, string> ![Memory, Error<StorageError>] {
    let intent = prepare_put(Metadata.Rows, "single-model", row, condition);
    let operation = operation_ref(intent);
    match commit(intent) {
        WriteOutcome.Unknown(_) => { return Err("combined commit unknown; no retry"); }
        WriteOutcome.NotCommitted(_, _) => { return Err("combined commit refused; no retry"); }
        WriteOutcome.Committed(receipt) => {
            if receipt.operation.key != operation.key || receipt.operation.fingerprint != operation.fingerprint ||
                receipt.target.key != "single-model" || receipt.target.region != "nomo-model-session-v1" || receipt.target.store != ["Rows"] {
                return Err("combined receipt mismatch");
            }
            let durable = match receipt.durability { StorageDurability.SqliteWalFull() => true, _ => false };
            if !durable { return Err("combined durable SQLite receipt required"); }
            return match receipt.change { MemoryWriteChange.Written(version) => Ok(version), _ => Err("combined write receipt required") };
        }
    };
}

public flow write(row: ModelRecord, condition: WriteCondition) -> Result<MemoryVersion, string> ![Memory, Error<StorageError>] {
    let version = match commit_row(row, condition) { Ok(value) => value, Err(error) => { return Err(error); } };
    let observed = match read() { Some(value) => value, None() => { return Err("combined committed row missing"); } };
    if observed.key != "single-model" || observed.value != row || observed.version.opaque != version.opaque {
        return Err("combined committed readback mismatch");
    }
    let changed = match condition { std.memory.Match(old) => old.opaque != version.opaque, _ => true };
    if !changed { return Err("combined committed version unchanged"); }
    return Ok(version);
}
