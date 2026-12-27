module nomo.application.execution.ports;

import std.host.sandbox.DefaultCommandSandbox;
import std.memory.{MemoryConflict, StorageError};
import nomo.domain.processes.{TerminalId, TerminalSize, TerminalEvent, TerminalRecord, TerminalHead, TerminalView, TerminalPage};
import std.command.PtyError;

import nomo.domain.attempts.{AttemptKind, AttemptPhase};
import nomo.application.resources.ProjectRoot;
import nomo.domain.attempts.ExecutionAttempt;
import nomo.domain.commands.{CommandMode, CommandObservation, CommandOutput, CommandRequest};
import nomo.domain.processes.{ArchivedProcessJob, ArchivedOutput, InputResult, ProcessJob, ProcessOutput, ProcessEvent};
import std.fs.WorkspacePath;
import std.io.IOError;
import std.effects.Fs;

public effect CommandOperations {
    action configure(rules: nomo.domain.permissions.Rules) -> unit;
    action permissions(request: string) -> string;
    action review(name: string, description: string) -> bool;
    action execute(session: string, mode: CommandMode, request: CommandRequest) -> Result<CommandObservation, IOError>;
    action step(session: string, request: CommandRequest, parent: i64) -> Result<Option<CommandOutput>, IOError>;
}

public spec CommandRunner {
    flow run(self, request: CommandRequest, mode: CommandMode) -> Option<CommandOutput> ![
        Fs::read<ProjectRoot>,
        Command::run<DefaultCommandSandbox>,
        Error<IOError>
    ];
}

public spec CommandPreviewSink {
    flow show(self, request: CommandRequest) -> unit ![Console, Error<IOError>];
}

public spec AttemptRepository {
    flow running(self, id: string) -> bool ![];
    flow list(self, session: string, unresolved: bool) -> Array<ExecutionAttempt> ![
        Memory,
        Error<StorageError>,
        Error<BudgetExceeded>
    ];
    flow load(self, id: string) -> ExecutionAttempt ![Memory, Error<StorageError>];
    flow allocate(self, session: string, for_dispatch: bool) -> string ![Memory, Error<StorageError>, Error<MemoryConflict>];
    flow create(self, id: string, session: string, kind: AttemptKind, label: string, phase: AttemptPhase, input_event: i64, through: i64) -> ExecutionAttempt ![
        Memory,
        Error<StorageError>,
        Error<MemoryConflict>
    ];
    flow update(self, id: string, phase: AttemptPhase, result_event: i64, recovery_event: i64) -> ExecutionAttempt ![
        Memory,
        Error<StorageError>,
        Error<MemoryConflict>
    ];
}

// Only a live Host can supply these capabilities. The durable job id alone
// is not a capability. Do not hold the registry across approval or IO.
public spec LiveJobs<Live> ~ std.agent.Active {
    flow remember(var self, id: string, process: Live) -> unit ![];
    flow get(self, id: string) -> Option<Live> ![];
    flow forget(var self, id: string) -> unit ![];
}

// Live is the implementation's transient capability, never persisted as a Job.
public spec ProcessControl<Live> {
    flow root(self) -> WorkspacePath<ProjectRoot> ![];
    flow start(self, root: WorkspacePath<ProjectRoot>, program: string, arguments: Array<string>) -> Live ![Command::start<DefaultCommandSandbox>];
    flow reference(self, process: Live) -> string ![];
    flow read(self, process: Live, max_bytes: usize) -> ProcessEvent ![Command::read<DefaultCommandSandbox>];
    flow write(self, process: Live, input: bytes) -> unit ![Command::write<DefaultCommandSandbox>];
    flow close_input(self, process: Live) -> unit ![Command::write<DefaultCommandSandbox>];
    flow stop(self, process: Live) -> ProcessEvent ![Command::stop<DefaultCommandSandbox>];
}

public spec JobRepository {
    flow load(self, id: string) -> Option<ProcessJob> ![Memory, Error<StorageError>];
    flow insert(self, value: ProcessJob) -> unit ![Memory, Error<StorageError>, Error<MemoryConflict>];
    flow save(self, value: ProcessJob) -> unit ![Memory, Error<StorageError>, Error<MemoryConflict>];
    flow list(self, session: string) -> Array<ProcessJob> ![
        Memory,
        Error<StorageError>,
        Error<BudgetExceeded>
    ];
}

