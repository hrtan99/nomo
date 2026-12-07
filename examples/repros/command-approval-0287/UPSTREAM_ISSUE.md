Etas 0.28.7, official release SDK, Linux/aarch64. A synthetic foreground command requests native approval, receives `yes`, then fails the configured program allowlist. The failure bypasses a surrounding `Error<std.io.IOError>` handler and terminates the checked entry.

Minimal source:

```etas
module app.main;
import std.effects.Command;
import std.host.command.Command as Process;
import std.host.command.run;
import std.io.IOError;

public flow main(args: Array<string>) -> i32 ![
    Command.run<DefaultCommandSandbox>, Console, Error<IOError>
] {
    let output = handle Ok(run(Process.new("wc", ["-c", "/project/index.html"]), DefaultCommandSandbox)) with {
        Error<IOError>.raise(error) => finish Err(error);
    };
    std.io.println(match output { Ok(_) => "returned", Err(_) => "caught" });
    return 0;
}
```

Use a package with `[source] root="src"`, a main bin, and this selected profile:

```toml
[runtime]
default_profile="local"
[runtime.profiles.local]
boundary_policy="local"
[runtime.profiles.local.command]
allow=["/bin/sh"]
isolation="trusted-unconfined"
[runtime.profiles.local.policy]
mode="local-static"
rules=["console=allow","command=approval"]
[runtime.profiles.local.approval]
mode="prompt"
```

Create `/project/index.html` containing `abc\n`. Run `etas --no-config --cache off run PACKAGE --allow-effects --trace-out trace.json` in a PTY and answer the single prompt with `yes`.

Actual: exit 3, `Analysis(UnhandledRuntimeError): command host boundary failed: command execution is not allowlisted`. The Host event preserves `code=AuthorityDenied`, `details.program=wc`; policy evaluation and Approval.request succeeded. The source IOError handler is not called. The standalone program settles normally; this minimal example does **not** reproduce a cleanup deadlock.

A workaround using `@limits([Attempts(1)]) retry` immediately around the single `run` call converts this failure into `BudgetExceeded { resource="attempts", ... }`. A surrounding handler then returns normally. The trace confirms one command request, one retry attempt started and one failed, zero automatic replays. However, the caller loses the original command error code and details. Downstream Nomo is adopting this narrow workaround so it can release terminal ownership and persist a failed tool record. It does not turn the failure into a fabricated process exit code or a successful execution.

Could ordinary command Host failures be exposed as a checked recoverable outcome retaining the safe error code, diagnostic and whether execution actually started? Consent and allowlisting must remain independent. The application should be able to show the rejection and accept the next explicit request without broadening its allowlist or replaying the command. This is analogous to the model failure work in #129, but concerns Command.run.

Separate live observation: a Nomo window stopped accepting input after this same `wc` approval. A read-only `etas debug PID` snapshot showed `root.state="settling"`, no ready tasks, no host_operations, four tasks waiting on `host_drain` and one waiting on a Host target. CPU was 0%. The CLI had not emitted its final diagnostic/trace. That live snapshot establishes cleanup is stalled; it does not yet prove that AuthorityDenied caused the stall. We are retaining the window pending the operator's permission to interrupt it. Please also consider whether an already-failing task can strand the enclosing scope's Host drain without a registered operation.

Exact SDK graph: CLI `b305ed4f9ae6cf74d349711767f9032acb1cfe9e`, frontend `ba74ccd2ede21a8985746fa07c8bc4f17b042862`, interpreter `02ba2503dcdf6a3bb6a3b1203e5340b41f8f29d8`. Official unmodified release SDK; CLI SHA-256 `dc10d26b222199b4b6282fb1200059178b08d799dd06e2bed139f0d76cf82427`. Synthetic local file only, no model requests, repository contents, credentials or private conversation payloads.
