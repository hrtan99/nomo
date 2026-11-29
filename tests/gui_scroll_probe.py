"""Measure wheel input to visible conversation rows through the normal launcher."""

import json
import os
import re
import select
import statistics
import tempfile
import time
from pathlib import Path

from gui_terminal_probe import Terminal

ROOT = Path(__file__).resolve().parents[1]
WHEEL_UP = b'\x1b[<64;45;20M'
WHEEL_DOWN = b'\x1b[<65;45;20M'
# The fixture opens a 132 x 48 PTY. The first visible body row is at (31, 5).
TOP_CURSOR = b'\x1b[5;31H'
TOP_ROW = re.compile(re.escape(TOP_CURSOR) + rb'(?:\x1b\[[0-9;]*[mK])*scroll row (\d+)')
NUMBERED_ROW = re.compile(rb'scroll row (\d+)')


def wait_for(ui, condition, timeout=30):
    deadline = time.monotonic() + timeout
    while not condition():
        remaining = deadline - time.monotonic()
        if remaining <= 0 or ui.process.poll() is not None:
            raise AssertionError('Missing screen update: ' + bytes(ui.data[-3500:]).decode(errors='replace'))
        if select.select([ui.master], [], [], min(0.1, remaining))[0]:
            ui.data.extend(os.read(ui.master, 65536))


def move(ui, direction, count, target):
    start = time.perf_counter()
    at = ui.send(direction * count)
    wait_for(ui, lambda: TOP_ROW.search(ui.data, at))
    first = (time.perf_counter() - start) * 1000

    def settled():
        for top_row in TOP_ROW.finditer(ui.data, at):
            if int(top_row[1]) == target:
                # Both endpoints must appear in the same frame. Row 42 is
                # the last numbered row even at the foot of this history.
                rest = ui.data[top_row.end():].split(TOP_CURSOR, 1)[0]
                rows = NUMBERED_ROW.findall(rest)
                if len(rows) >= 37 and int(rows[36]) == target + 37:
                    return True
        return False

    wait_for(ui, settled)
    elapsed = (time.perf_counter() - start) * 1000
    assert b'\x1b[2J' not in ui.data[at:], 'scrolling cleared the workspace'
    return first, elapsed


def main():
    with tempfile.TemporaryDirectory(prefix='nomo-scroll-') as directory:
        base = Path(directory)
        project = base / 'project'
        project.mkdir()
        body = '\n'.join(f'scroll row {n:03d} – 鹈鹕 café' for n in range(180))
        packet = {
            'format': 'nomo-native-conversation-1',
            'session': {'id': 'synthetic', 'workspace': 'test', 'title': 'Scroll latency', 'metadata': '{}'},
            'events': [{'id': '0', 'role': 'assistant', 'name': '', 'text': body}],
        }
        (project / 'history.json').write_text(json.dumps(packet))
        environment = {
            'NOMO_NATIVE_STATE': str(base / 'state'),
            'NOMO_MODEL_API_KEY_FILE': '',
            'NOMO_MODEL_API_KEY': 'synthetic-unused',
            'NOMO_MODEL_NAME': 'synthetic-no-requests',
            'NOMO_MODEL_BASE_URL': 'http://127.0.0.1:1/v1',
        }
        ui = Terminal('scroll', 'live', [], command=[str(ROOT / 'gui/run'), str(project)],
                      cwd=ROOT, environment=environment)
        try:
            wait_for(ui, lambda: b'READY' in ui.data, 120)
            at = ui.send('/import history.json\r')
            wait_for(ui, lambda: TOP_ROW.search(ui.data, at) and b'READY' in ui.data[at:])
            top = int(TOP_ROW.findall(ui.data[at:])[-1])
            single = []
            for _ in range(6):
                single.append(move(ui, WHEEL_UP, 1, top - 3)[1])
                single.append(move(ui, WHEEL_DOWN, 1, top)[1])
            first, settled = move(ui, WHEEL_UP, 32, top - 96)
            move(ui, WHEEL_DOWN, 32, top)
            ui.send(b'\x11')
            wait_for(ui, lambda: b'\x1b[?1049l' in ui.data)
            assert ui.process.wait(timeout=12) == 0
            run, = (base / 'state/traces').glob('run-*')
            print(json.dumps({
                'single_ms': [round(value, 1) for value in single],
                'single_median_ms': round(statistics.median(single), 1),
                'burst_32_first_ms': round(first, 1),
                'burst_32_settled_ms': round(settled, 1),
                'image': (run / 'compile.log').read_text().strip(),
            }), flush=True)
        finally:
            ui.close()


if __name__ == '__main__':
    main()
