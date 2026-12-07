# Command cannot be constructed or injected through the standard Etas path

Submitted as https://github.com/etas-project/etas-core/issues/5 on 2026-09-05.

## Software bug

The standard command flow requires the representation-less `std.host.command.Command` support type. Checked source cannot construct it, and the normal CLI entry contract cannot inject a typed `Command` value. A checked Etas wrapper therefore cannot be reached from a normal product entry.

## Environment

- Etas CLI: `etas 0.1.0`
- `etas` revision: `3e4a0b0757d24ef9a9325ae8d7ce59d1720bffca`
- `etas-core` revision: `a1636207a8c5c2aadbebf11543871ab058d86e00`
- `etas-interpreter` revision: `a5252c9c60f96327b91cb6647ef4fc4ef8404799`
- OS: Ubuntu 26.04 LTS, Linux `aarch64`
- Lockfile: absent; the standalone project has no package dependencies

The revisions are included because `etas 0.1.0` does not uniquely identify the experimental source and this bug spans the support type, interpreter value, and CLI entry boundary.

## Minimal reproduction

A valid checked wrapper is:

```etas
module app.main;

import std.host.command.{Command, CommandResult, run};

public flow run_command(command: Command) -> CommandResult ![Command.run<DefaultCommandSandbox>]
{
    return run(command, DefaultCommandSandbox);
}

flow main(args: Array<string>) -> i32
{
    return 0;
}
```

Attempting to construct its input fails:

```etas
module command_reachability.constructor_gap;

import std.host.command.Command;

flow main(args: Array<string>) -> i32
{
    let _command = Command {
        argv = ["/bin/sh", "-c", "printf unreachable"],
        env = [],
        cwd = None,
        stdin = None,
    };
    return 0;
}
```

The equivalent runtime profile grants only `/bin/sh` and `command=allow`. Run the construction probe with `etas check`, then select the checked wrapper:

```bash
etas run . --flow run_command --profile command --allow-effects --args /bin/sh
```

## Expected behavior

Checked source can create a `Command` request or receive one through an explicit typed Host/CLI injection path, then invoke `std.host.command.run` under checked effect and runtime authority.

## Actual behavior

The construction probe exits `1` because the record is not assignable to `std.host.command.Command`. The typed entry also exits `1`:

```text
error[analysis::InvalidEntry]: entry flow `run_command` must resolve to `flow run_command(args: Array[string]) -> i32`
```

The interpreter has an internal `InterpValue::Command`, but the normal checked source/CLI path does not produce one.

## Impact and fix condition

This S1 software bug blocks P0 controlled command execution. No project adapter is accepted because it would duplicate authority- and lifecycle-sensitive Host behavior.

The bug is fixed when an approved checked construction/injection path is available and both the source/CLI reproduction and Command Host regressions pass without a project adapter.

## Attribution

- Primary: `etas-core`, which owns the support type and standard API contract.
- Linked: `etas-interpreter`, which owns `InterpValue::Command`.
- Linked: `etas`, which owns the fixed CLI entry contract.

Duplicate search on 2026-09-05 found no matching Issue in `etas-core`, `etas-interpreter`, or `etas`.
