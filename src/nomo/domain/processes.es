module nomo.domain.processes;

import nomo.domain.wire.{value as json_value, fields};
import std.json.JsonValue;
import std.codec.text.{Replace, utf8_decode};

// Old project jobs have a workspace owner and a last saved observation, not a
// conversation owner or a reconnectable native process capability.
public type ArchivedProcessJob = {
    id: string,
    workspace: string,
    arguments: Array<string>,
    phase: ArchivedJobPhase,
    exit_code: Option<i32>,
    output_bytes: usize,
    parts: usize,
    original: string
};

// Old project jobs have a workspace owner and a last saved observation, not a
// conversation owner or a reconnectable native process capability.
public type ArchivedOutput = {
    job: string,
    part: usize,
    next_part: Option<usize>,
    total_bytes: usize,
    data: bytes
};

public type StartRequest = {
    operation: ProcessOperation,
    program: string,
    arguments: Array<string>
};

public type JobRequest = {
    operation: ProcessOperation,
    job: string,
    handle: string
};

public type ReadRequest = {
    operation: ProcessOperation,
    job: string,
    handle: string,
    max_bytes: usize
};

public type WriteRequest = {
    operation: ProcessOperation,
    job: string,
    handle: string,
    input: string
};

public type InputResult = {
    job: string,
    operation: ProcessOperation
};

public enum ProcessEvent {
    Output(bytes, bytes),
    Exited(i32, bytes, bytes),
    Stopped(bytes, bytes)
}

flow display(value: bytes) -> string {
    return match utf8_decode(value, Replace) {
        Ok(text) => text,
        Err(_) => abort("process output conversion failed"),
    };
}

public flow observed(job: string, call: i64, value: ProcessEvent) -> ProcessOutput {
    return match value {
        ProcessEvent::Output(stdout, stderr) => ProcessOutput {
            job,
            call,
            phase = JobEventKind::Output,
            exit_code = None(),
            stdout = display(stdout),
            stderr = display(stderr),
            stdout_bytes = stdout,
            stderr_bytes = stderr
        },
        ProcessEvent::Exited(code, stdout, stderr) => ProcessOutput {
            job,
            call,
            phase = JobEventKind::Exited,
            exit_code = Some(code),
            stdout = display(stdout),
            stderr = display(stderr),
            stdout_bytes = stdout,
            stderr_bytes = stderr
        },
        ProcessEvent::Stopped(stdout, stderr) => ProcessOutput {
            job,
            call,
            phase = JobEventKind::Stopped,
            exit_code = None(),
            stdout = display(stdout),
            stderr = display(stderr),
            stdout_bytes = stdout,
            stderr_bytes = stderr
        }
    };
}

public flow recorded_phase(previous: JobPhase, observed: JobEventKind) -> JobPhase ![] {
    return match observed {
        JobEventKind::Output => previous,
        JobEventKind::Declined => previous,
        JobEventKind::Exited => JobPhase::Exited,
        JobEventKind::Stopped => JobPhase::Stopped
    };
}

// phase is the last recorded Host observation, not a claim of current liveness.
public type ProcessJob = {
    id: string,
    session: string,
    program: string,
    arguments: Array<string>,
    handle: string,
    phase: JobPhase
};

public type ProcessOutput = {
    job: string,
    call: i64,
    phase: JobEventKind,
    exit_code: Option<i32>,
    stdout: string,
    stderr: string,
    stdout_bytes: bytes,
    stderr_bytes: bytes
};

public enum ProcessOperation {
    Start,
    Reconnect,
    Read,
    Write,
    CloseStdin,
    Stop,
    Declined
}

impl ProcessOperation {
    public flow wire(self) -> string ![] {
        return match self {
            ProcessOperation::Start => "start",
            ProcessOperation::Reconnect => "reconnect",
            ProcessOperation::Read => "read",
            ProcessOperation::Write => "write",
            ProcessOperation::CloseStdin => "close_stdin",
            ProcessOperation::Stop => "stop",
            ProcessOperation::Declined => "declined"
        };
    }

