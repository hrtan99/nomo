module nomo.application.execution.commands;

import std.host.sandbox.DefaultCommandSandbox;
import std.memory.{MemoryConflict, StorageError};
import nomo.application.scope.NativeInteraction;
import nomo.application.resources.ProjectRoot;
import nomo.domain.permissions.Level;
import nomo.application.conversation.ports.{ConversationReader, ConversationWriter, ResultPublication};
import nomo.application.execution.attempts.{begin, complete_attempt, dispatching, returned};
import nomo.application.execution.ports.{AttemptRepository, CommandOperations, CommandPreviewSink, CommandRunner};
import nomo.application.scope.{SessionContext, SettingsContext};
import nomo.domain.commands.{
    CheckOutcome,
    CommandInput,
    CommandMode,
    CommandObservation,
    CommandOutput,
    CommandPreview,
    CommandRequest,
    GitRequest,
    journal
};
import nomo.domain.wire.encode;
import std.io.IOError;
import std.effects.Fs;
import std.text.from_i32;

public flow command_error(error: IOError) -> string ![] {
    return match error {
        IOError::Host(message) => message,
        IOError::PermissionDenied => "The command was not authorized.",
        IOError::NotFound => "The command or its working directory could not be found.",
        IOError::TimedOut => "The command timed out. Inspect Activity before trying again.",
        IOError::Busy => "The command could not access a busy resource.",
        IOError::Interrupted => "The command was interrupted. Inspect Activity before trying again.",
        _ => "The command failed during input or output. Inspect Activity and the runtime diagnostics.",
    };
}

public flow checks_run() -> CheckOutcome {
    let settings = perform SettingsContext::current();
    let command = settings.check.iter().skip_while(value => value == "");
    return match command.nth(0) {
        None() => CheckOutcome {
            configured = false,
            output = []
        },
        Some(program) => CheckOutcome {
            configured = true,
            output = [commands_requests_execute(program, command.skip(1).collect())]
        },
    };
}

public flow request_text(request: CommandRequest) -> string {
    let result = match request.stdin {
        Some(value) => encode(
            CommandInput {
                program = request.program,
                arguments = request.arguments,
                stdin = value
            },
            "history conversion failed",
            "history encoding failed"
        ),
        None() => encode(
            CommandPreview {
                program = request.program,
                arguments = request.arguments
            },
            "history conversion failed",
            "history encoding failed"
        )
    };
    return match result {
        Ok(value) => value,
        Err(error) => abort(error),
    };
}

public flow preview_text(request: CommandRequest) -> string {
    let result = match request.stdin {
        Some(value) => encode(
            CommandInput {
                program = request.program,
                arguments = request.arguments,
                stdin = value
            },
            "command input conversion failed",
            "command input encoding failed"
        ),
        None() => encode(
            CommandPreview {
                program = request.program,
                arguments = request.arguments
            },
            "command preview conversion failed",
            "command preview encoding failed"
        )
    };
    return match result {
        Ok(value) => value,
        Err(error) => abort(error),
    };
}

public flow result_text(output: CommandOutput) -> string {
    return match encode(output, "command result conversion failed", "command result encoding failed") {
        Ok(value) => value,
        Err(error) => abort(error),
    };
}

public flow step_result(output: CommandOutput) -> string {
    return match encode(output, "history conversion failed", "history encoding failed") {
        Ok(value) => value,
        Err(error) => abort(error),
    };
}

public flow git_execute(request: GitRequest) -> CommandOutput {
    return match request {
        GitRequest::Status => execute_readonly(
            "git_status",
            "/usr/bin/git",
            ["--no-optional-locks", "-c", "core.fsmonitor=false", "status", "--short", "--branch"]
        ),
        GitRequest::Diff(staged, paths) => {
            var arguments = ["--no-optional-locks", "diff", "--no-ext-diff", "--no-textconv"];
            if staged {
                arguments = arguments.push("--cached");
            }
            execute_readonly("git_diff", "/usr/bin/git", arguments.push("--").extend(paths))
        },
        GitRequest::Log(count) => execute_readonly(
            "git_log",
            "/usr/bin/git",
            ["--no-optional-locks", "log", "--oneline", "-n", from_i32(count)]
        ),
        GitRequest::Branches => execute_readonly(
            "git_branches",
            "/usr/bin/git",
            ["--no-optional-locks", "branch", "--list"]
        ),
        GitRequest::Init => commands_requests_execute("/usr/bin/git", ["init", "--initial-branch=main"]),
        GitRequest::Branch(name) => commands_requests_execute("/usr/bin/git", ["branch", "--", name]),
        GitRequest::Switch(name) => commands_requests_execute("/usr/bin/git", ["switch", "--", name]),
        GitRequest::Commit(message, paths) => {
            if paths.len() > 0 {
                let staged = commands_requests_execute("/usr/bin/git", ["add", "--"].extend(paths));
                if staged.exit_code != 0 {
                    return staged;
                }
            }
            commands_requests_execute("/usr/bin/git", ["commit", "-m", message])
        }
    };
}

