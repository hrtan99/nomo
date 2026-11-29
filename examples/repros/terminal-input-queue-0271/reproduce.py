#!/usr/bin/env python3
"""Run the synthetic PTY reproducer with a locally installed Linux Etas CLI."""
from pathlib import Path
import json
import os
import pty
import select
import signal
import subprocess
import sys
import tempfile
import termios
import time

root = Path(__file__).resolve().parent
proof = Path(tempfile.mkdtemp(prefix='etas-terminal-queue-'))
master, slave = pty.openpty()
original_modes = termios.tcgetattr(slave)
command = [sys.argv[1] if len(sys.argv) > 1 else 'etas', '--no-config', '--cache', 'off',
           'run', str(root), '--flow', 'main', '--profile', 'test', '--allow-effects',
           '--trace-out', str(proof / 'trace.json'), '--args', *sys.argv[2:]]
process = subprocess.Popen(command, cwd=root, stdin=slave, stdout=slave, stderr=slave,
                           env=dict(os.environ, TERM='xterm-256color'))
output = bytearray()
sent = False
ordered = '--ordered' in sys.argv[2:]
interrupt_after_first = '--interrupt-after-first' in sys.argv[2:]
received_at = None
interrupted_at = None
try:
    deadline = time.monotonic() + 20
    while process.poll() is None and time.monotonic() < deadline:
        if select.select([master], [], [], 0.05)[0]:
            output.extend(os.read(master, 65536))
        if not sent and b'QUEUE_READY' in output:
            packet = b'\x1b[<65;49;20M' * 400
            if ordered:
                packet = b''.join(f'\x1b[<{65 if i % 2 == 0 else 64};{i + 1};20M'.encode()
                                  for i in range(400)) + b'\x1b[<0;12;7Mk'
            received_at = time.monotonic()
            os.write(master, packet)
            sent = True
        if interrupt_after_first and interrupted_at is None and b'INPUT_PAUSED' in output:
            interrupted_at = time.monotonic()
            process.send_signal(signal.SIGINT)
    status = process.wait(timeout=2)
    report = json.loads((proof / 'trace.json').read_text())
    result = {'exit': status, 'outcome': report['outcome'], 'evidence': str(proof),
              'ordered_input_pattern': ordered, 'wheel_events': 400,
              'ordered_delivery_complete': ordered and status == 0 and report['outcome']['kind'] == 'completed',
              'stop_kind': 'SIGINT' if interrupt_after_first else 'completed input',
              'signal_target': 'Etas CLI process' if interrupt_after_first else None,
              'stop_ms': round((time.monotonic() - interrupted_at) * 1000, 3) if interrupted_at else None,
              'terminal_modes_restored': termios.tcgetattr(slave) == original_modes,
              'local_work_settled': report['termination']['local_work_settled'],
              'delivery_and_exit_ms': round((time.monotonic() - received_at) * 1000, 3) if received_at else None,
              'failed_host_requests': sum(e.get('kind') == 'host_request_finished'
                                         and e.get('outcome', {}).get('kind') != 'succeeded'
                                         for e in report['events'])}
    (proof / 'result.json').write_text(json.dumps(result, indent=2) + '\n')
    print(json.dumps(result, indent=2))
    if interrupt_after_first:
        assert interrupted_at is not None and status == 130, result
        assert report['outcome']['kind'] == 'cancelled', result
        assert result['terminal_modes_restored'] and result['local_work_settled'], result
    elif ordered:
        assert status == 0 and report['outcome']['kind'] == 'completed', result
finally:
    if process.poll() is None:
        process.kill()
        process.wait()
    os.close(master)
    os.close(slave)
