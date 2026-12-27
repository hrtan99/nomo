module nomo.application.execution.jobs;

import std.host.sandbox.DefaultCommandSandbox;
import std.memory.{MemoryConflict, StorageError};
import nomo.application.scope.NativeInteraction;
import nomo.application.execution.ports.{TerminalControl, TerminalRepository, TerminalOperations};
import nomo.domain.processes.{
    TerminalId,
    TerminalSize,
    TerminalRecord,
    TerminalHead,
    TerminalState,
    TerminalExit,
    TerminalEvent,
    TerminalView,
    TerminalPage,
    TerminalAvailability,
    terminal_text_end,
    wire_terminal,
    wire_terminal_page
};
import nomo.domain.wire.{value as json_value, fields};
import std.json.JsonValue;
import std.bytes.BytesBuilder;
import std.codec.text.{utf8_decode, Replace};
import std.runtime.time.{monotonic, elapsed, sleep, Duration};
import std.task.{Async, run as task_run, start as task_start};
import std.effects.Clock;
import std.command.PtyError;
import std.resource.ResourceError;
import std.runtime.time.TimeError;
import std.task.scheduler.SchedulerHandle;

import nomo.domain.processes.{ProcessOperation, ProcessWire, JobPhase, JobEventKind};
import nomo.domain.attempts.AttemptKind;
import nomo.application.conversation.ports.{ConversationReader, ConversationWriter, ResultPublication};
import nomo.application.execution.attempts.{begin, complete_attempt, dispatching, returned};
import nomo.application.execution.ports.{
    ArchivedJobCatalog,
    ArchivedJobParts,
    AttemptRepository,
    JobRepository,
    OutputArchive,
    ProcessControl,
    LiveJobs,
    ProcessOperations,
    ProcessPreviewSink
};
import nomo.domain.attempts.ExecutionAttempt;
import nomo.domain.processes.{
    ArchivedProcessJob,
    ArchivedOutput,
    InputResult,
    ProcessJob,
    ProcessOutput,
    JobRequest,
    ProcessEvent,
    ReadRequest,
    StartRequest,
    WriteRequest,
    observed,
    recorded_phase
};
import nomo.domain.wire.encode;
import std.bytes.from_array;
import std.codec.text.utf8_encode;
import std.io.IOError;
import std.text.from_i64;

public flow bindings<
    H ~ ConversationReader + ConversationWriter + ResultPublication,
    A ~ AttemptRepository,
    J ~ JobRepository + ArchivedJobCatalog
        + ArchivedJobParts,
    O ~ ProcessPreviewSink,
    Live,
    C ~ ProcessControl<Live>,
    L ~ LiveJobs<Live>,
    R ~ OutputArchive
>(history: H, attempts: A, control: C, jobs: J, archive: R, preview: O, active: L) -> ![
    ProcessOperations => NativeInteraction,
    Memory,
    Console,
    Command::start<DefaultCommandSandbox>,
    Command::read<DefaultCommandSandbox>,
    Command::write<DefaultCommandSandbox>,
    Command::stop<DefaultCommandSandbox>,
    Error<StorageError>,
    Error<MemoryConflict>,
    Error<IOError>,
    Error<BudgetExceeded>
] ![] {
    return handler {
        ProcessOperations::start(session, program, arguments) => {
            start(control, active, jobs, preview, attempts, history, history, history,
                session, (perform NativeInteraction::access()).resolve(program), arguments)
        };
        ProcessOperations::read(session, job, max_bytes) => {
            let result = read(control, active.get(job), jobs, archive, preview, attempts,
                history, history, history, session, job, max_bytes);
            if result.phase == JobEventKind::Exited || result.phase == JobEventKind::Stopped {
                active.forget(job);
            }
            result
        };
        ProcessOperations::write(session, job, input) => write(
            control, active.get(job), jobs, preview, attempts, history, history, history, session, job, input
        );
        ProcessOperations::close_input(session, job) => close_input(
            control, active.get(job), jobs, preview, attempts, history, history, history, session, job
        );
        ProcessOperations::stop(session, job) => {
            let result = stop(control, active.get(job), jobs, archive, preview, attempts,
                history, history, history, session, job);
            if result.phase == JobEventKind::Exited || result.phase == JobEventKind::Stopped {
                active.forget(job);
            }
            result
        };
        ProcessOperations::list(session) => list(jobs, session);
        ProcessOperations::output(session, job) => output(jobs, archive, history, history, session, job);
        ProcessOperations::archived_jobs(session) => archived_jobs(jobs, history, session);
        ProcessOperations::archived_output(session, job, part) => archived_output(
            jobs,
            history,
            session,
            job,
            part
        );
    };
}

