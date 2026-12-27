module nomo.adapters.process.jobs;

import std.host.sandbox.DefaultCommandSandbox;
import nomo.application.execution.ports.{TerminalRepository, AttemptRepository, ProcessPreviewSink};
import nomo.application.conversation.ports.{ConversationReader, ConversationWriter, ResultPublication};
import nomo.application.execution.jobs.{
    LiveTerminal,
    terminal_view,
    terminal_owned,
    terminal_live,
    terminal_list,
    terminal_collect,
    terminal_read,
    terminal_prepare,
    terminal_complete,
    terminal_owner_closed,
    TerminalOwnerClosed
};
import nomo.domain.processes.{TerminalRecord, TerminalHead, TerminalState, wire_terminal};
import nomo.domain.wire.{fields, value as json_value};
import std.task.{Async, run as task_run, start as task_start};
import std.task.scheduler.SchedulerHandle;
import std.effects.Clock;
import std.resource.ResourceError;
import std.runtime.time.{sleep, Duration, TimeError};
import std.io.IOError;
import std.codec.text.utf8_encode;
import std.text.from_i64;

import nomo.application.execution.ports.{TerminalControl, TerminalOperations};
import nomo.domain.processes.{TerminalId, TerminalSize, TerminalEvent, TerminalExit, TerminalView, TerminalPage};
import std.command.{PtyHandle, PtySize, PtyEvent, ExitStatus, PtyError, start_pty};

import nomo.application.execution.ports.{LiveJobs, ProcessControl, ProcessOperations};
import nomo.application.resources.ProjectRoot;
import nomo.application.scope.SessionContext;
import nomo.domain.processes.{ArchivedProcessJob, ArchivedOutput, InputResult, ProcessJob, ProcessOutput, ProcessEvent};
import std.fs.{WorkspacePath, path};
import std.host.command.{Command as command_Command, CommandEvent, CommandHandle, start};

/// Start an allowlisted background process in the project after native approval. The handle belongs to this live Etas Host; persistence of metadata does not keep the Host alive.
public tool start_job(program: string, arguments: Array<string>) -> JobToolRecord

![SessionContext::current, ProcessOperations] {
    let session = perform SessionContext::current();
    return job_tool_record(perform ProcessOperations::start(session, program, arguments));
}

/// Read the next native output event. This waits for output or termination; max_bytes is the per-stream bound. Original bytes accompany the display text and remain in history.
public tool read_job(job: string, max_bytes: usize) -> JobOutputToolRecord

![SessionContext::current, ProcessOperations] {
    let session = perform SessionContext::current();
    return output_tool_record(perform ProcessOperations::read(session, job, max_bytes));
}

/// Write the exact input bytes after a separate native approval. No newline is added.
public tool write_job(job: string, input: string) -> InputToolResult

![SessionContext::current, ProcessOperations] {
    let session = perform SessionContext::current();
    return input_tool_result(perform ProcessOperations::write(session, job, input));
}

/// Close this job's stdin after native approval, allowing programs waiting for EOF to finish.
public tool close_job_input(job: string) -> InputToolResult

![SessionContext::current, ProcessOperations] {
    let session = perform SessionContext::current();
    return input_tool_result(perform ProcessOperations::close_input(session, job));
}

/// Stop an owned background process after fresh native approval and return its actual terminal event.
public tool stop_job(job: string) -> JobOutputToolRecord

![SessionContext::current, ProcessOperations] {
    let session = perform SessionContext::current();
    return output_tool_record(perform ProcessOperations::stop(session, job));
}

/// List this conversation's saved metadata; phases do not establish current liveness.
public tool list_jobs() -> Array<JobToolRecord>

![SessionContext::current, ProcessOperations] {
    let session = perform SessionContext::current();
    return job_tool_records(perform ProcessOperations::list(session));
}

/// Read all complete saved output events for this job without consuming Host output or replaying a process operation. This archive remains readable after restart.
public tool job_output(job: string) -> Array<JobOutputToolRecord>

![SessionContext::current, ProcessOperations] {
    let session = perform SessionContext::current();
    return output_tool_records(perform ProcessOperations::output(session, job));
}