    public flow parse(raw: string) -> ProcessOperation ![] {
        return match raw {
            "start" => ProcessOperation::Start,
            "reconnect" => ProcessOperation::Reconnect,
            "read" => ProcessOperation::Read,
            "write" => ProcessOperation::Write,
            "close_stdin" => ProcessOperation::CloseStdin,
            "stop" => ProcessOperation::Stop,
            "declined" => ProcessOperation::Declined,
            _ => abort("invalid ProcessOperation spelling: " + raw)
        };
    }
}

public enum JobPhase {
    Starting,
    Started,
    Exited,
    Stopped,
    Declined
}

impl JobPhase {
    public flow wire(self) -> string ![] {
        return match self {
            JobPhase::Starting => "starting",
            JobPhase::Started => "started",
            JobPhase::Exited => "exited",
            JobPhase::Stopped => "stopped",
            JobPhase::Declined => "declined"
        };
    }

    public flow parse(raw: string) -> JobPhase ![] {
        return match raw {
            "starting" => JobPhase::Starting,
            "started" => JobPhase::Started,
            "exited" => JobPhase::Exited,
            "stopped" => JobPhase::Stopped,
            "declined" => JobPhase::Declined,
            _ => abort("invalid JobPhase spelling: " + raw)
        };
    }
}

public enum JobEventKind {
    Output,
    Exited,
    Stopped,
    Declined
}

impl JobEventKind {
    public flow wire(self) -> string ![] {
        return match self {
            JobEventKind::Output => "output",
            JobEventKind::Exited => "exited",
            JobEventKind::Stopped => "stopped",
            JobEventKind::Declined => "declined"
        };
    }

    public flow parse(raw: string) -> JobEventKind ![] {
        return match raw {
            "output" => JobEventKind::Output,
            "exited" => JobEventKind::Exited,
            "stopped" => JobEventKind::Stopped,
            "declined" => JobEventKind::Declined,
            _ => abort("invalid JobEventKind spelling: " + raw)
        };
    }
}

public enum ArchivedJobPhase {
    Starting,
    Running,
    Completed,
    Exited,
    Stopped,
    Unknown
}

impl ArchivedJobPhase {
    public flow wire(self) -> string ![] {
        return match self {
            ArchivedJobPhase::Starting => "starting",
            ArchivedJobPhase::Running => "running",
            ArchivedJobPhase::Completed => "completed",
            ArchivedJobPhase::Exited => "exited",
            ArchivedJobPhase::Stopped => "stopped",
            ArchivedJobPhase::Unknown => "unknown"
        };
    }

    public flow parse(raw: string) -> ArchivedJobPhase ![] {
        return match raw {
            "starting" => ArchivedJobPhase::Starting,
            "running" => ArchivedJobPhase::Running,
            "completed" => ArchivedJobPhase::Completed,
            "exited" => ArchivedJobPhase::Exited,
            "stopped" => ArchivedJobPhase::Stopped,
            "unknown" => ArchivedJobPhase::Unknown,
            _ => abort("invalid ArchivedJobPhase spelling: " + raw)
        };
    }
}

public spec ProcessWire {
    flow wire(self) -> JsonValue ![];
}

impl StartRequest ~ ProcessWire {
    public flow wire(self) -> JsonValue ![] {
        return fields(json_value(self), [("operation", JsonValue::String(self.operation.wire()))]);
    }
}

impl JobRequest ~ ProcessWire {
    public flow wire(self) -> JsonValue ![] {
        return fields(json_value(self), [("operation", JsonValue::String(self.operation.wire()))]);
    }
}

impl ReadRequest ~ ProcessWire {
    public flow wire(self) -> JsonValue ![] {
        return fields(json_value(self), [("operation", JsonValue::String(self.operation.wire()))]);
    }
}

impl WriteRequest ~ ProcessWire {
    public flow wire(self) -> JsonValue ![] {
        return fields(json_value(self), [("operation", JsonValue::String(self.operation.wire()))]);
    }
}

impl InputResult ~ ProcessWire {
    public flow wire(self) -> JsonValue ![] {
        return fields(
            json_value(self),
            [("operation", JsonValue::String(self.operation.wire())), ("status", JsonValue::String("completed"))]
        );
    }
}

