module nomo.adapters.storage.jobs;

import nomo.application.execution.ports.TerminalRepository;
import nomo.domain.processes.{TerminalId, TerminalSize, TerminalRecord, TerminalHead, TerminalState};

import nomo.application.conversation.ports.SavedJobsReader;
import nomo.application.execution.ports.{ArchivedJobCatalog, ArchivedJobParts, JobRepository, OutputArchive};
import nomo.domain.processes.{ArchivedProcessJob, ProcessJob, ProcessOutput};
import std.memory.{MemoryConflict, MemoryCursor, MemoryRegion, StorageError, Store};
import std.text.{from_i64, from_usize};

alias ArchivedSchema = MemoryRegion<{
    Jobs: Store<string, ArchivedProcessJob>,
    Parts: Store<string, bytes>
}>;

public let ArchivedJobs = std.memory.region<ArchivedSchema>(
    stable_id = "nomo-native-project-jobs-v1",
    store = "native-project-jobs"
);

public type NativeJobs = {};

impl NativeJobs ~ JobRepository {
    flow load(self, id: string) -> Option<ProcessJob> ![Memory, Error<StorageError>] = ProcessJobs.Jobs.get(id);

    flow insert(self, value: ProcessJob) -> unit ![Memory, Error<StorageError>, Error<MemoryConflict>] {
        ProcessJobs.Jobs.insert(value.id, value);
    }

    flow save(self, value: ProcessJob) -> unit ![Memory, Error<StorageError>, Error<MemoryConflict>] {
        ProcessJobs.Jobs.put(value.id, value);
    }

    flow list(self, session: string) -> Array<ProcessJob> ![
        Memory,
        Error<StorageError>,
        Error<BudgetExceeded>
    ] {
        var result: Array<ProcessJob> = [];
        var cursor: Option<MemoryCursor> = None();
        @limits([Iterations(2147483647)]) while true {
            let page = ProcessJobs.Jobs.page(cursor, 100);
            result = result.extend(
                page.entries.iter()
                    .filter(item => item.value.session == session)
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
}

impl NativeJobs ~ SavedJobsReader {
    flow read(self, session: string) -> Array<ProcessJob> ![
        Memory,
        Error<StorageError>,
        Error<BudgetExceeded>
    ] {
        return self.list(session);
    }
}

impl NativeJobs ~ ArchivedJobCatalog {
    flow archived_job(self, id: string) -> Option<ArchivedProcessJob> ![Memory, Error<StorageError>] {
        return ArchivedJobs.Jobs.get(id);
    }

    flow archived_jobs(self, workspace: string) -> Array<ArchivedProcessJob> ![
        Memory,
        Error<StorageError>,
        Error<BudgetExceeded>
    ] {
        var result: Array<ArchivedProcessJob> = [];
        var cursor: Option<MemoryCursor> = None();
        @limits([Iterations(2147483647)]) while true {
            let page = ArchivedJobs.Jobs.page(cursor, 100);
            result = result.extend(page.entries.iter().filter(item => item.value.workspace == workspace).map(item => item.value).collect());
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
}

impl NativeJobs ~ ArchivedJobParts {
    flow archived_part(self, job: string, part: usize) -> Option<bytes> ![Memory, Error<StorageError>] {
        return ArchivedJobs.Parts.get(job + "/" + from_usize(part));
    }
}

public type NativeOutputArchive = {};

impl NativeOutputArchive ~ OutputArchive {
    flow insert(self, session: string, call: i64, value: ProcessOutput) -> unit ![
        Memory,
        Error<StorageError>,
        Error<MemoryConflict>
    ] {
        ProcessJobs.Outputs.insert(session + ":" + from_i64(call), value);
    }

    flow find(self, session: string, index: string) -> Option<ProcessOutput> ![Memory, Error<StorageError>] {
        return ProcessJobs.Outputs.get(session + ":" + index);
    }
}

alias ProcessJobsSchema = MemoryRegion<
    {
        Jobs: Store<string, ProcessJob>,
        Outputs: Store<string, ProcessOutput>
    }
>;

public let ProcessJobs = std.memory.region<ProcessJobsSchema>(
    stable_id = "nomo-native-processes-v1",
    store = "native-processes"
);

// Separate namespace leaves the pipe schemas and their stored identities intact.
alias TerminalSchema = MemoryRegion<
    {
        Terminals: Store<string, TerminalRecord>,
        Heads: Store<string, TerminalHead>,
        Sizes: Store<string, TerminalSize>,
        Chunks: Store<string, bytes>
    }
>;
let Terminals = std.memory.region<TerminalSchema>(
    stable_id = "nomo-native-terminals-v1",
    store = "native-terminals"
);
public type NativeTerminals = {};
impl NativeTerminals ~ TerminalRepository {
    flow insert(self, terminal: TerminalRecord) -> unit ![Memory, Error<StorageError>, Error<MemoryConflict>] {
        Terminals.Terminals.insert(terminal.id.value, terminal);
        Terminals.Heads.insert(
            terminal.id.value,
            TerminalHead {
                chunks = 0,
                total_bytes = 0,
                state = TerminalState::Starting
            }
        );
        Terminals.Sizes.insert(terminal.id.value, terminal.initial_size);
    }

    flow load(self, id: TerminalId) -> TerminalRecord ![Memory, Error<StorageError>] {
        return match Terminals.Terminals.get(id.value) {
            Some(value) => value,
            None() => abort("terminal not found")
        };
    }

    flow list(self, workspace: string) -> Array<TerminalRecord> ![
        Memory,
        Error<StorageError>,
        Error<BudgetExceeded>
    ] {
        var result: Array<TerminalRecord> = [];
        var cursor: Option<MemoryCursor> = None();
        while true {
            let page = Terminals.Terminals.page(cursor, 100);
            result = result.extend(page.entries.iter().filter(entry => entry.value.workspace == workspace).map(entry => entry.value).collect());
            match page.cursor {
                Some(next) => {
                    cursor = Some(next);
                },
                None() => {
                    break;
                }
            }
        }
        return result;
    }

    flow head(self, id: TerminalId) -> TerminalHead ![Memory, Error<StorageError>] {
        return match Terminals.Heads.get(id.value) {
            Some(value) => value,
            None() => abort("terminal head missing")
        };
    }

    flow save_head(self, id: TerminalId, head: TerminalHead) -> unit ![
        Memory,
        Error<StorageError>,
        Error<MemoryConflict>
    ] {
        Terminals.Heads.put(id.value, head);
    }

    flow size(self, id: TerminalId) -> TerminalSize ![Memory, Error<StorageError>] {
        return match Terminals.Sizes.get(id.value) {
            Some(value) => value,
            None() => abort("terminal size missing")
        };
    }

    flow save_size(self, id: TerminalId, size: TerminalSize) -> unit ![
        Memory,
        Error<StorageError>,
        Error<MemoryConflict>
    ] {
        Terminals.Sizes.put(id.value, size);
    }

    flow append(self, id: TerminalId, index: usize, data: bytes) -> unit ![
        Memory,
        Error<StorageError>,
        Error<MemoryConflict>
    ] {
        Terminals.Chunks.insert(id.value + ":" + from_usize(index), data);
    }

    flow chunk(self, id: TerminalId, index: usize) -> bytes ![Memory, Error<StorageError>] {
        return match Terminals.Chunks.get(id.value + ":" + from_usize(index)) {
            Some(value) => value,
            None() => abort("terminal output chunk missing")
        };
    }
}