flow json<T>(value: T) -> string {
    return match encode(value, "process conversion failed", "process encoding failed") {
        Ok(text) => text,
        Err(error) => abort(error),
    };
}

flow history_text<T>(value: T) -> string {
    return match encode(value, "history conversion failed", "history encoding failed") {
        Ok(text) => text,
        Err(error) => abort(error),
    };
}

flow preview<V ~ ProcessPreviewSink, T ~ ProcessWire>(sink: V, value: T) -> unit {
    sink.write("[PROCESS] " + json(value.wire()));
}

flow owned<J ~ JobRepository>(repository: J, session: string, id: string) -> ProcessJob {
    let value = match repository.load(id) {
        Some(value) => value,
        None() => abort("native job not found"),
    };
    if value.session != session {
        abort("job belongs to another conversation");
    }
    return value;
}

flow prepare<A ~ AttemptRepository, W ~ ConversationWriter, T ~ ProcessWire>(
    attempts: A,
    writer: W,
    session: string,
    label: string,
    request: T
) -> ExecutionAttempt {
    let call = writer.append(session, "tool_call", "command", history_text(request.wire()), -1);
    let attempt = begin(attempts, session, AttemptKind::Command, label, call, call);
    dispatching(attempts, attempt.id);
    return attempt;
}

flow complete<A ~ AttemptRepository, P ~ ResultPublication, H ~ ConversationReader, T ~ ProcessWire>(
    attempts: A,
    publication: P,
    history: H,
    attempt: ExecutionAttempt,
    result: T
) -> unit {
    returned(attempts, publication, attempt.id, "tool", "command", json(result.wire()), attempt.input_event);
    complete_attempt(attempts, publication, history, attempt.id);
}

flow reviewed_job<Live, V ~ ProcessPreviewSink, T ~ ProcessWire>(
    process: Option<Live>, sink: V, request: T
) -> Option<Live> {
    if process == None() {
        sink.write("[PROCESS] Job is no longer attached. Saved output remains available via /job-output.");
        return None();
    }
    preview(sink, request);
    if perform NativeInteraction::begin("Job " + json(request.wire())) { return process; }
    perform NativeInteraction::end();
    return None();
}

flow declined_output(job: string, call: i64, attached: bool) -> ProcessOutput {
    return ProcessOutput { job, call, phase = JobEventKind::Declined, exit_code = None(),
        stdout = "", stderr = if attached { "Operation declined." } else { "Job is no longer attached. Inspect saved job output." }, stdout_bytes = "".utf8, stderr_bytes = "".utf8 };
}

flow event<J ~ JobRepository, O ~ OutputArchive>(
    jobs: J,
    archive: O,
    job: ProcessJob,
    call: i64,
    value: ProcessEvent
) -> ProcessOutput {
    let result = observed(job.id, call, value);
    archive.insert(job.session, call, result);
    jobs.save(job {
        phase = recorded_phase(job.phase, result.phase)
    });
    return result;
}

public flow start<
    Live,
    C ~ ProcessControl<Live>,
    L ~ LiveJobs<Live>,
    J ~ JobRepository,
    V ~ ProcessPreviewSink,
    A ~ AttemptRepository,
    W ~ ConversationWriter,
    P ~ ResultPublication,
    H ~ ConversationReader
