"""Real launcher session switching with terminal background replies; no model calls."""
from pathlib import Path
import argparse
import fcntl
import json
import re
import struct
import tempfile
import termios
import time

import gui_terminal_probe as gui

ROOT = Path(__file__).resolve().parent.parent
BACKGROUND = b'\x1b]11;?\x1b\\'


class Terminal(gui.Terminal):
    replies = 0

    def pump(self, seconds=0.1):
        super().pump(seconds)
        count = self.data.count(BACKGROUND)
        while self.replies < count:
            self.send(b'\x1b]11;rgb:ffff/ffff/ffff\x07')
            self.replies += 1


def frame(ui):
    data = bytes(ui.data)
    return data[data.rfind(b'\x1b[2J'):]


def sidebar(ui):
    rows = {}
    for match in re.finditer(rb'\x1b\[(\d+);2H(.*?)(?=\x1b\[\d+;\d+H)', frame(ui), re.S):
        row = int(match[1])
        if 10 <= row <= 41:
            text = re.sub(rb'\x1b\[[0-9;]*m', b'', match[2])
            rows[row] = (text, text.startswith('› '.encode()))
    return rows


def ready(ui):
    return bool(re.search(rb'\x1b\[46;31H(?:\x1b\[[0-9;]*m)*READY', frame(ui)))


def wait(ui, condition, timeout=30):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if condition():
            return
        assert ui.process.poll() is None, 'GUI process exited during session switching'
        opened = ui.data.rfind(b'\x1b[?1049h')
        assert opened < 0 or ui.data.rfind(b'\x1b[?1049l') < opened, 'GUI closed its terminal unexpectedly'
        ui.pump(0.05)
    raise AssertionError('GUI did not finish session switching; private ANSI retained')


def click(ui, row):
    ui.send(f'\x1b[<0;12;{row}M\x1b[<0;12;{row}m')


