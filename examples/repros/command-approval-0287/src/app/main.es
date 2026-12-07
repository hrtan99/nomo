module app.main;
import std.effects.Command;
import std.host.command.Command as Process;
import std.host.command.run;
import std.io.IOError;

public flow main(args: Array<string>) -> i32 ![Command.run<DefaultCommandSandbox>, Console, Error<IOError>] {
    let output = handle Ok(run(Process.new("wc", ["-c", "/project/index.html"]), DefaultCommandSandbox)) with {
        Error<IOError>.raise(error) => finish Err(error);
    };
    match output {
        Ok(result) => std.io.println("EXIT " + std.text.from_i32(result.exit_code)),
        Err(error) => std.io.println("ERROR " + match error {
            IOError.Host(message) => "Host " + message,
            IOError.PermissionDenied => "PermissionDenied",
            IOError.Unsupported => "Unsupported",
            IOError.InvalidInput => "InvalidInput",
            IOError.NotFound => "NotFound",
            _ => "other IOError",
        }),
    }
    return 0;
}
