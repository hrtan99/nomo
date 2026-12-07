# LocalCommandClient does not enforce command time or output bounds

Submitted as https://github.com/etas-project/etas-core/issues/3 on 2026-09-05.

## Software bug

`LocalCommandClient` ignores the request's run-owned `ExecutionBudget` deadline and buffers stdout/stderr without a configurable limit. The command Host path therefore cannot enforce either side of its time/memory resource-bounds contract.

## Environment

- `etas-core` revision: `a1636207a8c5c2aadbebf11543871ab058d86e00`
- Etas CLI context: `etas 0.1.0`, `etas` revision `3e4a0b0757d24ef9a9325ae8d7ce59d1720bffca`
- Rust: `rustc 1.93.1 (01f6ddf75 2026-02-11)`
- OS: Ubuntu 26.04 LTS, Linux `aarch64`
- Probe dependency: local path to the exact `etas-core` checkout; Cargo runs offline

The exact revision is required because this bug concerns the concrete Host implementation and the experimental project has no sufficient release identity.

## Minimal reproduction

The standalone Rust probe creates an authorized `CommandRequest` for `/usr/bin/python3` and runs these two cases through `LocalCommandClient::execute`:

```rust
let budget = ExecutionBudget::start(Budget {
    time: Some(TimeBudget { max_millis: 50 }),
    ..Budget::default()
});
let started = Instant::now();
let output = execute(request("import time; time.sleep(0.30)", budget)).await;
assert_eq!(output.exit_code, 0);
assert!(started.elapsed() >= Duration::from_millis(250));

let output = execute(request(
    "import sys; sys.stdout.buffer.write(b'O' * 1048576); sys.stderr.buffer.write(b'E' * 1048576)",
    ExecutionBudget::default(),
)).await;
assert_eq!(output.stdout.len(), 1_048_576);
assert_eq!(output.stderr.len(), 1_048_576);
```

`CommandRequest` supplies the checked `Command.run` grant, denies filesystem/network/destructive operations, and allowlists only `/usr/bin/python3`. Run with `cargo run --offline` against the exact local `etas-core` checkout.

## Expected behavior

Command execution stops at the run-owned deadline and captures only an explicit bounded amount of output, returning stable typed timeout/overflow results without deadlock or unbounded allocation.

## Actual behavior

The recorded run produced:

```text
TIME_BOUND: configured_ms=50 actual_exit=0 elapsed_ms=328 deadline_ignored=true
OUTPUT_BOUND: stdout_bytes=1048576 stderr_bytes=1048576 fully_buffered=true
ETAS-0005 reproduced: command time and output bounds are not enforced
```

Source inspection shows a direct `child.wait_with_output().await`; it does not consult `request.budget`, select on a deadline, or enforce an output limit.

## Impact and fix condition

This S1 software bug blocks bounded P0 command execution. No downstream wrapper is accepted because it would duplicate lifecycle-sensitive Host logic.

The bug is fixed when the run-owned deadline is enforced, stdout/stderr have an explicit bounded contract, typed failure behavior is stable, and timeout/output regressions pass without project-side command runtime code.

## Attribution

Primary repository: `etas-core`, which owns `CommandRequest`, `ExecutionBudget`, `CommandOutput`, and `LocalCommandClient`. Time and output remain one report because they are the time/memory sides of the same request resource contract; implementation work may be split upstream if preferred.

Duplicate search on 2026-09-05 found no matching Issue in `etas-core`.