def main():
    args = argparse.ArgumentParser()
    args.add_argument('--state-copy', type=Path)
    args.add_argument('--project', type=Path)
    args.add_argument('--idle-seconds', type=float, default=12)
    args = args.parse_args()
    proof = Path(tempfile.mkdtemp(prefix='nomo-session-switch-acceptance-'))
    gui.OUT = proof
    state = args.state_copy or proof / 'state'
    project = args.project or proof / 'project'
    state.mkdir(exist_ok=True)
    project.mkdir(exist_ok=True)
    if args.state_copy is None:
        for label in ['A', 'B']:
            packet = {'format': 'nomo-native-conversation-1',
                      'session': {'id': 'source-' + label, 'workspace': 'synthetic',
                                  'title': 'Switch ' + label, 'metadata': '{}'},
                      'events': [{'id': '0', 'role': 'user', 'name': '', 'text': 'Question ' + label},
                                 {'id': '1', 'role': 'assistant', 'name': '', 'text': 'Answer ' + label + ' · 鹈鹕 café'}]}
            (project / ('history-' + label + '.json')).write_text(json.dumps(packet, ensure_ascii=False))
    print('Evidence:', proof, flush=True)
    runs_before = set((state / 'traces').glob('run-*'))
    ui = Terminal('session-switch', 'live', [], environment={
        'NOMO_NATIVE_STATE': str(state), 'NOMO_MODEL_API_KEY_FILE': '',
        'NOMO_MODEL_API_KEY': 'synthetic-unused', 'MINIMAX_API_KEY': 'synthetic-unused',
        'NOMO_MODEL_BASE_URL': 'http://127.0.0.1:1/v1', 'NOMO_MODEL_ALLOW_PRIVATE': 'true',
        'NOMO_MODEL_NAME': 'synthetic-no-request', 'NOMO_MODEL_CHOICES': '',
    }, command=[str(ROOT / 'gui/run'), str(project)], cwd=ROOT)
    fcntl.ioctl(ui.slave, termios.TIOCSWINSZ, struct.pack('HHHH', 49, 256, 0, 0))
    try:
        # Exercise the interval when the worker publishes the first workspace
        # while the interface is already handling terminal input.
        wait(ui, lambda: b'OPENING SESSION' in ui.data, 120)
        opening_inputs = 0
        while not ready(ui) and opening_inputs < 100:
            ui.send(b'\x1b[<65;49;20M')
            opening_inputs += 1
            ui.pump(0.025)
        wait(ui, lambda: ready(ui), 120)
        if args.state_copy is None:
            for label in ['A', 'B']:
                ui.send('/import history-' + label + '.json\r')
                wait(ui, lambda: ready(ui) and any(('Switch ' + label).encode() in text
                                                  for text, _ in sidebar(ui).values()))
            rows = [row for label in ['A', 'B'] for row, (text, _) in sidebar(ui).items()
                    if ('Switch ' + label).encode() in text]
        else:
            rows = sorted(sidebar(ui))[:2]
        assert len(rows) == 2, 'Two stored sessions are required'
        completed = 0
        for _ in range(6):
            row = next(row for row in rows if not sidebar(ui)[row][1])
            click(ui, row)
            wait(ui, lambda: ready(ui) and sidebar(ui).get(row, (b'', False))[1])
            completed += 1
        print('Actual session switches:', completed, flush=True)
        for index in range(20):
            click(ui, rows[index % 2])
            ui.pump(0.05)
        wait(ui, lambda: ready(ui))
        ui.send(b'\x1b[<65;49;20M' * 200 + b'\x1b[<64;49;20M' * 200)
        deadline = time.monotonic() + args.idle_seconds
        while time.monotonic() < deadline:
            ui.pump(0.05)
            assert ui.data.rfind(b'\x1b[?1049l') < ui.data.rfind(b'\x1b[?1049h'), 'GUI closed while idle'
        row = next(row for row in rows if not sidebar(ui)[row][1])
        click(ui, row)
        wait(ui, lambda: ready(ui) and sidebar(ui).get(row, (b'', False))[1])
        at = ui.send(b'\x15session switch alive')
        ui.wait('session switch alive▏', at, timeout=10)
        ui.send(b'\x11')
        deadline = time.monotonic() + 15
        while ui.process.poll() is None and time.monotonic() < deadline:
            ui.pump(0.05)
        assert ui.process.wait(timeout=3) == 0
        ui.pump(0)
        assert b'"host_request_started"' not in ui.data[ui.data.rfind(b'\x1b[?1049l'):]
        assert termios.tcgetattr(ui.slave) == ui.before
        for mode in [1000, 1002, 1003, 1006]:
            assert ui.data.rfind(f'\x1b[?{mode}l'.encode()) > ui.data.rfind(f'\x1b[?{mode}h'.encode())
        run, = set((state / 'traces').glob('run-*')) - runs_before
        report = json.loads((run / 'trace.json').read_text())
        assert report['outcome']['kind'] == 'completed'
        assert report['termination']['local_work_settled']
        calls = [event.get('qualified_action', '') for event in report['events']
                 if event.get('kind') == 'host_request_started']
        assert not any(call.startswith(('Model.', 'Http.')) for call in calls)
        result = {'exit': 0, 'completed_session_switches': completed + 1, 'rapid_sidebar_clicks': 20,
                  'opening_wheel_inputs': opening_inputs,
                  'launcher_image': (run / 'compile.log').read_text().strip(),
                  'wheel_events': 400, 'idle_seconds': args.idle_seconds, 'background_replies': ui.replies,
                  'typing_after_idle': True, 'terminal_restored': True, 'local_work_settled': True,
                  'state_kind': 'private local backup' if args.state_copy else 'synthetic imported histories',
                  'model_requests': 0}
        (proof / 'result.json').write_text(json.dumps(result, indent=2) + '\n')
        print(json.dumps(result), flush=True)
    finally:
        ui.close()


if __name__ == '__main__':
    main()
