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
