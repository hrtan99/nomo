## Observed output

CLI 0.27.1 in human mode emits the entire forced-shutdown report to stderr even when `--trace-out` already names a report file. In a TUI this floods the restored terminal after repeated interrupts; the shutdown output deadline can leave a partial JSON line on screen.

The pinned implementation in `crates/etas_cli/src/command/interpreter/lifecycle/report.rs`, `ForcedShutdown::render`, writes a concise status at lines 55–60 and unconditionally calls `write_json_line(stderr, "", &report)` at line 61. Its caller in `command/run.rs:287–291` has already saved `report.json()` to `args.trace_out`. `global.quiet` is not consulted by this rendering branch (source observation; no separate quiet-mode scenario was run).

## Executed synthetic case

An isolated console-only program prints a ready line to stderr, then a 1 MiB synthetic literal to stdout. Its subprocess stdout pipe is left undrained, matching the existing SDK blocked-output cancellation test. After ready, SIGINT followed by SIGTERM forces shutdown. The result is exit 130, `trigger=second_signal`, `incomplete=true`, schema `etas.cli.interpreter-report.v3`, with a retained trace file. No model or private project content is involved.

Generate the source using:

```python
import json
from pathlib import Path
ready = json.dumps("FORCE_READY" + chr(10))
text = json.dumps("x" * (1024 * 1024))
Path("src/main.es").write_text(
    "module main; flow main(args: Array<string>) -> i32 { "
    "perform std.effects.Console.stderr_write(" + ready + "); "
    "std.io.println(" + text + "); return 0; }"
)
```

Use a package bin selecting `main.main` and a runtime profile allowing Console:

```sh
etas --no-config --cache off compile PROJECT --flow main -o PROJECT/app.artifact
etas --no-config exec PROJECT/app.artifact --profile test --allow-effects --trace-out TRACE.json
```

Keep stdout piped and undrained, read `FORCE_READY` from stderr, send SIGINT and then SIGTERM. We currently relay stderr to a private file and display a short interruption summary, forwarding native approval lines immediately. The relay is drained before process exit; evaluation remains in the single original Etas Host.

## Requested behavior

When a report file is selected, retain structured data there and show only the concise human shutdown summary. Preserve pending/uncertain-operation information and exit status; do not claim termination or rollback. An explicit JSON/verbose mode can continue to emit the full report. A summary-only native CLI option would let embedding TUIs remove this relay.

## Version

- CLI `c803f0a374c4fa24a097cd702f45332f57af003e` (0.27.1)
- Frontend `a5adad706bf23b2bfd3deb078f1fb24c013837b3`
- Interpreter `a35753999feb0fe464582bc2c77db9f06f689355`
- Core `79574e057fcdfb681069cc6b18ca7d11dafb7645`, std 0.12.2
- CLI SHA-256 `9f4c9f2f550fb3bdac648b12410eaec487fadb95b6407ba60f317965b3ce7852`
- Linux/aarch64, unmodified installed SDK, no source overrides.

This follows the completed lifecycle work in #3, focusing on human output volume rather than cancellation authority. No screenshots, credentials, real model calls or user history are included.