public flow bindings<
    H ~ ConversationReader + ConversationWriter
        + ResultPublication,
    A ~ AttemptRepository,
    R ~ CommandRunner,
    V ~ CommandPreviewSink
>(history: H, attempts: A, runner: R, preview: V) -> ![
    CommandOperations => NativeInteraction,
    Memory,
    Console,
    Command::run<DefaultCommandSandbox>,
    Fs::read<ProjectRoot>,
    Error<StorageError>,
    Error<MemoryConflict>,
    Error<IOError>,
    Error<BudgetExceeded>
] ![] {
    return handler {
        CommandOperations::configure(rules) => (perform NativeInteraction::access()).configure(rules);
        CommandOperations::permissions(request) => (perform NativeInteraction::access()).manage(request);
        CommandOperations::review(name, description) => match (perform NativeInteraction::access()).level(name) {
            Level::Allow => true,
            Level::Deny => false,
            Level::Ask => perform NativeInteraction::review(description),
        };
        CommandOperations::execute(session, mode, request) => commands_service_run(
            runner,
            preview,
            attempts,
            history,
            history,
            history,
            session,
            mode,
            request { program = (perform NativeInteraction::access()).resolve(request.program) }
        );
        CommandOperations::step(session, request, parent) => step(
            runner,
            preview,
            history,
            session,
            request { program = (perform NativeInteraction::access()).resolve(request.program) },
            parent
        );
    };
}

flow execute_request(mode: CommandMode, request: CommandRequest) -> CommandObservation
![SessionContext::current, CommandOperations, Error<IOError>] {
    return match perform CommandOperations::execute(perform SessionContext::current(), mode, request) {
        Ok(value) => value,
        Err(error) => perform Error<IOError>::raise(error),
    };
}

public flow commands_requests_execute(program: string, arguments: Array<string>) -> CommandOutput
![SessionContext::current, CommandOperations, Error<IOError>] {
    return execute_request(CommandMode::Mutating, CommandRequest {
        program,
        arguments,
        stdin = None()
    }).output;
}

public flow execute_input(program: string, arguments: Array<string>, input: string) -> CommandOutput
![SessionContext::current, CommandOperations, Error<IOError>] {
    return execute_request(CommandMode::Mutating, CommandRequest {
        program,
        arguments,
        stdin = Some(input)
    }).output;
}

public flow execute_readonly(name: string, program: string, arguments: Array<string>) -> CommandOutput
![SessionContext::current, CommandOperations, Error<IOError>] {
    return execute_request(
        CommandMode::Observation(name),
        CommandRequest {
            program,
            arguments,
            stdin = None()
        }
    ).output;
}

public flow execute_readonly_input(name: string, program: string, arguments: Array<string>, input: string) -> CommandObservation
![SessionContext::current, CommandOperations, Error<IOError>] {
    return execute_request(
        CommandMode::Observation(name),
        CommandRequest {
            program,
            arguments,
            stdin = Some(input)
        }
    );
}

// Settle the same journal entry as any other failed command. No Host call
// or user decision was made, so this cannot be recorded as a declined prompt.
public flow blocked<A ~ AttemptRepository, P ~ ResultPublication, C ~ ConversationReader>(
    attempts: A, publication: P, history: C, attempt: nomo.domain.attempts.ExecutionAttempt,
    name: string, program: string
) -> CommandObservation {
    let message = "The runtime does not allow " + program + " with these permissions or arguments. The program did not start. See /permissions.";
    let index = returned(attempts, publication, attempt.id, "error", name, message, attempt.input_event);
    complete_attempt(attempts, publication, history, attempt.id);
    return CommandObservation {
        result_event = index,
        output = CommandOutput { exit_code = 126, stdout = "", stderr = message }
    };
}

