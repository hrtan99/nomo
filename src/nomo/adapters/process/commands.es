module nomo.adapters.process.commands;

import std.host.sandbox.DefaultCommandSandbox;
import std.memory.{MemoryConflict, StorageError};
import nomo.application.execution.commands.{checks_run, commands_requests_execute, execute_input, git_execute};
import nomo.application.execution.ports.{CommandOperations, CommandRunner};
import nomo.application.resources.ProjectRoot;
import nomo.application.scope.{SessionContext, SettingsContext};
import nomo.domain.commands.{CheckOutcome, CommandMode, CommandOutput, CommandRequest, GitRequest};
import std.codec.text.{Replace, utf8_decode, utf8_encode};
import std.fs.path;
import std.host.command.{Command as command_Command, run};
import std.io.IOError;
import std.effects.Fs;

/// Run the configured project check with exact argv preview and native approval. Empty configuration returns configured=false and no process result.
public tool check_project() -> Result<CheckOutcome, string>
![
    SessionContext::current,
    CommandOperations,
    SettingsContext::current,
    Memory,
    Command::run<DefaultCommandSandbox>,
    Console,
    Error<StorageError>,
    Error<MemoryConflict>,
    Error<IOError>
] {
    return handle Ok(checks_run()) with {
        Error<IOError>::raise(error) => finish Err(nomo.application.execution.commands.command_error(error));
    };
}

/// Execute an allowlisted program in the project after native Host approval of its exact argv. Return its actual exit status, stdout and stderr.
public tool run_command(program: string, arguments: Array<string>) -> Result<CommandOutput, string>
![
    SessionContext::current,
    CommandOperations,
    Memory,
    Command::run<DefaultCommandSandbox>,
    Console,
    Error<StorageError>,
    Error<MemoryConflict>,
    Error<IOError>
] {
    return handle Ok(commands_requests_execute(program, arguments)) with {
        Error<IOError>::raise(error) => finish Err(nomo.application.execution.commands.command_error(error));
    };
}

/// Send one complete UTF-8 stdin value to a foreground program after exact argv/stdin preview and native Host approval. Returns actual command output, without a retained process handle.
public tool run_command_input(program: string, arguments: Array<string>, input: string) -> Result<CommandOutput, string>
![
    SessionContext::current,
    CommandOperations,
    Memory,
    Command::run<DefaultCommandSandbox>,
    Console,
    Error<StorageError>,
    Error<MemoryConflict>,
    Error<IOError>
] {
    return handle Ok(execute_input(program, arguments, input)) with {
        Error<IOError>::raise(error) => finish Err(nomo.application.execution.commands.command_error(error));
    };
}

public type HostCommandRunner = { control: nomo.application.conversation.ports.TurnControl };

flow text(value: bytes) -> string {
    return match utf8_decode(value, Replace) {
        Ok(decoded) => decoded,
        Err(_) => abort("command output decoding failed"),
    };
}

impl HostCommandRunner ~ CommandRunner {
    flow run(self, request: CommandRequest, mode: CommandMode) -> Option<CommandOutput> ![
        Fs::read<ProjectRoot>,
        Command::run<DefaultCommandSandbox>,
        Error<IOError>
    ] {
        let root = match path<ProjectRoot>(".") {
            Ok(value) => value,
            Err(_) => abort("project root is unavailable"),
        };
        // Never ask an unconfined child to open a model-supplied pathname.
        // ProjectRoot enforces the file boundary, wc receives only its bytes.
        let count = mode == CommandMode::Observation("count_file");
        let argv = if count { ["-l", "-w", "-c"] } else { request.arguments };
        var selected = command_Command::new(request.program, argv).with_cwd(root);
        if count {
            let source = match path<ProjectRoot>(request.arguments.iter().last().unwrap()) {
                Ok(value) => value,
                Err(_) => { return Some(CommandOutput { exit_code = 1, stdout = "", stderr = "Invalid project file." }); },
            };
            let input = std.fs.read_bytes_limited(source, 16777216);
            selected = selected.with_stdin(input);
        }
        match request.stdin {
            Some(value) => {
                selected = selected.with_stdin(utf8_encode(value));
            }
            None() => (),
        }
        let outcome = handle Ok(run(selected, DefaultCommandSandbox)) with {
            Error<IOError>::raise(error) => finish Err(error);
        };
        let result = match outcome {
            Ok(value) => value,
            Err(IOError::PermissionDenied) => {
                self.control.fail_tool("The Host did not authorize the command " + request.program + ".");
                return None();
            },
            Err(error) => perform Error<IOError>::raise(error),
        };
        return Some(CommandOutput {
            exit_code = result.exit_code,
            stdout = text(result.stdout),
            stderr = text(result.stderr)
        });
    }
}