public spec OutputArchive {
    flow insert(self, session: string, call: i64, value: ProcessOutput) -> unit ![
        Memory,
        Error<StorageError>,
        Error<MemoryConflict>
    ];
    flow find(self, session: string, event: string) -> Option<ProcessOutput> ![Memory, Error<StorageError>];
}

public spec ArchivedJobCatalog {
    flow archived_job(self, id: string) -> Option<ArchivedProcessJob> ![Memory, Error<StorageError>];
    flow archived_jobs(self, workspace: string) -> Array<ArchivedProcessJob> ![
        Memory,
        Error<StorageError>,
        Error<BudgetExceeded>
    ];
}

public spec ArchivedJobParts {
    flow archived_part(self, job: string, part: usize) -> Option<bytes> ![Memory, Error<StorageError>];
}

public spec ProcessPreviewSink {
    flow write(self, line: string) -> unit ![Console, Error<IOError>];
}

// Session is carried across the outer bootstrap handler explicitly.
public effect ProcessOperations {
    action start(session: string, program: string, arguments: Array<string>) -> ProcessJob;
    action read(session: string, job: string, max_bytes: usize) -> ProcessOutput;
    action write(session: string, job: string, input: string) -> InputResult;
    action close_input(session: string, job: string) -> InputResult;
    action stop(session: string, job: string) -> ProcessOutput;
    action list(session: string) -> Array<ProcessJob>;
    action output(session: string, job: string) -> Array<ProcessOutput>;
    action archived_jobs(session: string) -> Array<ArchivedProcessJob>;
    action archived_output(session: string, job: string, part: usize) -> ArchivedOutput;
}

// Live is held only by the resident owner, never by a model or Memory record.
public spec TerminalControl<Live> {
    flow start(self, size: TerminalSize, program: string, arguments: Array<string>) -> Live
    ![Command::start_pty<DefaultCommandSandbox>, Error<PtyError>];
    flow read(self, terminal: Live, max_bytes: usize) -> TerminalEvent
    ![Command::read_pty<DefaultCommandSandbox>, Error<PtyError>];
    flow write(self, terminal: Live, input: bytes) -> unit
    ![Command::write_pty<DefaultCommandSandbox>, Error<PtyError>];
    flow resize(self, terminal: Live, size: TerminalSize) -> unit
    ![Command::resize_pty<DefaultCommandSandbox>, Error<PtyError>];
    flow stop(self, terminal: Live) -> unit
    ![Command::stop_pty<DefaultCommandSandbox>, Error<PtyError>];
}

public spec TerminalRepository {
    flow insert(self, terminal: TerminalRecord) -> unit ![Memory, Error<StorageError>, Error<MemoryConflict>];
    flow load(self, id: TerminalId) -> TerminalRecord ![Memory, Error<StorageError>];
    flow list(self, workspace: string) -> Array<TerminalRecord> ![
        Memory,
        Error<StorageError>,
        Error<BudgetExceeded>
    ];
    flow head(self, id: TerminalId) -> TerminalHead ![Memory, Error<StorageError>];
    flow save_head(self, id: TerminalId, head: TerminalHead) -> unit ![
        Memory,
        Error<StorageError>,
        Error<MemoryConflict>
    ];
    flow size(self, id: TerminalId) -> TerminalSize ![Memory, Error<StorageError>];
    flow save_size(self, id: TerminalId, size: TerminalSize) -> unit ![
        Memory,
        Error<StorageError>,
        Error<MemoryConflict>
    ];
    flow append(self, id: TerminalId, index: usize, data: bytes) -> unit ![
        Memory,
        Error<StorageError>,
        Error<MemoryConflict>
    ];
    flow chunk(self, id: TerminalId, index: usize) -> bytes ![Memory, Error<StorageError>];
}

public effect TerminalOperations {
    action start(session: string, program: string, arguments: Array<string>, size: TerminalSize) -> TerminalView;
    action read(session: string, id: TerminalId, offset: usize, max_bytes: usize, wait_ms: u128) -> TerminalPage;
    action write(session: string, id: TerminalId, input: string) -> TerminalView;
    action resize(session: string, id: TerminalId, size: TerminalSize) -> TerminalView;
    action stop(session: string, id: TerminalId) -> TerminalView;
    action list(session: string) -> Array<TerminalView>;
}