flow run_reviewed<R ~ CommandRunner, V ~ CommandPreviewSink>(
    runner: R, preview: V, request: CommandRequest, mode: CommandMode, level: Level
) -> Result<Option<CommandOutput>, IOError> {
    if level == Level::Ask { preview.show(request); }
    let approved = level == Level::Allow || perform NativeInteraction::begin("Run " + preview_text(request));
    let outcome = handle Ok(if approved { runner.run(request, mode) } else { None() }) with {
        Error<IOError>::raise(error) => finish Err(error);
    };
    if level == Level::Ask { perform NativeInteraction::end(); }
    return outcome;
}

public flow commands_service_run<
    R ~ CommandRunner,
    V ~ CommandPreviewSink,
    A ~ AttemptRepository,
    P ~ ResultPublication,
    C ~ ConversationReader,
    W ~ ConversationWriter
>(
    runner: R,
    preview: V,
    repository: A,
    publication: P,
    history: C,
    writer: W,
    session: string,
    mode: CommandMode,
    request: CommandRequest
) -> Result<CommandObservation, IOError>
![
    NativeInteraction,
    Memory,
    Command::run<DefaultCommandSandbox>,
    Fs::read<ProjectRoot>,
    Console,
    Error<StorageError>,
    Error<MemoryConflict>,
    Error<IOError>,
    Error<BudgetExceeded>
] {
    let entry = journal(mode, request.program);
    let call = writer.append(session, entry.role.wire(), entry.name, request_text(request), -1);
    let attempt = begin(repository, session, entry.kind.attempt_kind(), entry.label, call, call);
    dispatching(repository, attempt.id);
    let level = (perform NativeInteraction::access()).command(mode, request);
    if level == Level::Deny {
        return Ok(blocked(repository, publication, history, attempt, entry.name, request.program));
    }
    let outcome = run_reviewed(runner, preview, request, mode, level);
    let executed = match outcome {
        Ok(value) => value,
        Err(error) => {
            returned(repository, publication, attempt.id, "error", entry.name, command_error(error), call);
            complete_attempt(repository, publication, history, attempt.id);
            return Err(error);
        },
    };
    let output = executed.unwrap_or(CommandOutput { exit_code = 126, stdout = "", stderr = nomo.domain.commands.PermissionNotGranted });
    let index = match executed {
        Some(_) => returned(repository, publication, attempt.id, "tool", entry.name, result_text(output), call),
        None() => returned(repository, publication, attempt.id, "error", entry.name, nomo.domain.commands.PermissionNotGranted, call),
    };
    complete_attempt(repository, publication, history, attempt.id);
    return Ok(CommandObservation {
        result_event = index,
        output
    });
}

public flow step<R ~ CommandRunner, V ~ CommandPreviewSink, W ~ ConversationWriter>(
    runner: R,
    preview: V,
    writer: W,
    session: string,
    request: CommandRequest,
    parent: i64
) -> Result<Option<CommandOutput>, IOError>
![
    NativeInteraction,
    Memory,
    Command::run<DefaultCommandSandbox>,
    Fs::read<ProjectRoot>,
    Console,
    Error<StorageError>,
    Error<MemoryConflict>,
    Error<IOError>,
    Error<BudgetExceeded>
] {
    writer.append(session, "operation", "command", request_text(request), parent);
    let access = perform NativeInteraction::access();
    // Only MutationFiles can request this step. Its generated argv includes
    // the private backup directory, never accepted from a raw command.
    if access.level("write_files") == Level::Deny || !access.executable(request.program) {
        writer.append(session, "error", "command", "Editing is blocked by /permissions for " + request.program + ".", parent);
        return Ok(None());
    }
    let outcome = run_reviewed(runner, preview, request, CommandMode::Mutating, Level::Ask);
    let executed = match outcome {
        Ok(value) => value,
        Err(error) => {
            writer.append(session, "error", "command", command_error(error), parent);
            return Err(error);
        },
    };
    match executed {
        Some(output) => writer.append(session, "operation_result", "command", step_result(output), parent),
        None() => writer.append(session, "error", "command", "The Host did not authorize " + request.program + ". The command did not run.", parent),
    };
    return Ok(executed);
}
