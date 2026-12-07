# Cancelling LocalCommandClient::execute leaves the process running

Submitted as https://github.com/etas-project/etas-core/issues/4 on 2026-09-05.

## Software bug

Dropping or cancelling the Future returned by `LocalCommandClient::execute` leaves the spawned process running. The implementation establishes neither kill-on-drop nor owned process-group/descendant cleanup.

## Environment

- `etas-core` revision: `a1636207a8c5c2aadbebf11543871ab058d86e00`
- Etas CLI context: `etas 0.1.0`, `etas` revision `3e4a0b0757d24ef9a9325ae8d7ce59d1720bffca`
- Rust: `rustc 1.93.1 (01f6ddf75 2026-02-11)`
- OS: Ubuntu 26.04 LTS, Linux `aarch64`
- Probe dependency: local path to the exact `etas-core` checkout; Cargo runs offline

The exact revision is required because this bug concerns the concrete process-lifetime implementation and the experimental project has no sufficient release identity.

## Minimal reproduction

Create an authorized `CommandRequest` for:

```text
/bin/sh -c 'printf %s "$$" > "$1"; exec /bin/sleep 30' fixture /tmp/child.pid
```

Allowlist only `/bin/sh`, provide the checked `Command.run` grant, and deny filesystem/network/destructive Host operations. Then run:

```rust
let task = tokio::spawn(async move {
    LocalCommandClient::new().execute(request).await
});
let child_pid = wait_for_pid(&pid_file).await;
task.abort();
assert!(task.await.unwrap_err().is_cancelled());
tokio::time::sleep(Duration::from_millis(100)).await;
assert!(process_is_live(child_pid));
```

The standalone harness always terminates the recorded PID after measuring liveness, so the reproduction itself leaves no process behind.

## Expected behavior

Cancelling the caller terminates and reaps the owned command process and descendants, reaches a stable Host result, and leaves no orphan work.

## Actual behavior

The recorded run produced:

```text
CANCELLATION: caller_cancelled=true child_pid=<pid> child_survived=true
CLEANUP: harness_terminated_child=true
ETAS-0006 reproduced: cancelling the request leaves its process running
```

Source inspection finds no cancellation branch, kill-on-drop, process group, or descendant cleanup around `child.wait_with_output().await`.

## Impact and fix condition

This S1 software bug blocks the P0 cancellation and no-orphan requirements. Container teardown is only final containment and cannot implement per-command cancellation or session correctness.

The bug is fixed when cancellation owns, terminates, and reaps the direct child and descendants, and the process-lifetime regressions pass.

## Attribution

Primary repository: `etas-core`, which owns process creation and lifetime in `LocalCommandClient`. This is separate from command deadline enforcement because correct timeout selection alone does not define cancellation ownership and reaping.

Duplicate search on 2026-09-05 found no matching Issue in `etas-core`.