>(
    control: C,
    active: L,
    jobs: J,
    preview_sink: V,
    attempts: A,
    writer: W,
    publication: P,
    history: H,
    session: string,
    program: string,
    arguments: Array<string>
) -> ProcessJob
![
    NativeInteraction,
    Memory,
    Console,
    Command::start<DefaultCommandSandbox>,
    Error<StorageError>,
    Error<MemoryConflict>,
    Error<IOError>,
    Error<BudgetExceeded>
] {
    let request = StartRequest {
        operation = ProcessOperation::Start,
        program,
        arguments
    };
    let attempt = prepare(attempts, writer, session, "start_job", request);
    let job = ProcessJob {
        id = attempt.session + "-job-"
            + from_i64(attempt.input_event),
        session = attempt.session,
        program,
        arguments,
        handle = "",
        phase = JobPhase::Starting
    };
    if !(perform NativeInteraction::access()).permits(program, arguments) {
        nomo.application.execution.commands.blocked(attempts, publication, history, attempt, "command", program);
        return job { phase = JobPhase::Declined };
    }
    let root = control.root();
    preview(preview_sink, request);
    if !perform NativeInteraction::begin("Start job " + json(request.wire())) {
        perform NativeInteraction::end();
        let declined = job { phase = JobPhase::Declined };
        complete(attempts, publication, history, attempt, declined);
        return declined;
    }
    jobs.insert(job);
    let process = control.start(root, program, arguments);
    perform NativeInteraction::end();
    active.remember(job.id, process);
    let result = job { phase = JobPhase::Started, handle = control.reference(process) };
    jobs.save(result);
    complete(attempts, publication, history, attempt, result);
    return result;
}

public flow read<
    Live,
    C ~ ProcessControl<Live>,
    J ~ JobRepository,
    O ~ OutputArchive,
    V ~ ProcessPreviewSink,
    A ~ AttemptRepository,
    W ~ ConversationWriter,
    P ~ ResultPublication,
    H ~ ConversationReader
>(
    control: C,
    live: Option<Live>,
    jobs: J,
    archive: O,
    preview_sink: V,
    attempts: A,
    writer: W,
    publication: P,
    history: H,
    session: string,
    job: string,
    max_bytes: usize
) -> ProcessOutput
![
    NativeInteraction,
    Memory,
    Console,
    Command::read<DefaultCommandSandbox>,
    Error<StorageError>,
    Error<MemoryConflict>,
    Error<IOError>,
    Error<BudgetExceeded>
] {
    let selected = owned(jobs, session, job);
    let request = ReadRequest {
        operation = ProcessOperation::Read,
        job,
        handle = selected.handle,
        max_bytes
    };
    let attempt = prepare(attempts, writer, session, "read_job", request);
    let process = match reviewed_job(live, preview_sink, request) {
        Some(process) => process,
        None() => {
            let declined = declined_output(job, attempt.input_event, live != None());
            complete(attempts, publication, history, attempt, declined);
            return declined;
        },
    };
    let observed = control.read(process, max_bytes);
    perform NativeInteraction::end();
    let result = event(jobs, archive, selected, attempt.input_event, observed);
    complete(attempts, publication, history, attempt, result);
    return result;
}

public flow write<
    Live,
    C ~ ProcessControl<Live>,
    J ~ JobRepository,
    V ~ ProcessPreviewSink,
    A ~ AttemptRepository,
    W ~ ConversationWriter,
    P ~ ResultPublication,
    H ~ ConversationReader
>(
    control: C,
    live: Option<Live>,
    jobs: J,
    preview_sink: V,
    attempts: A,
    writer: W,
    publication: P,
    history: H,
    session: string,
    job: string,
    input: string
) -> InputResult
![
    NativeInteraction,
    Memory,
    Console,
    Command::write<DefaultCommandSandbox>,
    Error<StorageError>,
    Error<MemoryConflict>,
    Error<IOError>,
    Error<BudgetExceeded>
] {
    let selected = owned(jobs, session, job);
    let request = WriteRequest {
        operation = ProcessOperation::Write,
        job,
        handle = selected.handle,
        input
    };
    let attempt = prepare(attempts, writer, session, "write_job", request);
    let process = match reviewed_job(live, preview_sink, request) {
        Some(process) => process,
        None() => {
            let declined = InputResult { job, operation = ProcessOperation::Declined };
            complete(attempts, publication, history, attempt, declined);
            return declined;
        },
    };
    control.write(process, utf8_encode(input));
    perform NativeInteraction::end();
    let result = InputResult {
        job,
        operation = ProcessOperation::Write
    };
    complete(attempts, publication, history, attempt, result);
    return result;
}

public flow close_input<
    Live,
    C ~ ProcessControl<Live>,
    J ~ JobRepository,
    V ~ ProcessPreviewSink,
    A ~ AttemptRepository,
    W ~ ConversationWriter,
    P ~ ResultPublication,
    H ~ ConversationReader