impl ProcessJob ~ ProcessWire {
    public flow wire(self) -> JsonValue ![] {
        return fields(json_value(self), [("phase", JsonValue::String(self.phase.wire()))]);
    }
}

impl ProcessOutput ~ ProcessWire {
    public flow wire(self) -> JsonValue ![] {
        return fields(json_value(self), [("phase", JsonValue::String(self.phase.wire()))]);
    }
}

impl ArchivedProcessJob ~ ProcessWire {
    public flow wire(self) -> JsonValue ![] {
        return fields(json_value(self), [("phase", JsonValue::String(self.phase.wire()))]);
    }
}

// Managed terminals are resident Host capabilities. These are durable facts only.
public type TerminalId = {
    value: string
};
public type TerminalSize = {
    cols: usize,
    rows: usize
};
public enum TerminalExit {
    Code(i32),
    Signal(i32)
}
public enum TerminalState {
    Starting,
    Running,
    Exited(TerminalExit),
    Stopped,
    Interrupted
}
public enum TerminalAvailability {
    Live,
    Unavailable
}
public enum TerminalEvent {
    Output(bytes),
    Exited(TerminalExit),
    Stopped
}

public type TerminalRecord = {
    id: TerminalId,
    session: string,
    workspace: string,
    program: string,
    arguments: Array<string>,
    initial_size: TerminalSize
};
public type TerminalHead = {
    chunks: usize,
    total_bytes: usize,
    state: TerminalState
};
public type TerminalView = {
    terminal: TerminalRecord,
    head: TerminalHead,
    size: TerminalSize,
    availability: TerminalAvailability
};
public type TerminalPage = {
    terminal: TerminalView,
    offset: usize,
    next_offset: usize,
    data: bytes,
    text: string
};

impl TerminalState {
    public flow running(self) -> bool ![] {
        return match self {
            TerminalState::Starting => true,
            TerminalState::Running => true,
            _ => false
        };
    }

    public flow wire(self) -> string ![] {
        return match self {
            TerminalState::Starting => "starting",
            TerminalState::Running => "running",
            TerminalState::Exited(_) => "exited",
            TerminalState::Stopped => "stopped",
            TerminalState::Interrupted => "interrupted"
        };
    }

    public flow exit(self) -> Option<TerminalExit> ![] {
        return match self {
            TerminalState::Exited(value) => Some(value),
            _ => None()
        };
    }
}
impl TerminalAvailability {
    public flow wire(self) -> string ![] {
        return match self {
            TerminalAvailability::Live => "live",
            TerminalAvailability::Unavailable => "unavailable"
        };
    }
}

public flow wire_terminal(input: TerminalView) -> JsonValue ![] {
    return fields(
        json_value(input),
        [
            ("terminal", fields(
                json_value(input.terminal),
                [("id", JsonValue::String(input.terminal.id.value))]
            )),
            (
                "head",
                fields(
                    json_value(input.head),
                    [
                        ("state", JsonValue::String(input.head.state.wire())),
                        ("exit", json_value(input.head.state.exit()))
                    ]
                )
            ),
            ("availability", JsonValue::String(input.availability.wire()))
        ]
    );
}

public flow wire_terminal_page(input: TerminalPage) -> JsonValue ![] {
    return fields(json_value(input), [("terminal", wire_terminal(input.terminal))]);
}

// Keep a possibly incomplete final scalar for the next archive page. The std
// decoder handles all complete bytes, including malformed input, in one pass.
public flow terminal_text_end(data: bytes, final: bool) -> usize ![Error<IndexError>] {
    if final || data.length == 0 {
        return data.length;
    }
    var start = data.length - 1;
    var tail: usize = 0;
    while start > 0 && data[start] >= 128 && data[start] <= 191 && tail < 3 {
        start = start - 1;
        tail = tail + 1;
    }
    let lead = data[start];
    let width: usize = if lead >= 194 && lead <= 223 {
        2
    }
    else if lead >= 224 && lead <= 239 {
        3
    }
    else if lead >= 240 && lead <= 244 {
        4
    } else {
        1
    };
    return if width > data.length - start {
        start
    } else {
        data.length
    };
}