/// List old project jobs retained by migration. Workspace ownership and saved phases are historical; these records contain no native process handle.
public tool archived_jobs() -> Array<ArchivedJobToolRecord>

![SessionContext::current, ProcessOperations] {
    return archived_tool_records(perform ProcessOperations::archived_jobs(perform SessionContext::current()));
}

/// Read one retained raw output part from an old project job. next_part identifies the next part, if any; no process is polled or restarted.
public tool archived_job_output(job: string, part: usize = 0) -> ArchivedOutput
![SessionContext::current, ProcessOperations] {
    return perform ProcessOperations::archived_output(perform SessionContext::current(), job, part);
}

flow observed(value: CommandEvent) -> ProcessEvent {
    return match value {
        CommandEvent::Output(stdout, stderr) => ProcessEvent::Output(stdout, stderr),
        CommandEvent::Exited(code, stdout, stderr) => ProcessEvent::Exited(code, stdout, stderr),
        CommandEvent::Stopped(stdout, stderr) => ProcessEvent::Stopped(stdout, stderr)
    };
}

public agent HostJobs = { private processes: Map<string, CommandHandle> };

public flow host_jobs() -> HostJobs = HostJobs { processes = Map::new() };

impl HostJobs ~ LiveJobs<CommandHandle> {
    flow remember(var self, id: string, process: CommandHandle) -> unit ![] {
        self.processes = self.processes.insert(id, process);
    }

    flow get(self, id: string) -> Option<CommandHandle> ![] = self.processes.get(id);

    flow forget(var self, id: string) -> unit ![] {
        self.processes = self.processes.remove(id);
    }
}

public type HostProcessControl = {};

impl HostProcessControl ~ ProcessControl<CommandHandle> {
    flow root(self) -> WorkspacePath<ProjectRoot> ![] {
        return match path<ProjectRoot>(".") {
            Ok(value) => value,
            Err(_) => abort("project root is unavailable"),
        };
    }

    flow start(self, root: WorkspacePath<ProjectRoot>, program: string, arguments: Array<string>) -> CommandHandle ![Command::start<DefaultCommandSandbox>] {
        return start(command_Command::new(program, arguments).with_cwd(root), DefaultCommandSandbox);
    }

    flow reference(self, process: CommandHandle) -> string ![] = process.id();

    flow read(self, process: CommandHandle, max_bytes: usize) -> ProcessEvent ![Command::read<DefaultCommandSandbox>] {
        return observed(process.read(max_bytes));
    }

    flow write(self, process: CommandHandle, input: bytes) -> unit ![Command::write<DefaultCommandSandbox>] {
        process.write(input);
    }

    flow close_input(self, process: CommandHandle) -> unit ![Command::write<DefaultCommandSandbox>] {
        process.close_stdin();
    }

    flow stop(self, process: CommandHandle) -> ProcessEvent ![Command::stop<DefaultCommandSandbox>] {
        return observed(process.stop());
    }
}

public type JobToolRecord = {
    id: string,
    session: string,
    program: string,
    arguments: Array<string>,
    handle: string,
    phase: string
};
public type JobOutputToolRecord = {
    job: string,
    call: i64,
    phase: string,
    exit_code: Option<i32>,
    stdout: string,
    stderr: string,
    stdout_bytes: bytes,
    stderr_bytes: bytes
};
public type ArchivedJobToolRecord = {
    id: string,
    workspace: string,
    arguments: Array<string>,
    phase: string,
    exit_code: Option<i32>,
    output_bytes: usize,
    parts: usize,
    original: string
};
public type InputToolResult = {
    job: string,
    operation: string,
    status: string
};
flow job_tool_record(value: ProcessJob) -> JobToolRecord ![] {
    return JobToolRecord {
        id = value.id,
        session = value.session,
        program = value.program,
        arguments = value.arguments,
        handle = value.handle,
        phase = value.phase.wire()
    };
}

flow output_tool_record(value: ProcessOutput) -> JobOutputToolRecord ![] {
    return JobOutputToolRecord {
        job = value.job,
        call = value.call,
        phase = value.phase.wire(),
        exit_code = value.exit_code,
        stdout = value.stdout,
        stderr = value.stderr,
        stdout_bytes = value.stdout_bytes,
        stderr_bytes = value.stderr_bytes
    };
}