>(
    control: C,
    live: Option<Live>,
    jobs: J,
    preview_sink: V,
    attempts: A,
    writer: W,
    publication: P,
    history: H,
    session: string,
    job: string
) -> InputResult
![
    NativeInteraction,
    Memory,
    Console,
    Command::write<DefaultCommandSandbox>,
    Error<StorageError>,
    Error<MemoryConflict>,
    Error<IOError>,
    Error<BudgetExceeded>
] {
    let selected = owned(jobs, session, job);
    let request = JobRequest {
        operation = ProcessOperation::CloseStdin,
        job,
        handle = selected.handle
    };
    let attempt = prepare(attempts, writer, session, "close_job_input", request);
    let process = match reviewed_job(live, preview_sink, request) {
        Some(process) => process,
        None() => {
            let declined = InputResult { job, operation = ProcessOperation::Declined };
            complete(attempts, publication, history, attempt, declined);
            return declined;
        },
    };
    control.close_input(process);
    perform NativeInteraction::end();
    let result = InputResult {
        job,
        operation = ProcessOperation::CloseStdin
    };
    complete(attempts, publication, history, attempt, result);
    return result;
}

public flow stop<
    Live,
    C ~ ProcessControl<Live>,
    J ~ JobRepository,
    O ~ OutputArchive,
    V ~ ProcessPreviewSink,
    A ~ AttemptRepository,
    W ~ ConversationWriter,
    P ~ ResultPublication,
    H ~ ConversationReader
>(
    control: C,
    live: Option<Live>,
    jobs: J,
    archive: O,
    preview_sink: V,
    attempts: A,
    writer: W,
    publication: P,
    history: H,
    session: string,
    job: string
) -> ProcessOutput
![
    NativeInteraction,
    Memory,
    Console,
    Command::stop<DefaultCommandSandbox>,
    Error<StorageError>,
    Error<MemoryConflict>,
    Error<IOError>,
    Error<BudgetExceeded>
] {
    let selected = owned(jobs, session, job);
    let request = JobRequest {
        operation = ProcessOperation::Stop,
        job,
        handle = selected.handle
    };
    let attempt = prepare(attempts, writer, session, "stop_job", request);
    let process = match reviewed_job(live, preview_sink, request) {
        Some(process) => process,
        None() => {
            let declined = declined_output(job, attempt.input_event, live != None());
            complete(attempts, publication, history, attempt, declined);
            return declined;
        },
    };
    let observed = control.stop(process);
    perform NativeInteraction::end();
    let result = event(jobs, archive, selected, attempt.input_event, observed);
    complete(attempts, publication, history, attempt, result);
    return result;
}

public flow list<J ~ JobRepository>(jobs: J, session: string) -> Array<ProcessJob> ![
    Memory,
    Error<StorageError>,
    Error<BudgetExceeded>
] {
    return jobs.list(session);
}

public flow archived_jobs<J ~ ArchivedJobCatalog, H ~ ConversationReader>(
    jobs: J,
    history: H,
    session: string
) -> Array<ArchivedProcessJob>
![Memory, Error<StorageError>, Error<BudgetExceeded>] {
    return jobs.archived_jobs(history.load(session).workspace);
}

public flow archived_output<
    J ~ ArchivedJobCatalog
        + ArchivedJobParts,
    H ~ ConversationReader
>(jobs: J, history: H, session: string, id: string, part: usize) -> ArchivedOutput
![Memory, Error<StorageError>] {
    let job = match jobs.archived_job(id) {
        Some(value) => value,
        None() => abort("archived project job not found"),
    };
    if job.workspace != history.load(session).workspace {
        abort("archived job belongs to another project");
    }
    if part >= job.parts {
        return ArchivedOutput {
            job = id,
            part,
            next_part = None(),
            total_bytes = job.output_bytes,
            data = from_array([])
        };
    }
    let data = match jobs.archived_part(id, part) {
        Some(value) => value,
        None() => abort("archived job output part is missing"),
    };
    return ArchivedOutput {
        job = id,
        part,
        next_part = if part + 1 < job.parts {
            Some(part + 1)
        } else {
            None()
        },
        total_bytes = job.output_bytes,
        data
    };
}

