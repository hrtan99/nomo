module nomo.adapters.storage.journals;

import nomo.domain.attempts.{AttemptKind, AttemptPhase};
import nomo.application.editing.ports.ChangeJournalStore;
import nomo.application.execution.ports.AttemptRepository;
import nomo.domain.attempts.{ExecutionAttempt, unresolved as attempts_unresolved};
import nomo.domain.changes.{FileJournal, FileStep};
import std.memory.{MemoryConflict, MemoryCursor, MemoryRegion, StorageError, Store};
import std.text.from_i64;

alias Schema = MemoryRegion<{
    Counter: Store<string, i64>,
    Attempts: Store<string, ExecutionAttempt>
}>;

public let Data = std.memory.region<Schema>(stable_id = "nomo-native-attempts-v1", store = "native-attempts");

type ActiveTurn = { host: string, attempt: string };
alias OwnerSchema = MemoryRegion<{ Turns: Store<string, ActiveTurn> }>;
let Owners = std.memory.region<OwnerSchema>(stable_id = "nomo-workbench-active-turn-v1", store = "active-turns");
public type NativeAttempts = { host: string, control: Option<nomo.application.conversation.ports.TurnControl> };

impl NativeAttempts {
    flow record_owner(self, id: string) -> unit {
        Owners.Turns.put(id, ActiveTurn { host = self.host, attempt = id });
    }

    flow track(self, value: ExecutionAttempt) -> unit {
        if self.host != "" && value.kind == AttemptKind::Command {
            match self.control {
                Some(turn) => {
                    if value.phase == AttemptPhase::Dispatching { turn.peers().add(value.id); }
                    else if value.phase == AttemptPhase::Completed { turn.peers().remove(value.id); }
                },
                None() => (),
            }
        }
        if self.host != "" && (value.kind == AttemptKind::Coding || value.kind == AttemptKind::Summary) {
            match self.control {
                Some(turn) => {
                    if value.phase == AttemptPhase::Dispatching { turn.dispatched(value.id); }
                    else if value.phase == AttemptPhase::Completed { turn.settled(value.id); }
                },
                None() => (),
            }
        }
    }

    public flow interrupted(self, session: string, command: bool) -> Option<ExecutionAttempt> {
        if self.host == "" { return None(); }
        var candidate: Option<ExecutionAttempt> = None();
        var cursor: Option<MemoryCursor> = None();
        @limits([Iterations(2147483647)]) while true {
            let page = Data.Attempts.page(cursor, 100);
            @limits([Iterations(100)]) for entry in page.entries {
                let attempt = entry.value;
                let matches_kind = if command { attempt.kind == AttemptKind::Command || attempt.kind == AttemptKind::Observation }
                    else { attempt.kind == AttemptKind::Coding || attempt.kind == AttemptKind::Summary };
                if attempt.phase == AttemptPhase::Dispatching && matches_kind {
                    let owner = match Owners.Turns.get(attempt.id) {
                        Some(value) => Some(value),
                        None() => Owners.Turns.get(if command { attempt.session + "/command" } else { attempt.session }),
                    };
                    if owner.map(item => item.host == self.host && item.attempt == attempt.id).unwrap_or(false) {
                        // The Host diagnostic identifies no turn. Never settle a sibling by guessing.
                        if candidate != None() { return None(); }
                        candidate = Some(attempt);
                    }
                }
            }
            cursor = page.cursor;
            if cursor == None() { break; }
        }
        return candidate.filter(item => item.session == session);
    }
}

impl NativeAttempts ~ AttemptRepository {
    flow running(self, id: string) -> bool = self.control.map(turn => turn.peers().owns(id)).unwrap_or(false);
    flow list(self, session: string, unresolved: bool) -> Array<ExecutionAttempt> ![
        Memory,
        Error<StorageError>,
        Error<BudgetExceeded>
    ] {
        var result: Array<ExecutionAttempt> = [];
        var cursor: Option<MemoryCursor> = None();
        @limits([Iterations(2147483647)]) while true {
            let page = Data.Attempts.page(cursor, 100);
            result = result.extend(
                page.entries.iter()
                    .filter(item => item.value.session == session && (
                    !unresolved
                        || attempts_unresolved(item.value)
                ))
                    .map(item => item.value).collect()
            );
            match page.cursor {
                Some(value) => {
                    cursor = Some(value);
                }
                None() => {
                    break;
                }
            }
        }
        return result;
    }

