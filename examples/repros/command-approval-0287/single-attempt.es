module app.main;
import std.effects.Command;
import std.host.command.Command as Process;
import std.host.command.run;
import std.io.IOError;
import std.runtime.limits.Attempts;

public flow main(args: Array<string>) -> i32 ![Command.run<DefaultCommandSandbox>, Console, Error<IOError>] {
    let output: Result<i32, string> = handle Ok(execute()) with {
        Error<BudgetExceeded>.raise(error) => finish Err("Command failed: " + error.resource);
        Error<IOError>.raise(_) => finish Err("IO error");
    };
    std.io.println(match output { Ok(code) => "EXIT " + std.text.from_i32(code), Err(text) => text });
    return 0;
}

flow execute() -> i32 ![Command.run<DefaultCommandSandbox>, Error<IOError>, Error<BudgetExceeded>] {
    @limits([Attempts(1)]) retry {
        return run(Process.new("wc", ["-c", "/project/index.html"]), DefaultCommandSandbox).exit_code;
    }
    abort("missing command outcome")
}
