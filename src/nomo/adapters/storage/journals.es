module nomo.adapters.storage.journals;

import nomo.domain.attempts.{AttemptKind, AttemptPhase};
import nomo.application.editing.ports.ChangeJournalStore;
import nomo.application.execution.ports.AttemptRepository;
import nomo.domain.attempts.{ExecutionAttempt, unresolved as attempts_unresolved};
import nomo.domain.changes.{FileJournal, FileStep};
import std.memory.MemoryCursor;
import std.text.from_i64;

alias Schema = MemoryRegion<{
    Counter: Store<string, i64>,
    Attempts: Store<string, ExecutionAttempt>
}>;

public let Data = std.memory.region<Schema>(stable_id = "nomo-native-attempts-v1", store = "native-attempts");

type ActiveTurn = { host: string, attempt: string };
alias OwnerSchema = MemoryRegion<{ Turns: Store<string, ActiveTurn> }>;
let Owners = std.memory.region<OwnerSchema>(stable_id = "nomo-workbench-active-turn-v1", store = "active-turns");
public type NativeAttempts = { host: string };

impl NativeAttempts {
    public flow interrupted(self, session: string, command: bool) -> Option<ExecutionAttempt> {
        return match Owners.Turns.get(if command { session + "/command" } else { session }) {
            Some(active) => if self.host != "" && active.host == self.host {
                Data.Attempts.get(active.attempt).filter(item => item.phase == AttemptPhase.Dispatching)
            } else { None() },
            None() => None(),
        };
    }
}

impl NativeAttempts ~ AttemptRepository {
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

    flow prepare(self, session: string, kind: AttemptKind, label: string, input_event: i64, through: i64) -> ExecutionAttempt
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
        let value = ExecutionAttempt {
            id = session + "-run-"
                + from_i64(number),
            session,
            kind,
            label,
            phase = AttemptPhase.Prepared,
            input_event,
            through,
            result_event = -1,
            recovery_event = -1
        };
        Data.Attempts.insert(value.id, value);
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
        if self.host != "" && phase == AttemptPhase.Dispatching {
            let owner = ActiveTurn { host = self.host, attempt = id };
            match value.kind {
                AttemptKind.Coding => Owners.Turns.put(value.session, owner),
                AttemptKind.Summary => Owners.Turns.put(value.session, owner),
                AttemptKind.Command => Owners.Turns.put(value.session + "/command", owner),
                AttemptKind.Observation => Owners.Turns.put(value.session + "/command", owner),
                _ => (),
            }
        }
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

    flow step(self, key: string) -> Option<FileStep> ![Memory, Error<StorageError>] {
        return FileJournals.Steps.get(key);
    }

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
