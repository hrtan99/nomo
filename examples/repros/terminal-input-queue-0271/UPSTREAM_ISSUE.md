# Terminal decoder's default queue overflows within one ordinary input read

The Linux terminal Host decodes a complete 4096-byte `read()` before delivering
its first event. `DefaultTerminalOptions.max_pending_events` is 256. One ordinary
SGR wheel report is 12 bytes, so one read can contain more reports than the
default queue can hold. A burst of trackpad input followed by a mouse click can
therefore raise `TerminalError.QueueFull` and terminate a terminal application.
This is independent of model calls or application history.

Reproduced with official installed CLI 0.27.1 and 0.27.3 / std 0.12.2 and a synthetic
PTY peer. The only input is 400 copies of `ESC [ < 65 ; 49 ; 20 M`, sent in one
write during a 250ms source-controlled read pause, ensuring ordinary input backlog. The attached `src/main.es` just opens a terminal and reads 400 mouse events.
It does not create agents, use storage, access files or call the network.

- Default options: exit 3, failed Host request `IoFailure`, details
  `terminal=QueueFull`; language diagnostic `Analysis(UnhandledRuntimeError)`.
- The identical input with `--batch-sized` (4096 queue slots): exit 0, all 400
  reports received, no failed Host request.

Source locations (unchanged in core 46eca9a8a1221b52d3e2b4993c6a9e8848a41440, pinned by CLI 0.27.3):

- `crates/etas_std/library/std/terminal/mod.es`: default 256 pending events.
- `crates/etas_host/src/console/terminal/linux.rs`, `Session::read`: 4096-byte read,
  calls `decoder.feed()` before delivering one event.
- `crates/etas_host/src/console/terminal/decoder.rs`, `Decoder::push`: appends
  `QueueFull` after the queue reaches its configured size; wheel reports are not
  coalesced and further input reports are lost.

Expected: apply backpressure while decoding an input read, preserving queued
button/wheel/key reports; alternatively make the default capacity consistent with
the maximum decoded events in one read. The application's event draining loop
cannot prevent overflow inside the first Host read.

Nomo currently works around this by setting `max_pending_events = 4096`, matching
the Host read size rather than introducing an arbitrary large input limit.

Exact CLI 0.27.1 graph: CLI c803f0a374c4fa24a097cd702f45332f57af003e,
frontend a5adad706bf23b2bfd3deb078f1fb24c013837b3,
interpreter a35753999feb0fe464582bc2c77db9f06f689355,
core 79574e057fcdfb681069cc6b18ca7d11dafb7645.

Reproduction in a Linux environment with the installed CLI and this fixture:

```sh
python3 reproduce.py /path/to/etas
python3 reproduce.py /path/to/etas --batch-sized
```

The complete minimal Etas source follows:

```etas
module main;

import std.terminal.{DefaultTerminalOptions, TerminalEvent};
import std.runtime.time.Duration;
import std.codec.text.utf8_encode;

flow main(args: Array<string>) -> i32 {
    let defaults = DefaultTerminalOptions;
    let options = if args.iter().any(value => value == "--batch-sized") {
        defaults { max_pending_events = 4096 }
    } else { defaults };
    return std.resource.scope(() => {
        let terminal = std.terminal.open(options);
        std.terminal.write(terminal, utf8_encode("QUEUE_READY"));
        std.terminal.flush(terminal);
        var received: usize = 0;
        while received < 400 {
            match std.terminal.read_event(terminal, Some(Duration { millis = 100 })) {
                Some(TerminalEvent.Mouse(_)) => { received = received + 1; },
                _ => (),
            }
        }
        std.terminal.close(terminal);
        return 0;
    });
}
```

Fixture runtime configuration:

```toml
[package]
name = "terminal_queue_probe"
version = "0.1.0"
edition = "2026"
[source]
root = "src"
[runtime]
default_profile = "test"
[runtime.profiles.test.policy]
mode = "local-static"
rules = ["console=allow", "terminal=allow", "clock=allow"]
[runtime.profiles.test.terminal]
probe = "vt"
allow = ["open", "close", "size", "read_event", "write", "flush"]

[[bin]]
name = "terminal_queue_probe"
module = "main"
flow = "main"
profile = "test"

[runtime.profiles.test.clock]
allow = ["sleep"]
```

PTY driver:

```python
#!/usr/bin/env python3
"""Run the synthetic PTY reproducer with a locally installed Linux Etas CLI."""
from pathlib import Path
import json
import os
import pty
import select
import subprocess
import sys
import tempfile
import time

root = Path(__file__).resolve().parent
proof = Path(tempfile.mkdtemp(prefix='etas-terminal-queue-'))
master, slave = pty.openpty()
command = [sys.argv[1] if len(sys.argv) > 1 else 'etas', '--no-config', '--cache', 'off',
           'run', str(root), '--flow', 'main', '--profile', 'test', '--allow-effects',
           '--trace-out', str(proof / 'trace.json'), '--args', *sys.argv[2:]]
process = subprocess.Popen(command, cwd=root, stdin=slave, stdout=slave, stderr=slave,
                           env=dict(os.environ, TERM='xterm-256color'))
output = bytearray()
sent = False
try:
    deadline = time.monotonic() + 20
    while process.poll() is None and time.monotonic() < deadline:
        if select.select([master], [], [], 0.05)[0]:
            output.extend(os.read(master, 65536))
        if not sent and b'QUEUE_READY' in output:
            os.write(master, b'\x1b[<65;49;20M' * 400)
            sent = True
    status = process.wait(timeout=2)
    report = json.loads((proof / 'trace.json').read_text())
    print(json.dumps({'exit': status, 'outcome': report['outcome'], 'evidence': str(proof)}, indent=2))
finally:
    if process.poll() is None:
        process.kill()
        process.wait()
    os.close(master)
    os.close(slave)
```
