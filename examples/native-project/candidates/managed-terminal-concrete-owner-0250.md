# Managed-terminal ownership on the frozen 0.25.0 SDK

This is retained, **unselected source**, not delivered PTY functionality. The
selected Nomo entry remains at the checked 112-module baseline with the official
0.25.0 SDK. All 14 implementation edits were preserved in the accompanying patch
before being removed from the normal entry. Existing unrelated work was retained.

Apply `managed-terminal-concrete-owner-0250.patch` to the `base_commit` in its JSON
receipt. The ordinary whole-package command is:

```sh
/home/nomo/.cargo/etas-0250-release/install/bin/etas --no-config --cache off check --format json .
```

The patch keeps the Task/resource lifetime in the concrete composition root,
consumer-owned terminal ports and use cases in the application, native SDK calls
in the process adapter and raw merged-byte retention in a separate terminal
storage namespace. The owner retains SDK handles only in memory, and the sole
collector owns each native output cursor. User/model readers use archive offsets.
Fresh-Host reconnect and PTY close_stdin are not invented.

The cache-off check was killed after 49.886 seconds. The retained cgroup data
shows a 4,294,967,296-byte memory limit and peak, `oom=1`, `oom_kill=1`, four CPUs
and 256 PIDs. It produced no completed source diagnostic report. An earlier
concrete-inline form also returned SIGKILL; its OOM cause was not measured.
This is a compilation resource failure, not evidence of runtime PTY behavior or
an isolated compiler defect. No compiler flags, dependency patches or memory
allowance increases were used.

Before that, a boxed-interface form of the owner exited 1 in 41.126 seconds with
missing checked captured/latent callable facts at `std.task.run`/resource scope.
The separate `managed-terminal-owner-0250.*` artifacts retain the earlier exact
generic consumer and upstream report. Neither diagnostic establishes a shared
cause with the concrete check's OOM termination.

The companion `.probe.py` is an **unexecuted observer draft** originally intended
for `tests/native_terminal_probe.py`. Copy it there with `tests/` on Python's
module path to develop the positive native workflow after the source checks.
It is not passing evidence: its exit-value serialization assertion still needs
to be checked against actual native output. No Nomo PTY operation, terminal
approval, model call, lifecycle cleanup, retained-Host capture or release
acceptance was executed for this candidate.