    flow load(self, id: string) -> ExecutionAttempt {
        return match Data.Attempts.get(id) {
            Some(value) => value,
            None() => abort("native attempt not found"),
        };
    }

    flow allocate(self, session: string, for_dispatch: bool) -> string
    ![Memory, Error<StorageError>, Error<MemoryConflict>] {
        let before = Data.Counter.get_entry("attempt");
        let number = match before {
            Some(value) => value.value,
            None() => 0
        };
        match before {
            Some(value) => {
                Data.Counter.put_versioned("attempt", number + 1, value.version);
            }
            None() => {
                Data.Counter.insert("attempt", number + 1);
            }
        }
        let id = session + "-run-" + from_i64(number);
        // Recovery enumerates Attempts. Reserving an ID and owner cannot publish a dispatch.
        if for_dispatch && self.host != "" { self.record_owner(id); }
        return id;
    }

    flow create(self, id: string, session: string, kind: AttemptKind, label: string, phase: AttemptPhase, input_event: i64, through: i64) -> ExecutionAttempt
    ![Memory, Error<StorageError>, Error<MemoryConflict>] {
        let value = ExecutionAttempt {
            id, session, kind, label, phase,
            input_event,
            through,
            result_event = -1,
            recovery_event = -1
        };
        Data.Attempts.insert(id, value);
        self.track(value);
        return value;
    }

    flow update(self, id: string, phase: AttemptPhase, result_event: i64, recovery_event: i64) -> ExecutionAttempt ![
        Memory,
        Error<StorageError>,
        Error<MemoryConflict>
    ] {
        let before = match Data.Attempts.get_entry(id) {
            Some(value) => value,
            None() => abort("native attempt not found"),
        };
        let old = before.value;
        let value = old {
            id,
            phase,
            result_event,
            recovery_event
        };
        Data.Attempts.put_versioned(id, value, before.version);
        if self.host != "" && phase == AttemptPhase::Dispatching { self.record_owner(id); }
        self.track(value);
        return value;
    }
}

public type NativeChangeJournals = {};

impl NativeChangeJournals ~ ChangeJournalStore {
    flow lookup(self, id: string) -> Option<FileJournal> ![Memory, Error<StorageError>] {
        return FileJournals.Journals.get(id);
    }

    flow insert(self, value: FileJournal) -> unit ![Memory, Error<StorageError>, Error<MemoryConflict>] {
        FileJournals.Journals.insert(value.id, value);
    }

    flow save(self, value: FileJournal) -> unit ![Memory, Error<StorageError>, Error<MemoryConflict>] {
        FileJournals.Journals.put(value.id, value);
    }

    flow step(self, key: string) -> Option<FileStep> ![Memory, Error<StorageError>] = FileJournals.Steps.get(key);

    flow save_step(self, key: string, value: FileStep) -> unit ![
        Memory,
        Error<StorageError>,
        Error<MemoryConflict>
    ] {
        FileJournals.Steps.put(key, value);
    }

    flow list(self, session: string) -> Array<FileJournal> ![
        Memory,
        Error<StorageError>,
        Error<BudgetExceeded>
    ] {
        var result: Array<FileJournal> = [];
        var cursor: Option<MemoryCursor> = None();
        @limits([Iterations(2147483647)]) while true {
            let page = FileJournals.Journals.page(cursor, 100);
            result = result.extend(
                page.entries.iter()
                    .filter(item => item.value.session == session)
                    .map(item => item.value).collect()
            );
            match page.cursor {
                Some(next) => {
                    cursor = Some(next);
                }
                None() => {
                    break;
                }
            }
        }
        return result;
    }
}

alias FileJournalsSchema = MemoryRegion<
    {
        Journals: Store<string, FileJournal>,
        Steps: Store<string, FileStep>
    }
>;

public let FileJournals = std.memory.region<FileJournalsSchema>(
    stable_id = "nomo-native-file-journals-v1",
    store = "native-file-journals"
);