flow archived_tool_record(value: ArchivedProcessJob) -> ArchivedJobToolRecord ![] {
    return ArchivedJobToolRecord {
        id = value.id,
        workspace = value.workspace,
        arguments = value.arguments,
        phase = value.phase.wire(),
        exit_code = value.exit_code,
        output_bytes = value.output_bytes,
        parts = value.parts,
        original = value.original
    };
}

flow input_tool_result(value: InputResult) -> InputToolResult ![] {
    return InputToolResult {
        job = value.job,
        operation = value.operation.wire(),
        status = "completed"
    };
}

flow job_tool_records(values: Array<ProcessJob>) -> Array<JobToolRecord> ![] {
    return values.iter().map(value => job_tool_record(value)).collect();
}

flow output_tool_records(values: Array<ProcessOutput>) -> Array<JobOutputToolRecord> ![] {
    return values.iter().map(value => output_tool_record(value)).collect();
}

flow archived_tool_records(values: Array<ArchivedProcessJob>) -> Array<ArchivedJobToolRecord> ![] {
    return values.iter().map(value => archived_tool_record(value)).collect();
}

public type HostTerminalControl = {};
impl HostTerminalControl ~ TerminalControl<PtyHandle> {
    flow start(self, size: TerminalSize, program: string, arguments: Array<string>) -> PtyHandle ![
        Command::start_pty<DefaultCommandSandbox>,
        Error<PtyError>
    ] {
        let root = match path<ProjectRoot>(".") {
            Ok(value) => value,
            Err(_) => abort("project root is unavailable")
        };
        return start_pty(
            command_Command::new(program, arguments).with_cwd(root),
            DefaultCommandSandbox,
            PtySize {
                cols = size.cols,
                rows = size.rows
            }
        );
    }

    flow read(self, terminal: PtyHandle, max_bytes: usize) -> TerminalEvent ![
        Command::read_pty<DefaultCommandSandbox>,
        Error<PtyError>
    ] {
        return match terminal.read(max_bytes) {
            PtyEvent::Output(data) => TerminalEvent::Output(data),
            PtyEvent::Exited(ExitStatus::Code(code)) => TerminalEvent::Exited(TerminalExit::Code(code)),
            PtyEvent::Exited(ExitStatus::Signal(signal)) => TerminalEvent::Exited(TerminalExit::Signal(signal)),
            PtyEvent::Stopped => TerminalEvent::Stopped
        };
    }

    flow write(self, terminal: PtyHandle, input: bytes) -> unit ![
        Command::write_pty<DefaultCommandSandbox>,
        Error<PtyError>
    ] {
        terminal.write(input);
    }

    flow resize(self, terminal: PtyHandle, size: TerminalSize) -> unit ![
        Command::resize_pty<DefaultCommandSandbox>,
        Error<PtyError>
    ] {
        terminal.resize(PtySize {
            cols = size.cols,
            rows = size.rows
        });
    }

    flow stop(self, terminal: PtyHandle) -> unit ![Command::stop_pty<DefaultCommandSandbox>, Error<PtyError>] {
        terminal.stop();
    }
}

// Tool protocol data carries no SDK handle and no separate stderr channel.
public type TerminalExitRecord = {
    kind: string,
    value: i32
};
public type TerminalToolRecord = {
    id: string,
    program: string,
    arguments: Array<string>,
    size: TerminalSize,
    state: string,
    exit: Option<TerminalExitRecord>,
    availability: string,
    total_bytes: usize
};
public type TerminalText = {
    terminal: TerminalToolRecord,
    offset: usize,
    next_offset: usize,
    text: string,
    bytes: usize
};
public flow terminal_tool_record(value: TerminalView) -> TerminalToolRecord ![] {
    return TerminalToolRecord {
        id = value.terminal.id.value,
        program = value.terminal.program,
        arguments = value.terminal.arguments,
        size = value.size,
        state = value.head.state.wire(),
        exit = value.head.state.exit().map(
            exit => match exit {
                TerminalExit::Code(code) => TerminalExitRecord {
                    kind = "code",
                    value = code
                },
                TerminalExit::Signal(signal) => TerminalExitRecord {
                    kind = "signal",
                    value = signal
                }
            }
        ),
        availability = value.availability.wire(),
        total_bytes = value.head.total_bytes
    };
}