/// Read the current project's Git branch and working tree status.
public tool git_status() -> Result<CommandOutput, string> ![
    SessionContext::current,
    CommandOperations,
    Memory,
    Command::run<DefaultCommandSandbox>,
    Console,
    Error<StorageError>,
    Error<MemoryConflict>,
    Error<IOError>
] {
    return handle Ok(git_execute(GitRequest::Status)) with {
        Error<IOError>::raise(error) => finish Err(nomo.application.execution.commands.command_error(error));
    };
}

/// Read the working-tree or staged diff, optionally restricted to exact paths.
public tool git_diff(staged: bool, paths: Array<string>) -> Result<CommandOutput, string>
![
    SessionContext::current,
    CommandOperations,
    Memory,
    Command::run<DefaultCommandSandbox>,
    Console,
    Error<StorageError>,
    Error<MemoryConflict>,
    Error<IOError>
] {
    return handle Ok(git_execute(GitRequest::Diff(staged, paths))) with {
        Error<IOError>::raise(error) => finish Err(nomo.application.execution.commands.command_error(error));
    };
}

/// Read the most recent count commits.
public tool git_log(count: i32) -> Result<CommandOutput, string>
![
    SessionContext::current,
    CommandOperations,
    Memory,
    Command::run<DefaultCommandSandbox>,
    Console,
    Error<StorageError>,
    Error<MemoryConflict>,
    Error<IOError>
] {
    return handle Ok(git_execute(GitRequest::Log(count))) with {
        Error<IOError>::raise(error) => finish Err(nomo.application.execution.commands.command_error(error));
    };
}

/// List local branches.
public tool git_branches() -> Result<CommandOutput, string> ![
    SessionContext::current,
    CommandOperations,
    Memory,
    Command::run<DefaultCommandSandbox>,
    Console,
    Error<StorageError>,
    Error<MemoryConflict>,
    Error<IOError>
] {
    return handle Ok(git_execute(GitRequest::Branches)) with {
        Error<IOError>::raise(error) => finish Err(nomo.application.execution.commands.command_error(error));
    };
}

/// Initialize this project as a Git repository after native Host approval.
public tool git_init() -> Result<CommandOutput, string> ![
    SessionContext::current,
    CommandOperations,
    Memory,
    Command::run<DefaultCommandSandbox>,
    Console,
    Error<StorageError>,
    Error<MemoryConflict>,
    Error<IOError>
] {
    return handle Ok(git_execute(GitRequest::Init)) with {
        Error<IOError>::raise(error) => finish Err(nomo.application.execution.commands.command_error(error));
    };
}

/// Create a local branch after native Host approval.
public tool git_branch(name: string) -> Result<CommandOutput, string> ![
    SessionContext::current,
    CommandOperations,
    Memory,
    Command::run<DefaultCommandSandbox>,
    Console,
    Error<StorageError>,
    Error<MemoryConflict>,
    Error<IOError>
] {
    return handle Ok(git_execute(GitRequest::Branch(name))) with {
        Error<IOError>::raise(error) => finish Err(nomo.application.execution.commands.command_error(error));
    };
}

/// Switch to an existing branch after native Host approval.
public tool git_switch(name: string) -> Result<CommandOutput, string> ![
    SessionContext::current,
    CommandOperations,
    Memory,
    Command::run<DefaultCommandSandbox>,
    Console,
    Error<StorageError>,
    Error<MemoryConflict>,
    Error<IOError>
] {
    return handle Ok(git_execute(GitRequest::Switch(name))) with {
        Error<IOError>::raise(error) => finish Err(nomo.application.execution.commands.command_error(error));
    };
}

/// Stage selected paths, then commit. Each command receives its own Host approval.
public tool git_commit(message: string, paths: Array<string>) -> Result<CommandOutput, string>
![
    SessionContext::current,
    CommandOperations,
    Memory,
    Command::run<DefaultCommandSandbox>,
    Console,
    Error<StorageError>,
    Error<MemoryConflict>,
    Error<IOError>
] {
    return handle Ok(git_execute(GitRequest::Commit(message, paths))) with {
        Error<IOError>::raise(error) => finish Err(nomo.application.execution.commands.command_error(error));
    };
}