public flow output<J ~ JobRepository, O ~ OutputArchive, W ~ ConversationWriter, H ~ ConversationReader>(
    jobs: J,
    archive: O,
    writer: W,
    history: H,
    session: string,
    job: string
) -> Array<ProcessOutput>
![Memory, Error<StorageError>, Error<MemoryConflict>, Error<BudgetExceeded>] {
    let selected = owned(jobs, session, job);
    let call = writer.append(session, "observation_call", "job_output", history_text(job), -1);
    var result: Array<ProcessOutput> = [];
    for item in history.messages(selected.session, 0) {
        if item.role != "tool_call" || item.name != "command" {
            continue;
        }
        match archive.find(selected.session, item.id) {
            Some(value) => {
                if value.job == job {
                    result = result.push(value);
                }
            },
            None() => (),
        }
    }
    writer.append(session, "tool", "job_output", history_text(result), call);
    return result;
}

public flow terminal_view<Live, R ~ TerminalRepository>(
    repository: R,
    active: Array<LiveTerminal<Live>>,
    terminal: TerminalRecord
) -> TerminalView ![Memory, Error<StorageError>] {
    let head = repository.head(terminal.id);
    let availability = if head.state.running() && active.iter().any(entry => entry.id == terminal.id.value) {
        TerminalAvailability::Live
    } else {
        TerminalAvailability::Unavailable
    };
    return TerminalView {
        terminal,
        head,
        size = repository.size(terminal.id),
        availability
    };
}

public flow terminal_owned<R ~ TerminalRepository, H ~ ConversationReader>(
    repository: R,
    history: H,
    session: string,
    id: TerminalId
) -> TerminalRecord ![Memory, Error<StorageError>] {
    let terminal = repository.load(id);
    if terminal.workspace != history.load(session).workspace {
        abort("terminal belongs to another project");
    }
    return terminal;
}

public flow terminal_live<Live>(active: Array<LiveTerminal<Live>>, id: TerminalId) -> Live ![] {
    for entry in active {
        if entry.id == id.value {
            return entry.process;
        }
    }
    abort("terminal live capability unavailable in this Host; archived output is readable; no reconnect or restart performed");
}

public flow terminal_list<Live, R ~ TerminalRepository>(
    repository: R,
    active: Array<LiveTerminal<Live>>,
    workspace: string
) -> Array<TerminalView> ![Memory, Error<StorageError>, Error<BudgetExceeded>] {
    return repository.list(workspace).iter().map_collect(record => terminal_view(repository, active, record));
}

// The collector is the only code which reads the native cursor.
public flow terminal_collect<Live, C ~ TerminalControl<Live>, R ~ TerminalRepository>(
    control: C,
    repository: R,
    id: TerminalId,
    process: Live
) -> unit ![
    Memory,
    Command::read_pty<DefaultCommandSandbox>,
    Error<StorageError>,
    Error<MemoryConflict>,
    Error<BudgetExceeded>
] {
    while true {
        let event = control.read(process, 65536)?;
        let head = repository.head(id);
        match event {
            Err(_) => {
                repository.save_head(id, head {
                    state = TerminalState::Interrupted
                });
                return;
            },
            Ok(TerminalEvent::Output(data)) => {
                repository.append(id, head.chunks, data);
                repository.save_head(
                    id,
                    head {
                        chunks = head.chunks + 1,
                        total_bytes = head.total_bytes + data.length
                    }
                );
            },
            Ok(TerminalEvent::Exited(exit)) => {
                repository.save_head(id, head {
                    state = TerminalState::Exited(exit)
                });
                return;
            },
            Ok(TerminalEvent::Stopped) => {
                repository.save_head(id, head {
                    state = TerminalState::Stopped
                });
                return;
            }
        }
    }
}