public flow terminal_tool_text(value: TerminalPage) -> TerminalText ![] {
    return TerminalText {
        terminal = terminal_tool_record(value.terminal),
        offset = value.offset,
        next_offset = value.next_offset,
        text = value.text,
        bytes = value.data.length
    };
}

/// Start an approved managed PTY in the selected project. Output is one merged terminal stream. The resident Host retains its live capability; saved metadata cannot reconnect it after Host destruction.
public tool start_terminal(program: string, arguments: Array<string>, cols: usize = 80, rows: usize = 24) -> TerminalToolRecord
![
    SessionContext::current,
    TerminalOperations::start,
    TerminalOperations::read,
    TerminalOperations::write,
    TerminalOperations::resize,
    TerminalOperations::stop,
    TerminalOperations::list
] {
    return terminal_tool_record(
        perform TerminalOperations::start(
            perform SessionContext::current(),
            program,
            arguments,
            TerminalSize {
                cols,
                rows
            }
        )
    );
}

/// Read an independent page of the archived merged output; next_offset is a UTF-8 boundary. The sole native collector continues during model/user waits. wait_ms bounds waiting for new data; no terminal input is generated.
public tool read_terminal(terminal: string, offset: usize = 0, max_bytes: usize = 65536, wait_ms: u128 = 1000) -> TerminalText
![
    SessionContext::current,
    TerminalOperations::start,
    TerminalOperations::read,
    TerminalOperations::write,
    TerminalOperations::resize,
    TerminalOperations::stop,
    TerminalOperations::list
] {
    return terminal_tool_text(
        perform TerminalOperations::read(
            perform SessionContext::current(),
            TerminalId {
                value = terminal
            },
            offset,
            max_bytes,
            wait_ms
        )
    );
}

/// Submit exact UTF-8 terminal input after native approval; no newline is added. A control byte is explicit terminal input, not Nomo approval or a guaranteed pipe-style EOF.
public tool write_terminal(terminal: string, input: string) -> TerminalToolRecord
![
    SessionContext::current,
    TerminalOperations::start,
    TerminalOperations::read,
    TerminalOperations::write,
    TerminalOperations::resize,
    TerminalOperations::stop,
    TerminalOperations::list
] {
    return terminal_tool_record(
        perform TerminalOperations::write(
            perform SessionContext::current(),
            TerminalId {
                value = terminal
            },
            input
        )
    );
}

/// Resize this Host's terminal after native approval.
public tool resize_terminal(terminal: string, cols: usize, rows: usize) -> TerminalToolRecord
![
    SessionContext::current,
    TerminalOperations::start,
    TerminalOperations::read,
    TerminalOperations::write,
    TerminalOperations::resize,
    TerminalOperations::stop,
    TerminalOperations::list
] {
    return terminal_tool_record(
        perform TerminalOperations::resize(
            perform SessionContext::current(),
            TerminalId {
                value = terminal
            },
            TerminalSize {
                cols,
                rows
            }
        )
    );
}

/// Stop the live terminal after approval. The collector drains remaining merged bytes before publishing the actual stopped or Code/Signal exit observation.
public tool stop_terminal(terminal: string) -> TerminalToolRecord
![
    SessionContext::current,
    TerminalOperations::start,
    TerminalOperations::read,
    TerminalOperations::write,
    TerminalOperations::resize,
    TerminalOperations::stop,
    TerminalOperations::list
] {
    return terminal_tool_record(
        perform TerminalOperations::stop(perform SessionContext::current(), TerminalId {
            value = terminal
        })
    );
}

/// List project terminal descriptors and actual live-capability availability. Unavailable historical terminals are not restarted or reconnected.
public tool list_terminals() -> Array<TerminalToolRecord>
![
    SessionContext::current,
    TerminalOperations::start,
    TerminalOperations::read,
    TerminalOperations::write,
    TerminalOperations::resize,
    TerminalOperations::stop,
    TerminalOperations::list
] {
    return (perform TerminalOperations::list(perform SessionContext::current())).iter().map(value => terminal_tool_record(value)).collect();
}