public flow terminal_page<R ~ TerminalRepository>(
    repository: R,
    terminal: TerminalView,
    offset: usize,
    maximum: usize
) -> TerminalPage ![Memory, Error<StorageError>, Error<IndexError>] {
    if maximum < 4 {
        abort("terminal max_bytes must be at least 4 to preserve UTF-8 page boundaries");
    }
    if offset >= terminal.head.total_bytes {
        return TerminalPage { terminal, offset, next_offset = offset, data = "".utf8, text = "" };
    }
    var data = BytesBuilder::new();
    var position: usize = 0;
    var index: usize = 0;
    while index < terminal.head.chunks && data.len_bytes() < maximum {
        let part = repository.chunk(terminal.terminal.id, index);
        if position + part.length > offset {
            let start = if offset > position {
                offset - position
            } else {
                0
            };
            let remaining = maximum - data.len_bytes();
            let end = if part.length - start > remaining {
                start + remaining
            } else {
                part.length
            };
            data.append(part[start, end));
        }
        position = position + part.length;
        index = index + 1;
    }
    let complete = data.build();
    let end = terminal_text_end(
        complete,
        !terminal.head.state.running() && offset + complete.length >= terminal.head.total_bytes
    );
    let selected = complete[0, end);
    let text = match utf8_decode(selected, Replace) {
        Ok(value) => value,
        Err(_) => abort("terminal display conversion failed")
    };
    return TerminalPage {
        terminal,
        offset,
        next_offset = offset + selected.length,
        data = selected,
        text
    };
}

public flow terminal_read<
    Live,
    R ~ TerminalRepository,
    H ~ ConversationReader
        + ConversationWriter
>(
    repository: R,
    history: H,
    active: Array<LiveTerminal<Live>>,
    session: string,
    id: TerminalId,
    offset: usize,
    maximum: usize,
    wait_ms: u128
) -> TerminalPage ![
    Memory,
    Clock,
    Error<TimeError>,
    Error<StorageError>,
    Error<MemoryConflict>,
    Error<IndexError>,
    Error<BudgetExceeded>
] {
    let record = terminal_owned(repository, history, session, id);
    let started = monotonic();
    var view = terminal_view(repository, active, record);
    var result = terminal_page(repository, view, offset, maximum);
    while result.data.length == 0 && view.head.state.running()
        && view.availability == TerminalAvailability::Live
        && elapsed(started).as_millis() < wait_ms {
        sleep(Duration::from_millis(10));
        let head = repository.head(id);
        if head != view.head {
            view = view { head, availability = if head.state.running() { TerminalAvailability::Live } else { TerminalAvailability::Unavailable } };
            result = terminal_page(repository, view, offset, maximum);
        }
    }
    let call = history.append(session, "observation_call", "terminal_output", id.value, -1);
    history.append(session, "tool", "terminal_output", json(wire_terminal_page(result)), call);
    return result;
}

public flow terminal_prepare<A ~ AttemptRepository, W ~ ConversationWriter, O ~ ProcessPreviewSink>(
    attempts: A,
    writer: W,
    preview: O,
    session: string,
    label: string,
    payload: JsonValue
) -> ExecutionAttempt ![
    Memory,
    Console,
    Error<StorageError>,
    Error<MemoryConflict>,
    Error<IOError>,
    Error<BudgetExceeded>
] {
    let text = json(payload);
    preview.write("[TERMINAL] " + text);
    let call = writer.append(session, "tool_call", "command", text, -1);
    let attempt = begin(attempts, session, AttemptKind::Command, label, call, call);
    dispatching(attempts, attempt.id);
    return attempt;
}

public flow terminal_complete<
    A ~ AttemptRepository,
    H ~ ConversationReader
        + ResultPublication
>(attempts: A, history: H, attempt: ExecutionAttempt, result: TerminalView) -> unit ![
    Memory,
    Error<StorageError>,
    Error<MemoryConflict>,
    Error<BudgetExceeded>
] {
    returned(
        attempts,
        history,
        attempt.id,
        "tool",
        "terminal",
        json(wire_terminal(result)),
        attempt.input_event
    );
    complete_attempt(attempts, history, history, attempt.id);
}

// Association is transient and stays inside the resident owner.
public type LiveTerminal<Live> = {
    id: string,
    process: Live
};

public type TerminalOwnerClosed = {
    status: i32,
    terminals: Array<TerminalId>
};

// Called after the Task cancellation barrier, so no collector can overwrite it.
public flow terminal_owner_closed<R ~ TerminalRepository>(repository: R, terminals: Array<TerminalId>) -> unit
![Memory, Error<StorageError>, Error<MemoryConflict>] {
    for id in terminals {
        let head = repository.head(id);
        if head.state.running() {
            repository.save_head(id, head {
                state = TerminalState::Interrupted
            });
        }
    }
}
