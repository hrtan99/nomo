#!/usr/bin/env python3
"""Positive native GUI acceptance; local synthetic provider, no external network.

Run from the host: python3 tests/gui_terminal_probe.py [live|models|recovery|launcher|demo]
Evidence and synthetic session state are retained in a new temporary directory.
Python drives a real terminal only in this test; the GUI runtime is Etas.
"""
from pathlib import Path
from model_response import completion
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import base64, fcntl, json, os, pty, re, select, signal, struct, subprocess, sys, termios, threading, time, tempfile

OUT = Path('/proof')
CLI = '/home/nomo/.cargo/etas-0430-abc0191-release/install/bin/etas'
STAGES = {}
PROMPT = '\n'.join(['请只回复测试确认。', *[f'    line_{i} = {i}' for i in range(12)], '\t# 鹈鹕 café', '不要修改文件。'])
BACKGROUND_QUERY = '\x1b]11;?\x1b\\'
CANVAS_CLEAR = b'\x1b[0;49m\x1b[2J'
LIGHT_INK = '38;2;30;34;47'
DARK_INK = '38;2;231;235;244'
ANSWER = 'GUI native conversation verified · 鹈鹕 café'
LONG_ANSWER = 'Retained conversation text with Unicode 鹈鹕 café. ' * 256 + '\n' + ANSWER


def record(name, value):
    STAGES[name] = value
    (OUT / 'result.json').write_text(json.dumps(STAGES, ensure_ascii=False, indent=2) + '\n')
    print(name, value, flush=True)


class Model(BaseHTTPRequestHandler):
    def log_message(self, *_): pass
    def do_POST(self):
        value = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        if getattr(self.server, 'conversation_title', None) and any(
            'Write a short conversation title' in str(message.get('content', '')) for message in value['messages']
        ):
            body = completion(value, None, {'text': self.server.conversation_title}, 'title')
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        self.server.received_at = time.monotonic()
        if hasattr(self.server, 'runtime_cpu'):
            self.server.received_cpu = self.server.runtime_cpu()
        self.server.requests.append(value)
        index = len(self.server.requests)
        (OUT / 'model-request.json').write_text(json.dumps(value, ensure_ascii=False, indent=2))
        if index in getattr(self.server, 'gates', {}):
            self.server.gates[index].wait()
        if hasattr(self.server, 'response_gate'):
            self.server.response_gate.wait()
        reply = getattr(self.server, 'failures', {}).get(index)
        if reply == 'timeout':
            time.sleep(3)
            return
        if reply == 'disconnect':
            self.close_connection = True
            return
        if reply:
            status, payload = reply
            body = payload if isinstance(payload, bytes) else json.dumps(payload).encode()
            self.send_response(status)
            self.send_header('Content-Type', 'application/json')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        if index in getattr(self.server, 'command_requests', ()):
            self.server.gate.wait()
            assert any(tool['function']['name'] == 'run_command' for tool in value['tools'])
            name = 'run_command'
            arguments = {'program': '/bin/sh', 'arguments': ['-c', getattr(self.server, 'command', 'printf model-tool-ok')]}
        elif index in getattr(self.server, 'pty_calls', {}):
            name, arguments = self.server.pty_calls[index]
        elif index in getattr(self.server, 'file_requests', ()):
            name, arguments = 'create_file', {'pathname': 'declined-note.txt', 'content': 'synthetic'}
        else:
            assert not any(tool['function']['name'] == 'etas_emit_output' for tool in value['tools'])
            name, arguments = None, {'text': getattr(self.server, 'answers', {}).get(index, getattr(self.server, 'answer', LONG_ANSWER))}
        body = completion(value, name, arguments, 'gui-tool', completion_tokens=30)
        self.send_response(200); self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(body))); self.end_headers(); self.wfile.write(body)


class Terminal:
    def __init__(self, name, flow, args, environment=None, command=None, cwd='/workspace'):
        self.name = name
        self.master, self.slave = pty.openpty()
        fcntl.ioctl(self.slave, termios.TIOCSWINSZ, struct.pack('HHHH', 48, 132, 0, 0))
        self.before = termios.tcgetattr(self.slave)
        self.data = bytearray()
        self.queries = 0
        self.keyboard_queries = 0
        environment = dict(environment or {})
        if command is None:
            entry = 'native_tui' if flow == 'live' else ('tui_demo' if flow == 'interactive' else 'tui_preview')
            profile = 'nomo-tui' if flow == 'live' else 'nomo-tui-preview'
            if flow == 'live':
                model = environment.get('NOMO_MODEL_NAME', 'MiniMax-M3.1-Flash')
                url = environment.get('NOMO_MODEL_BASE_URL', 'https://api.minimax.cn/v1')
                args = [*args, '--gui-settings', '--gui-model', model, '--gui-screen-held', '--gui-service', url,
                        '--gui-host', name]
                environment.update(ETAS_HOST_MODEL_NAME=model, ETAS_HOST_MODEL_BASE_URL=url,
                                   ETAS_HOST_MODEL_API_KEY=environment.get('MINIMAX_API_KEY', 'synthetic-unused'),
                                   ETAS_HOST_MODEL_ALLOW_PRIVATE=environment.get('NOMO_MODEL_ALLOW_PRIVATE', 'false'))
            environment.update(
                NOMO_COMPILE_PROFILE_OUT='/proof/' + name + '.compile.profile.json',
                NOMO_NATIVE_EVIDENCE='/proof/' + name + '-build')
            # Measure interactive latency with the same profiling settings as the launcher.
            if not name.startswith('markdown') and name != 'request-prepare':
                environment['NOMO_EXEC_PROFILE_OUT'] = '/proof/' + name + '.profile.json'
            command = ['/bin/bash', '/workspace/scripts/nomo-application', '--flow', entry,
                       '--profile', profile, '--allow-effects', '--max-tool-rounds', '8',
                       '--trace-out', '/proof/' + name + '.trace.json', '--args', *args]
        self.started = time.monotonic()
        self.process = subprocess.Popen(command, stdin=self.slave, stdout=self.slave, stderr=self.slave,
                                        cwd=cwd, env=dict(os.environ, TERM='xterm-256color', **(environment or {})))

    def pump(self, seconds=0.1):
        if select.select([self.master], [], [], seconds)[0]:
            try: value = os.read(self.master, 65536)
            except OSError: return
            self.data.extend(value)
            # Both entries must open on a terminal that sends no mode or
            # keyboard capability replies, including through Docker attach.
            queries = list(re.finditer(rb'\x1b\[\?(\d+)\$p', self.data))
            assert not queries and b'\x1b[?u' not in self.data, 'VT mode sent capability probes'
            self.queries = len(queries)
            (OUT / (self.name + '.ansi')).write_bytes(self.data)

    def wait(self, marker, start=0, timeout=120):
        (OUT / (self.name + '.waiting.json')).write_text(json.dumps({'marker': marker, 'offset': start, 'termios': termios.tcgetattr(self.slave)[:6]}))
        end = time.monotonic() + timeout
        while time.monotonic() < end:
            if marker.encode() in self.data[start:]: return
            if self.process.poll() is not None: break
            self.pump()
        raise AssertionError('missing ' + marker + ' in ' + self.name)

    def wait_caret(self, row, column, start):
        self.wait(row, start)
        painted = re.search(rb'\x1b\[(\d+);(\d+)H\x1b\[[0-9;]+m' + re.escape(row.encode()), self.data[start:])
        assert painted, 'draft row was not drawn at a terminal position'
        y, x = map(int, painted.groups())
        self.wait(f'\x1b[{y};{x + column}H\x1b[?25h', start)

    def expect_copy(self, text, start, timeout=120):
        payload = base64.b64encode(text.encode()).decode()
        self.wait(f'\x1b]52;;{payload}\x1b\\', start, timeout)

    def command_shortcut(self, char):
        profile = Path(__file__).resolve().parents[1] / 'gui/Nomo.itermkeymap'
        mapping = json.loads(profile.read_text())['Key Mappings'][f'0x{ord(char):x}-0x100000']
        assert mapping['Action'] == 11  # iTerm2 Send Hex Codes
        return self.send(bytes(int(byte, 16) for byte in mapping['Text'].split()))

    def send(self, data):
        at = len(self.data)
        os.write(self.master, data if isinstance(data, bytes) else data.encode())
        return at

    def paste(self, text, *, framed=True):
        # A terminal only frames Cmd+V after the application enabled DEC 2004.
        enabled = self.data.rfind(b'\x1b[?2004h') > self.data.rfind(b'\x1b[?2004l')
        assert enabled == framed, 'unexpected bracketed paste mode'
        return self.send(('\x1b[200~' + text + '\x1b[201~') if enabled else text)

    def command(self, text, marker='READY'):
        at = self.send(text + '\r')
        self.wait(marker, at)
        if marker != 'READY':
            self.wait('READY', at)

    def finish_terminal(self, expected=0):
        deadline = time.monotonic() + 60
        while self.process.poll() is None and time.monotonic() < deadline: self.pump()
        self.process.wait(timeout=5)
        self.pump(0)
        assert (self.process.returncode != 0 if expected is None else self.process.returncode == expected), (self.process.returncode, self.data[-5000:].decode(errors='replace'))
        assert termios.tcgetattr(self.slave) == self.before, 'terminal modes not restored'
        assert b'\x1b[?1049l' in self.data, 'alternate screen not restored'
        alternate = False
        for control in re.finditer(rb'\x1b\[(\?1049[hl]|[0-3]?J)', self.data):
            action = control.group(1)
            if action == b'?1049h': alternate = True
            elif action == b'?1049l': alternate = False
            else: assert alternate, 'screen cleared outside the alternate buffer'
        assert not alternate, 'previous screen was not selected on exit'
        assert self.data.rfind(b'\x1b[?1002l') > self.data.rfind(b'\x1b[?1002h') >= 0, 'mouse reporting not released'
        assert self.data.rfind(b'\x1b[?1006l') > self.data.rfind(b'\x1b[?1006h') >= 0, 'SGR mouse reporting not released'

        assert self.data.rfind(b'\x1b[?2004l') > self.data.rfind(b'\x1b[?2004h') >= 0, 'paste mode not released'

    def finish(self, expected=0):
        self.finish_terminal(expected)
        report = json.loads((OUT / (self.name + '.trace.json')).read_text())
        assert report['outcome']['kind'] == ('completed' if expected == 0 else 'failed'), report['outcome']
        assert report['termination']['local_work_settled'] is True
        return {'exit': self.process.returncode, 'terminal_modes_restored': True, 'local_work_settled': True, 'capability_queries': self.queries + self.keyboard_queries,
                'screen_clears_confined_to_alternate': True}

    def close(self):
        if self.process.poll() is None:
            self.process.terminate()
            try: self.process.wait(timeout=10)
            except subprocess.TimeoutExpired: self.process.kill(); self.process.wait()
        os.close(self.master); os.close(self.slave)


def demo():
    ui = Terminal('demo', 'interactive', ['--demo'])
    try:
        ui.wait(BACKGROUND_QUERY)
        ui.wait('Where does the reader save its position?')
        at = ui.send(b'\x1b[<0;4;11M\x1b[<32;11;11M\x1b[<0;11;11m')
        ui.expect_copy('Bookmark', at)
        # Change the theme to force a real repaint while the selection is held.
        # Releasing the mouse only updates the final highlighted cells.
        at = ui.send(b'\x1b]11;rgb:1111/1111/1111\x07')
        ui.wait('Where does the reader save its position?', at)
        repaint = ui.data.index(b'Where does the reader save its position?', at)
        ui.wait('\x1b[11;4H\x1b[0;7mBookmark', repaint)
        at = ui.send(b'\x1b')
        ui.wait('Drag to copy', at)
        assert b'\x1b[0;7mBookmark' not in ui.data[at:]
        at = ui.send(b'\x1b[<0;5;4M\x1b[<0;5;4m')
        ui.wait('Choose project', at)
        at = ui.send(b'\x1b[<0;40;9M\x1b[<0;40;9m')
        ui.wait('Show me how notes are organized.', at)
        at = ui.send(b'\x1b[<0;5;4M\x1b[<0;5;4m')
        ui.wait('Choose project', at)
        at = ui.send(b'\x1b[<0;40;8M\x1b[<0;40;8m')
        ui.wait('Where does the reader save its position?', at)
        at = ui.send(b'\x10')
        ui.wait('Choose model', at)
        at = ui.send(b'\x1b[B\r')
        ui.wait('Model ID', at)
        at = ui.send('sample-model\r')
        ui.wait('sample-model', at)
        at = ui.send(b'\x13')
        ui.wait('Choose session', at)
        at = ui.send(b'\x1b[B\x1b[B\r')
        ui.wait('What happens if I close the reader', at)
        at = ui.send(b'\x0f')
        ui.wait('Choose project', at)
        at = ui.send(b'\x1b[B\x1b[B\r')
        ui.wait('Show me how notes are organized.', at)
        at = ui.send(b'\x1b[<0;48;1M\x1b[<0;48;1m')
        ui.wait('Agent topology', at)
        ui.wait('Notebook layout', at)
        at = ui.send(b'\x1b[<0;5;7M\x1b[<0;5;7m')
        ui.wait('Choose session', at)
        at = ui.send(b'\x1b')
        ui.wait('Agent topology', at)
        assert CANVAS_CLEAR in ui.data and b'\x1b[0;39;49m' in ui.data
        at = ui.send(b'\x07')
        ui.wait('Select text: drag, then copy', at)
        at = ui.send(b'\x1b')
        ui.wait('Agent topology', at)
        at = ui.send(b'\x1b]11;rgb:ffff/fafa/f0f0\x07')
        ui.wait('Agent topology', at)
        for style in [LIGHT_INK, '48;2;239;242;248', '38;2;171;181;199']:
            ui.wait(style, at)

        latencies = []
        for key, marker in [(b'\x1b[B', 'Review persistence'), (b'j', 'Compose a focused'),
                            (b'\x1b[A', 'Review persistence'), (b'1', 'Shape the reading')]:
            started = time.monotonic()
            at = ui.send(key)
            ui.wait(marker, at)
            latencies.append(round((time.monotonic() - started) * 1000, 3))
        assert max(latencies) < 500, f'selection latency regressed: {latencies} ms'
        at = ui.send(b'\x1b[<0;106;13M\x1b[<0;106;13m')
        ui.wait('Review persistence', at)
        at = ui.send(b'\x1b[<65;75;20M')
        ui.wait('Compose a focused', at)
        at = ui.send('5')
        ui.wait('Waiting for engine', at)
        ui.send(' ')
        for _ in range(5): ui.pump()
        before = len(ui.data)
        for _ in range(4): ui.pump()
        assert not ui.data[before:].replace(BACKGROUND_QUERY.encode(), b''), 'paused demo continues writing frames'
        # Focus is an actual event; a paused view does not poll for theme changes.
        focus = ui.send(b'\x1b[I')
        ui.wait(BACKGROUND_QUERY, focus)
        at = ui.send(b'\x1b]11;rgb:10/18/20\x1b\\')
        ui.wait('Waiting for engine', at)
        for style in [DARK_INK, '48;2;27;34;48', '38;2;75;88;112']:
            ui.wait(style, at)
        at = ui.send(' ')
        fcntl.ioctl(ui.slave, termios.TIOCSWINSZ, struct.pack('HHHH', 24, 80, 0, 0))
        os.kill(ui.process.pid, signal.SIGWINCH)
        ui.wait('Agent topology', at)
        ui.wait('Latest output', at)
        ui.send('q')
        record('demo', dict(ui.finish(), selection_ms=latencies))
    finally: ui.close()


def typing(ui):
    latencies = []
    draft = ''
    start = len(ui.data)
    for character in 'typing42':
        draft += character
        before = time.monotonic()
        at = ui.send(character)
        ui.wait(draft, at)
        latencies.append(round((time.monotonic() - before) * 1000, 3))
        # Both test terminals have a 100-cell composer with a 3-cell prompt.
        assert ' ▸ \x1b[97X'.encode() in ui.data[at:], 'typing changed the draft background width'
    size = len(ui.data) - start
    clears = ui.data[start:].count(b'\x1b[2J')
    assert clears == 0, 'typing repainted the entire conversation'
    assert max(latencies) < 250, f'typing latency regressed: {latencies} ms'
    for keys, marker in [(b'\x1b[D', 'typing4▏2'), (b'\x7f', 'typing▏2'),
                         (b'\x1b[3~', 'typing▏'), (b'\x1b[H', '▏typing'),
                         (b'\x1b[F', 'typing▏'), ('鹈鹕e\u0301', 'typing鹈鹕e\u0301▏'),
                         (b'\x7f', 'typing鹈鹕▏')]:
        at = ui.send(keys)
        left, _, right = marker.partition('▏')
        if right:
            ui.wait_caret(left + right, len(left), at)
        else:
            ui.wait(left, at)
    at = ui.send(b'\x15')
    ui.wait('\x1b[?25h', at)
    return {'key_ms': latencies, 'output_bytes': size, 'screen_clears': clears}


def paste_navigation(ui):
    # A paste can share an event batch with the first cursor movement.
    at = ui.send(b'\x1b[200~abcdef\r\nx\r\n12345\x1b[201~\x1b[A')
    ui.wait_caret('x', 1, at)
    ui.wait_caret('abcdef', 5, ui.send(b'\x1b[A'))
    ui.wait_caret('12345', 5, ui.send(b'\x1b[B\x1b[B'))
    ui.wait_caret('abcdef', 2, ui.send(b'\x1b[<0;36;44M\x1b[<0;36;44m'))
    ui.wait_caret('ab!cdef', 3, ui.send('!'))
    ui.wait(' Message Nomo', ui.send(b'\x15'))
    # A full soft-wrapped row and a partial row at the 132-column test size.
    at = ui.paste('a' * 97 + '鹈e\u0301')
    ui.wait_caret('鹈e\u0301', 3, at)
    ui.wait_caret('a' * 97, 3, ui.send(b'\x1b[A'))
    ui.wait_caret('鹈e\u0301', 3, ui.send(b'\x1b[B'))
    ui.wait_caret('鹈e\u0301', 2, ui.send(b'\x1b[D'))
    ui.wait(' Message Nomo', ui.send(b'\x15'))


def long_draft(ui):
    at = ui.paste('draft ' * 200 + 'tail')
    ui.wait('tail', at)
    before = time.monotonic()
    at = ui.send('x')
    ui.wait('tailx', at)
    elapsed = round((time.monotonic() - before) * 1000, 3)
    at = ui.send(b'\x15')
    ui.wait('\x1b[?25h', at)
    return {'characters': 1205, 'key_ms': elapsed}


def live():
    server = ThreadingHTTPServer(('127.0.0.1', 0), Model); server.requests = []
    threading.Thread(target=server.serve_forever, daemon=True).start()
    environment = {'NOMO_MODEL_BASE_URL': f'http://127.0.0.1:{server.server_port}/v1',
                   'NOMO_MODEL_ALLOW_PRIVATE': 'true',
                   'MINIMAX_API_KEY': 'synthetic-local-only'}
    ui = Terminal('live', 'live', ['--workspace', '/project'], environment)
    try:
        ui.wait('READY')
        ui.wait(BACKGROUND_QUERY)
        at = ui.send(b'\x1b]11;rgb:fff/fff/fff\x1b\\')
        ui.wait(LIGHT_INK, at)
        ui.wait('48;2;220;225;249', at)
        assert CANVAS_CLEAR in ui.data[at:]
        at = ui.send(b'\t')
        ui.wait('Agent topology', at)
        ui.wait('48;2;220;225;249', at)
        at = ui.send(b'\t')
        ui.wait('READY', at)
        ui.command('/rename 鹈鹕 café', '[SESSION] native-0 · 鹈鹕 café')
        ui.command('/read note.txt', 'unicode-file: 鹈鹕 café')
        ui.wait('unicode-file: 鹈鹕 café')
        at = ui.send('/exec ["/bin/sh","-c","printf \'pty-ok\\n\'"]\r')
        ui.wait('Type `yes` to approve:', at)
        ui.paste('yes', framed=False)
        ui.command('', '[JOB    ]')
        ui.wait('READY', at)
        at = ui.send('/resume\r')
        ui.wait('? Conversation number or ID', at)
        ui.wait(' Your answer…', at)
        ui.command('1')
        paste_navigation(ui)
        # Select the second of two identical words by its displayed position.
        at = ui.paste('abc abc tail')
        ui.wait('abc abc tail', at)
        started = time.monotonic()
        at = ui.send(b'\x1b[<0;38;46M\x1b[<32;41;46M\x1b[<0;41;46m')
        ui.expect_copy('abc', at)
        released = time.monotonic()
        at = ui.command_shortcut('c')
        ui.expect_copy('abc', at)
        copied = time.monotonic()
        at = ui.command_shortcut('x')
        ui.expect_copy('abc', at)
        ui.wait_caret('abc  tail', 4, at)
        record('selection_ms', {'drag_to_clipboard_request': round((released - started) * 1000),
                                'command_c_to_clipboard_request': round((copied - released) * 1000),
                                'command_x_to_draft_paint': round((time.monotonic() - copied) * 1000)})
        at = ui.send(b'\x1a')
        ui.wait('abc abc tail', at)
        at = ui.paste(' abc  ')
        ui.wait('abc abc tail abc  ', at)
        at = ui.send(b'\x15')
        ui.wait(' Message Nomo', at)
        at = ui.paste('A\t鹈鹕\nsecond')
        ui.wait('second', at)
        at = ui.send(b'\x1b[<0;35;45M\x1b[<32;36;46M\x1b[<0;36;46m')
        ui.expect_copy('\t鹈鹕\nse', at)
        at = ui.command_shortcut('x')
        ui.expect_copy('\t鹈鹕\nse', at)
        ui.wait_caret('Acond', 1, at)
        at = ui.send(b'\x1a')
        ui.wait('second', at)
        at = ui.send(b'\x15')
        ui.wait(' Message Nomo', at)
        at = ui.paste('code 鹈鹕')
        ui.wait('code 鹈鹕', at)
        at = ui.send(b'\x01\x03')
        ui.expect_copy('code 鹈鹕', at)
        at = ui.send(b'\x18')
        ui.expect_copy('code 鹈鹕', at)
        ui.wait(' Message Nomo', at)
        at = ui.send(b'\x1a')
        ui.wait('code 鹈鹕', at)
        at = ui.send(b'\x19')
        ui.wait(' Message Nomo', at)
        at = ui.paste('x' * 150)
        ui.wait('x' * 53, at)
        assert b'\x1b[45;31H' in ui.data[at:] and b'\x1b[46;31H' in ui.data[at:]
        at = ui.send(b'\x15')
        ui.wait(' Message Nomo', at)
        at = ui.send(b'\x07')
        ui.wait('Select text: drag, then copy', at)
        at = ui.paste(PROMPT.replace('\n', '\r\n', 1).replace('\n    line_1', '\r    line_1'))
        ui.wait('不要修改文件。', at)
        assert not server.requests
        for _ in range(3):
            at = ui.send(b'\x1b[<64;60;43M')
        ui.wait('请只回复测试确认。', at)
        at = ui.send(b'\x1b[6~')
        ui.wait('不要修改文件。', at)
        at = ui.send(b'\x1b[F')
        ui.send(b'!')
        ui.wait('不要修改文件。!', at)
        sent_at = time.monotonic()
        at = ui.send(b'\r')
        ui.wait('You', at)
        ui.wait('GUI native conversation verified', at)
        record('model_latency', {'submit_to_local_provider_ms': round((server.received_at - sent_at)*1000),
                                 'local_provider_to_paint_ms': round((time.monotonic() - server.received_at)*1000)})
        ui.wait('READY', at)
        record('typing_with_history', typing(ui))
        assert len(server.requests) == 1
        assert json.loads(server.requests[0]['messages'][-1]['content'])['request'] == PROMPT + '!'
        at = ui.send(b'\x0e')
        ui.wait('native-1', at)
        ui.wait('What would you like to work on?', at)
        ui.wait('READY', at)
        server.answer = 'SHORT_REPLY_OK'
        sent_at = time.monotonic()
        at = ui.send('hello\r')
        ui.wait('SHORT_REPLY_OK', at)
        record('short_turn', {'submit_to_local_provider_ms': round((server.received_at - sent_at)*1000),
                              'local_provider_to_paint_ms': round((time.monotonic() - server.received_at)*1000)})
        ui.wait('READY', at)
        assert len(server.requests) == 2
        at = ui.send(b'\x13')
        ui.wait('Choose session', at)
        ui.wait('Enter open', at)
        indexed = bytes(ui.data[at:]).split(b'Choose session')[-1]
        names = re.findall(rb'(native-[01])', indexed)
        position = names.index(b'native-0') + 1
        at = ui.send(b'\x1b[B' * position + b'\r')
        ui.wait('GUI native conversation verified', at)
        ui.wait('鹈鹕 café', at)
        ui.wait('READY', at)
        ui.send(b'\x11')
        record('live', ui.finish())
    finally:
        ui.close(); server.shutdown()
    restored = Terminal('restored', 'live', ['--workspace', '/project'], environment)
    try:
        restored.wait('READY')
        restored.wait('GUI native conversation verified')
        restored.wait('鹈鹕 café')
        restored.send(b'\x11')
        record('restored', restored.finish())
    finally: restored.close()
    record('requests', {'local_provider': len(server.requests), 'external_provider': 0})


def conversation_controls():
    class InterruptibleModel(Model):
        def do_POST(self):
            try:
                super().do_POST()
            except (BrokenPipeError, ConnectionResetError):
                # Stopping the turn also closes its in-flight HTTP connection.
                pass

    server = ThreadingHTTPServer(('127.0.0.1', 0), InterruptibleModel)
    server.conversation_title = 'Test conversation'
    server.requests = []
    server.response_gate = threading.Event()
    server.answer = 'Reply from the local fixture.'
    threading.Thread(target=server.serve_forever, daemon=True).start()
    environment = {'NOMO_MODEL_BASE_URL': f'http://127.0.0.1:{server.server_port}/v1',
                   'NOMO_MODEL_ALLOW_PRIVATE': 'true', 'MINIMAX_API_KEY': 'synthetic'}
    ui = Terminal('conversation-controls', 'live', ['--workspace', '/project'], environment)
    try:
        ui.wait('READY')
        at = ui.send('Read @no\t')
        ui.wait('Mention a project file', at)
        ui.wait('note.txt', at)
        at = ui.send(b'\r')
        ui.wait('Read @note.txt ', at)
        ui.send(b'\x15')
        at = ui.send('/res')
        ui.wait('Tab complete', at)
        at = ui.send(b'\t')
        ui.wait('/resume ', at)
        ui.send(b'\x15')
        at = ui.send('First request\r')
        ui.wait('Thinking…', at)
        at = ui.send('Follow-up request\r')
        ui.wait('2 turns', at)
        at = ui.send('My draft')
        ui.wait('My draft', at)
        deadline = time.monotonic() + 35
        while len(server.requests) < 2 and time.monotonic() < deadline:
            ui.pump()
        assert len(server.requests) == 2
        server.response_gate.set()
        ui.wait('READY', at)
        assert 'Follow-up request' in json.dumps(server.requests[1])
        assert 'My draft' not in json.dumps(server.requests)
        at = ui.send(b'\x1b[A')
        ui.wait('Follow-up request', at)
        at = ui.send(b'\x1b[A')
        ui.wait('First request', at)
        at = ui.send(b'\x1b[B\x1b[B')
        ui.wait('My draft', at)
        ui.send(b'\x03')  # clear just the draft
        server.response_gate.clear()
        at = ui.send('Interrupt this turn\r')
        ui.wait('Thinking…', at)
        deadline = time.monotonic() + 10
        while len(server.requests) < 3 and time.monotonic() < deadline:
            ui.pump()
        assert len(server.requests) == 3
        at = ui.send('Cancel just this follow-up\r')
        deadline = time.monotonic() + 20
        while len(server.requests) < 4 and time.monotonic() < deadline:
            ui.pump()
        assert len(server.requests) == 4
        at = ui.send(b'\x1b')
        ui.wait('You stopped this turn.', at)
        server.response_gate.set()
        ui.wait('Reply from the local fixture.', at)
        ui.wait('READY', at)
        ui.send(b'\x11')
        record('conversation-controls', dict(ui.finish(), local_requests=4, external_requests=0))
    finally:
        server.response_gate.set()
        ui.close()
        server.shutdown()


def click_other_session(ui):
    from gui_scroll_probe import wait_for

    selected = re.compile(rb'\x1b\[(10|11);2H(?:\x1b\[[0-9;]*m)*' + '▎ '.encode())
    def selected_row():
        return selected.search(ui.data, max(0, ui.data.rfind(CANVAS_CLEAR)))
    wait_for(ui, selected_row)
    row = 11 if selected_row()[1] == b'10' else 10
    return ui.send(f'\x1b[<0;8;{row}M\x1b[<0;8;{row}m')


def switch_during_generation():
    server = ThreadingHTTPServer(('127.0.0.1', 0), Model)
    server.requests = []
    server.gates = {2: threading.Event(), 5: threading.Event()}
    server.conversation_title = 'Test conversation'
    # Long destinations exercise delivery before the archive finishes while
    # keeping the rendered conversation short enough to check session routing.
    server.answers = {1: 'Saved conversation B history', 4: 'Fresh C completed'}
    for request, label in [(2, 'A'), (3, 'B')]:
        url = 'https://example.org/' + (label + '/') * 1024
        server.answers[request] = f'[Only {label} completed]({url})'
    server.answer = 'Synthetic completion'
    threading.Thread(target=server.serve_forever, daemon=True).start()
    env = {'NOMO_MODEL_BASE_URL': f'http://127.0.0.1:{server.server_port}/v1',
           'NOMO_MODEL_ALLOW_PRIVATE': 'true', 'MINIMAX_API_KEY': 'synthetic'}
    ui = Terminal('switch-busy', 'live', ['--workspace', '/project'], env)

    try:
        ui.wait('READY')
        ui.command('Seed B', server.answers[1])
        ui.command('/new Origin A')
        at = ui.send('Origin-only prompt\r')
        ui.wait('Thinking…', at)
        deadline = time.monotonic() + 20
        while len(server.requests) < 2 and time.monotonic() < deadline:
            ui.pump()
        assert len(server.requests) == 2
        at = click_other_session(ui)
        ui.wait('Saved conversation B history', at, timeout=20)
        ui.wait('READY', at)
        at = ui.send('Follow-up for B\r')
        # A's HTTP response stays blocked until B finishes on screen.
        ui.wait('Only B completed', at, timeout=35)
        ui.wait('READY', at)
        copied = ui.send('/copy\r')
        ui.expect_copy(server.answers[3], copied)
        assert len(server.requests) == 3
        target = json.dumps(server.requests[2]['messages'])
        assert 'Follow-up for B' in target and 'Seed B' in target and 'Origin-only prompt' not in target
        at = click_other_session(ui)
        ui.wait('Origin-only prompt', at)
        ui.wait('Thinking…', at)
        assert b'Only B completed' not in ui.data[at:]
        at = ui.send(b'\x0e')
        ui.wait('native-2', at, timeout=20)
        ui.wait('READY', at)
        ui.command('Fresh C prompt', 'Fresh C completed')
        third = json.dumps(server.requests[3]['messages'])
        assert 'Fresh C prompt' in third and 'Seed B' not in third and 'Origin-only prompt' not in third
        assert all(req.get('max_tokens') == 131072 for req in server.requests)
        at = ui.send('/resume native-1\r')
        ui.wait('Origin-only prompt', at)
        ui.wait('Thinking…', at)
        server.gates[2].set()
        ui.wait('Only A completed', at)
        ui.wait('READY', at)
        copied = ui.send('/copy\r')
        ui.expect_copy(server.answers[2], copied)
        # A permission prompt from A must restore A before lending the terminal to the Host.
        server.command_requests = (5,)
        server.gate = threading.Event()
        server.gate.set()
        at = ui.send('Approval belongs to A\r')
        ui.wait('Thinking…', at)
        at = ui.send('/resume native-0\r')
        ui.wait('Saved conversation B history', at)
        at = len(ui.data)
        server.gates[5].set()
        ui.wait('Type `yes` to approve:', at, timeout=25)
        approval = ui.data[at:]
        assert b'Approval belongs to A' in approval and b'native-1' in approval
        assert approval.index(b'native-1') < approval.index(b'Approval requested')
        # The Host owns input until the answer arrives. A quiet approval must
        # not wake the conversation workers, issue timer sleeps or reread stdin.
        time.sleep(0.15)
        idle_start = time.time_ns() // 1000
        time.sleep(0.5)
        idle_end = time.time_ns() // 1000
        ui.command('yes', 'Synthetic completion')
        ui.send(b'\x11')
        result = ui.finish()
        trace = json.loads((OUT / 'switch-busy.trace.json').read_text())
        idle_calls = [e['qualified_action'] for e in trace['events'] if e['kind'] == 'host_request_started'
                      and idle_start < e['started_at_unix_micros'] < idle_end]
        assert not idle_calls, idle_calls
        record('switch-during-generation', dict(result, approval_idle_host_calls=len(idle_calls),
               local_requests=len(server.requests), completed_while_A_blocked=["existing B", "new C"]))
    finally:
        for gate in server.gates.values():
            gate.set()
        ui.close()
        server.shutdown()


def busy():
    class WaitingModel(Model):
        def do_POST(self):
            self.server.requests.append(json.loads(self.rfile.read(int(self.headers['Content-Length']))))
            self.server.gate.wait()

    server = ThreadingHTTPServer(('127.0.0.1', 0), WaitingModel)
    server.requests = []
    server.gate = threading.Event()
    threading.Thread(target=server.serve_forever, daemon=True).start()
    environment = {'NOMO_MODEL_BASE_URL': f'http://127.0.0.1:{server.server_port}/v1',
                   'NOMO_MODEL_ALLOW_PRIVATE': 'true', 'MINIMAX_API_KEY': 'synthetic-unused'}
    ui = Terminal('busy', 'live', ['--workspace', '/project'], environment)
    try:
        ui.wait('READY')
        at = ui.send('Wait for the synthetic provider.\r')
        ui.wait('Thinking…', at)
        deadline = time.monotonic() + 30
        while not server.requests and time.monotonic() < deadline:
            ui.pump()
        assert len(server.requests) == 1
        assert not server.gate.is_set()
        ui.send(b'\x11')
        result = ui.finish()
        assert b'"host_request_started"' not in ui.data[ui.data.rfind(b'\x1b[?1049l'):]
        record('busy', dict(result, model_requests=1, quit_while_provider_waiting=True))
    finally:
        ui.close()
        server.gate.set()
        server.shutdown()

    restored = Terminal('interrupted', 'live', ['--workspace', '/project'], environment)
    try:
        restored.wait('RECOVERY REQUIRED')
        at = restored.send('saved-draft\r')
        restored.wait('Recover previous turn', at)
        at = restored.send(b'\x1b')
        restored.wait('saved-draft', at)
        at = restored.send(b'\x12')
        restored.wait('native-0-run-0', at)
        restored.wait('Enter close record', at)
        at = restored.send(b'\r')
        restored.wait('READY', at)
        restored.wait('saved-draft', at)
        restored.send(b'\x11')
        record('interrupted', restored.finish())
        report = json.loads((OUT / 'interrupted.trace.json').read_text())
        assert not any(event.get('request_kind') == 'model' for event in report['events'])
    finally:
        restored.close()


def tool():
    server = ThreadingHTTPServer(('127.0.0.1', 0), Model)
    server.requests = []
    server.conversation_title = 'Command retry'
    server.command_requests = (1, 3)
    server.failures = {4: (503, {'error': {'message': 'Temporarily unavailable'}})}
    server.answers = {5: 'RETRY_AFTER_COMMAND_OK'}
    server.gate = threading.Event()
    server.answer = '\n'.join(f'Interaction transcript line {i:03d}' for i in range(80)) + '\nMODEL_TOOL_VERIFIED'
    threading.Thread(target=server.serve_forever, daemon=True).start()
    environment = {'NOMO_MODEL_BASE_URL': f'http://127.0.0.1:{server.server_port}/v1',
                   'NOMO_MODEL_ALLOW_PRIVATE': 'true', 'MINIMAX_API_KEY': 'synthetic-unused'}
    ui = Terminal('tool', 'live', ['--workspace', '/project'], environment)
    try:
        ui.wait('READY')
        at = ui.send('Run the synthetic printf command, then report its result.\r')
        ui.wait('You', at)
        ui.wait('Thinking…', at)
        ui.wait('1.0s', at)
        deadline = time.monotonic() + 120
        while not server.requests and time.monotonic() < deadline:
            ui.pump()
        assert len(server.requests) == 1
        at = ui.send('queued draft')
        ui.wait('queued draft', at)
        assert not server.gate.is_set()
        server.gate.set()
        ui.wait('Type `yes` to approve:', at)
        assert b'"program":"/bin/sh"' in ui.data[at:]
        assert b'printf model-tool-ok' in ui.data[at:]
        assert b'Tool requested' in ui.data[at:]
        assert b'command \xc2\xb7 /bin/sh -c printf model-tool-ok' in ui.data[at:]
        ui.command('yes', 'MODEL_TOOL_VERIFIED')
        assert len(server.requests) == 2
        assert 'model-tool-ok' in json.dumps(server.requests[-1])
        assert 'queued draft' not in json.dumps(server.requests[-1])
        ui.wait('Completed in', at)
        at = ui.send(b'\x1b[<64;45;20M')
        ui.wait('Interaction transcript line 043', at)
        # The final Markdown frame can arrive after READY and before the
        # wheel repaint. Inspect only the frame containing the scrolled rows.
        first = ui.data.index(b'Interaction transcript line 043', at)
        ui.wait('Interaction transcript line 078', first)
        assert b'MODEL_TOOL_VERIFIED' not in ui.data[first:]
        top = re.search(rb'\x1b\[5;31H\x1b\[[0-9;]*mInteraction transcript line (\d+)', ui.data[at:])
        assert top, 'missing first visible row after scrolling'
        at = ui.send(b'\x1b[<0;59;5M\x1b[<32;61;5M\x1b[<0;61;5m')
        ui.expect_copy(top[1].decode(), at)
        # Release copies once. Incremental paints can leave the footer untouched.
        ui.wait('\x1b[5;59H\x1b[0;7m' + top[1].decode(), at, timeout=5)
        # Scroll the selected line out of view, then back. Wheel input must
        # preserve its buffer anchor and must never write the clipboard again.
        after_copy = len(ui.data)
        at = ui.send(b'\x1b[<65;45;20M')
        ui.wait('MODEL_TOOL_VERIFIED', at)
        at = ui.send(b'\x1b[<64;45;20M')
        ui.wait('\x1b[5;59H\x1b[0;7m' + top[1].decode(), at)
        at = ui.send(b'\x1b[<64;45;20M')
        ui.wait('\x1b[8;59H\x1b[0;7m' + top[1].decode(), at)
        assert b'\x1b]52;;' not in ui.data[after_copy:]
        at = ui.send(b'\x1b[<0;59;8M\x1b[<0;59;8m')
        ui.wait('\x1b[8;31H\x1b[0m', at)
        # Return to the original transcript position for the next gesture.
        at = ui.send(b'\x1b[<65;45;20M')
        ui.wait('Interaction transcript line 043', at)
        at = ui.send(b'\x1b[<65;45;20M')
        ui.wait('MODEL_TOOL_VERIFIED', at)
        at = ui.send(b'\x1b[<0;31;12M\x1b[<32;41;12M\x1b[<0;41;12m')
        ui.expect_copy('Interaction', at)
        ui.command_shortcut('x')  # Transcript text remains selectable and read-only.
        at = ui.command_shortcut('c')
        ui.expect_copy('Interaction', at)
        at = ui.send(b'\x1b[<0;104;45M\x1b[<0;104;45m')
        ui.wait('Choose model', at)
        at = ui.send(b'\x1b[<0;40;11M\x1b[<0;40;11m')
        ui.wait('MODEL_TOOL_VERIFIED', at)
        at = ui.send(b'\x1b[<0;5;46M\x1b[<0;5;46m')
        ui.wait('Run activity', at)
        at = ui.send(b'\x1b[<0;5;46M\x1b[<0;5;46m')
        ui.wait('Conversation', at)
        at = ui.send(b'\x1b[<0;5;7M\x1b[<0;5;7m')
        ui.wait('Choose session', at)
        at = ui.send(b'\x1b[<0;40;8M\x1b[<0;40;8m')
        ui.wait('MODEL_TOOL_VERIFIED', at)
        ui.wait('READY', at)
        assert len(server.requests) == 2, 'mouse navigation submitted a model request'
        at = ui.send(b'\x15')
        ui.wait('\x1b[?25h', at)
        at = ui.send('Run the synthetic command again.\r')
        ui.wait('Type `yes` to approve:', at)
        ui.command('yes', 'RETRY_AFTER_COMMAND_OK')
        assert len(server.requests) == 5
        assert server.requests[3]['messages'] == server.requests[4]['messages']
        assert 'model-tool-ok' in json.dumps(server.requests[-1]['messages'])
        assert b'Tool requested' in ui.data[at:] and b'Tool returned' in ui.data[at:]
        assert 'command · exit 0'.encode() in ui.data
        ui.send(b'\x11')
        record('tool', dict(ui.finish(), model_requests=5, native_approvals=2,
                           recovered_after_tool=True,
                           input_while_model_waiting=True, draft_not_submitted=True,
                           thinking_timer=True, completed_duration=True, mouse_wheel=True,
                           drag_copy=True, mouse_model_picker=True, mouse_activity=True,
                           mouse_session_picker=True))
    finally:
        server.gate.set()
        ui.close()
        server.shutdown()


def recovery():
    server = ThreadingHTTPServer(('127.0.0.1', 0), Model)
    server.requests = []
    server.conversation_title = 'Model recovery'
    usage = {'prompt_tokens': 100, 'completion_tokens': 30, 'total_tokens': 130}
    def response(reason, **fields):
        return (200, {'choices': [{'message': {'role': 'assistant', **fields}, 'finish_reason': reason}],
                      'usage': usage})

    rejected = {'error': {'message': 'Synthetic provider error'}}
    cases = [
        ('Authentication', (401, rejected), 'HTTP 401'),
        ('Rate limit', (429, rejected), 'HTTP 429'),
        ('Service unavailable', (503, rejected), 'HTTP 503'),
        ('Connection closed', 'disconnect', 'could not be reached'),
        ('Request timed out', 'timeout', 'request timed out'),
        ('Malformed JSON', (200, b'{'), 'invalid response'),
        ('Blank answer', response('stop', content='   '), 'empty reply'),
        ('Refusal', response('content_filter', content=None), 'declined to generate'),
        ('Unknown tool', response('tool_calls', content=None, tool_calls=[{'id': 'unknown',
            'type': 'function', 'function': {'name': 'not_a_real_tool', 'arguments': '{}'}}]),
            'invalid tool request'),
        ('Truncation', response('length', content='unfinished'), 'reached its output limit'),
    ]
    transient = {'Rate limit', 'Service unavailable', 'Connection closed', 'Request timed out'}
    server.failures = {}
    for label, reply, _ in cases:
        server.failures[len(server.failures) + 1] = reply
        if label in transient:
            server.failures[len(server.failures) + 1] = reply
    team = len(server.failures) + 1
    server.pty_calls = {team: ('delegate_team', {'mode': 'map_reduce', 'mission': 'Compare designs.',
                                               'briefs': ['Review A.', 'Review B.']})}
    server.failures.update({team + 1: (429, rejected), team + 2: (503, rejected), team + 4: (402, rejected)})
    server.answer = 'RECOVERY_OK'
    threading.Thread(target=server.serve_forever, daemon=True).start()
    environment = {'NOMO_MODEL_BASE_URL': f'http://127.0.0.1:{server.server_port}/v1',
                   'NOMO_MODEL_ALLOW_PRIVATE': 'true', 'MINIMAX_API_KEY': 'synthetic-unused'}
    environment.update(ETAS_HOST_MODEL_REQUEST_DEADLINE_MS='1500', ETAS_HOST_MODEL_CONNECT_TIMEOUT_MS='1000')
    ui = Terminal('recovery', 'live', ['--workspace', '/project'], environment)
    def rendered_since(offset):
        # Wrapped JSON fields and paths may contain cursor and style sequences.
        return re.sub(rb'\x1b\[[0-9;?]*[a-zA-Z]', b'', ui.data[offset:])

    try:
        ui.wait('READY')
        for label, _, expected in cases:
            before = len(server.requests)
            at = ui.send(label + ' synthetic request\r')
            ui.wait(expected, at)
            ui.wait('READY', at)
            assert b'\x1b[?1049l' not in ui.data[at:]
            assert b'RECOVERY REQUIRED' not in ui.data[at:]
            assert len(server.requests) - before == (2 if label in transient else 1), label
        at = ui.send('Compare the two designs.\r')
        ui.wait('No agent returned a result.', at)
        ui.wait('HTTP 429', at)
        ui.wait('HTTP 503', at)
        ui.wait('READY', ui.data.index(b'No agent returned a result.', at))
        assert len(server.requests) == team + 2, 'a failed team triggered another request'
        assert b'Synthetic provider error' not in ui.data[at:]
        at = ui.send('Final explicit synthetic request\r')
        ui.wait('RECOVERY_OK', at)
        ui.wait('READY', at)
        fcntl.ioctl(ui.slave, termios.TIOCSWINSZ, struct.pack('HHHH', 48, 200, 0, 0))
        at = ui.send('/runs\r')
        ui.wait('"recovery_event"', at)
        ui.wait('READY', ui.data.index(b'"recovery_event"', at))
        assert b'"phase":"failed"' in rendered_since(at)
        at = ui.send('/compact\r')
        ui.wait('Model error', at)
        ui.wait('HTTP 402', at)
        ui.wait('READY', at)
        assert b'Summary saved' not in ui.data[at:]
        Path('/project/.nomo.toml').write_text('[project]\nmax_output_tokens = 4096\n')
        at = ui.send('Check the configured output limit\r')
        for program in [b'/bin/taplo', b'/usr/bin/jq']:
            ui.wait('Type `yes` to approve:', at)
            approval = rendered_since(at)
            assert program in approval and b'max_output_tokens' in approval
            at = ui.send('yes\r')
        ui.wait('Set max_output_tokens to 131072', at)
        ui.wait('READY', at)
        ui.send(b'\x11')
        record('recovery', ui.finish())
        trace = json.loads((OUT / 'recovery.trace.json').read_text())
        assert any(event['outcome'].get('code') == 'ProviderRejected' for event in trace['events']
                   if event['kind'] == 'host_request_finished')
    finally:
        ui.close()
        server.shutdown()
    restored = Terminal('restored', 'live', ['--workspace', '/project'], environment)
    try:
        restored.wait('READY')
        restored.wait('Model error')
        restored.wait('No agent returned a result.')
        restored.wait('HTTP 503')
        restored.wait('RECOVERY_OK')
        restored.send(b'\x11')
        record('restored', restored.finish())
    finally:
        restored.close()
    assert len(server.requests) == team + 4
    record('requests', {'local_provider': len(server.requests), 'external_provider': 0, 'model_retries': len(transient)})


def models():
    global OUT
    root = Path(__file__).resolve().parents[1]
    OUT = evidence = Path(tempfile.mkdtemp(prefix='nomo-gui-models-'))
    for name in ['project', 'state', 'cache']:
        (evidence / name).mkdir()
    print(f'Evidence: {evidence}', flush=True)
    server = ThreadingHTTPServer(('127.0.0.1', 0), Model)
    server.requests = []
    server.gates = {3: threading.Event()}
    server.conversation_title = 'New conversation'
    server.answers = {3: "Second session answered", 4: "First session answered again"}
    # Exact malformed outer envelope observed with the compatible provider.
    body = 'Readable reply · 鹈鹕 café\n\n- Explore files\n- Edit code'
    server.answer = '{"text": "' + json.dumps({'type': 'text', 'text': body}, ensure_ascii=False, separators=(',', ':')) + '"}'
    threading.Thread(target=server.serve_forever, daemon=True).start()
    environment = {'NOMO_MODEL_BASE_URL': f'http://host.docker.internal:{server.server_port}/v1',
                   'NOMO_MODEL_NAME': 'model-a', 'NOMO_MODEL_CHOICES': 'model-a,model-b,model-c',
                   'NOMO_MODEL_ALLOW_PRIVATE': 'true', 'MINIMAX_API_KEY': 'synthetic-unused',
                   'NOMO_MODEL_API_KEY': '', 'NOMO_MODEL_API_KEY_FILE': '',
                   'NOMO_NATIVE_STATE': str(evidence / 'state'),
                   'NOMO_GUI_CACHE_DIR': os.environ.get('NOMO_TEST_APP_CACHE', str(evidence / 'cache'))}
    ui = Terminal('models', 'live', [], environment,
                  command=[str(root / 'gui/run'), str(evidence / 'project')], cwd=root)
    try:
        ui.wait('READY')
        ui.wait(' Model model-a')
        ui.wait('model-a')
        ui.command('Hello', 'Readable reply · 鹈鹕 café')
        ui.wait('Explore files')
        ui.wait('Edit code')
        ui.wait('READY')
        assert b'"type":"text"' not in ui.data and b'{"text":' not in ui.data
        at = ui.send('saved model draft')
        ui.wait('saved model draft', at)
        at = ui.send(b'\x1b[<0;104;45M\x1b[<0;104;45m')
        ui.wait('Choose model', at)
        ui.wait('model-b', at)
        ui.wait(environment['NOMO_MODEL_BASE_URL'], at)
        at = ui.send('MODEL-B')
        ui.wait('Filter: MODEL-B', at)
        ui.wait('› model-b', at)
        at = ui.send(b'\r')
        ui.wait('READY', at)
        ui.wait('model-b', at)
        ui.wait('saved model draft', at)
        ui.wait('Readable reply · 鹈鹕 café', at)
        assert len(server.requests) == 1, 'switching the model generated a request'
        server.answer = '{"result":"ok"}'
        first_send = len(ui.data)
        ui.command('', '{"result":"ok"}')
        assert b'What would you like to work on?' not in ui.data[first_send:]
        assert b'OPENING SESSION' not in ui.data[first_send:]
        ui.wait('READY')
        assert [item['model'] for item in server.requests] == ['model-a', 'model-b']
        assert 'saved model draft' in json.dumps(server.requests[-1], ensure_ascii=False)
        at = ui.send('/model\r')
        ui.wait('Choose model', at)
        at = ui.send('model-c\r')
        ui.wait('READY', at)
        ui.wait(' Model model-c', at)
        ui.wait('{"result":"ok"}', at)
        times = re.findall(rb'\d{4}-\d\d-\d\d \d\d:\d\d:\d\d', ui.data[ui.data.rfind(CANVAS_CLEAR):])
        assert len(times) >= 4, 'both user and assistant messages need stored wall times'
        at = ui.send('/new Independent session\r')
        ui.wait(' Model model-a', at)
        ui.wait('READY', at)
        at = ui.send('Second session only\r')
        ui.wait('Thinking…', at)
        deadline = time.monotonic() + 30
        while len(server.requests) < 3 and time.monotonic() < deadline:
            ui.pump()
        assert len(server.requests) == 3
        traces = evidence / 'state/traces'
        browsing_hosts = set(traces.glob('run-*'))
        browsing_at = len(ui.data)
        rail_row = rb'\x1b\[(10|11);2H(?:\x1b\[[0-9;]*m)*'
        for model, marker in [('model-c', 'Readable reply · 鹈鹕 café'), ('model-a', 'Thinking…'),
                              ('model-c', 'Readable reply · 鹈鹕 café'), ('model-a', 'Thinking…')]:
            at = click_other_session(ui)
            ui.wait(' Model ' + model, at)
            ui.wait(marker, at)
        at = ui.send('/resume native-0\r')
        ui.wait(' Model model-c', at)
        ui.wait('READY', at)
        ui.wait('Readable reply · 鹈鹕 café', at)
        assert set(traces.glob('run-*')) == browsing_hosts
        assert len(server.requests) == 3
        frames = bytes(ui.data[browsing_at:]).split(CANVAS_CLEAR)[1:]
        assert len(frames) >= 4, 'expected a full frame for each sidebar switch'
        for frame in frames:
            sidebar = re.findall(rail_row + rb'([^\x1b]+)', frame)
            titles = b' '.join(title for _, title in sidebar)
            assert b'Independent session' in titles and b'New conversation' in titles, titles
        assert b'Type `yes` to approve:' not in ui.data
        assert b'\x1b[?1049l' not in ui.data
        assert times == re.findall(rb'\d{4}-\d\d-\d\d \d\d:\d\d:\d\d', ui.data[ui.data.rfind(CANVAS_CLEAR):])
        at = ui.send('Back in first session\r')
        ui.wait(server.answers[4], at)
        ui.wait('READY', at)
        assert not server.gates[3].is_set()
        assert [item['model'] for item in server.requests] == ['model-a', 'model-b', 'model-a', 'model-c']
        assert 'Second session only' not in json.dumps(server.requests[3])
        at = ui.send('/resume native-1\r')
        ui.wait('Thinking…', at)
        at = ui.send('/model\r')
        ui.wait('Choose model', at)
        at = ui.send('model-b\r')
        ui.wait(' Model model-b', at)
        server.answers[5] = 'Concurrent follow-up finished first'
        at = ui.send('Same session follow-up\r')
        ui.wait(server.answers[5], at)
        followup = json.dumps(server.requests[4])
        assert 'Second session only' in followup and 'Same session follow-up' in followup
        assert server.answers[3] not in followup and server.answers[4] not in followup
        assert server.requests[4]['model'] == 'model-b'
        assert set(traces.glob('run-*')) == browsing_hosts and len(browsing_hosts) == 1
        server.gates[3].set()
        ui.wait(server.answers[3], at)
        ui.wait('READY', at)
        at = ui.send('/resume native-0\r')
        ui.wait(server.answers[4], at)
        ui.wait('READY', at)
        server.pty_calls = {6: ('start_terminal', {'program': '/bin/sh', 'arguments': ['-c', 'printf ready; read line'], 'cols': 80, 'rows': 24}),
                            8: ('list_terminals', {})}
        server.answers.update({7: 'Terminal opened', 9: 'Terminal retained across turns'})
        at = ui.send('Open the synthetic terminal\r')
        ui.wait('Type `yes` to approve:', at)
        ui.command('yes', server.answers[7])
        ui.wait('READY', at)
        ui.command('List the terminal from this turn', server.answers[9])
        tools = [m for m in server.requests[8]['messages'] if m['role'] == 'tool']
        payload = json.dumps(tools, ensure_ascii=False)
        assert 'native-0-terminal-' in payload and 'live' in payload and 'running' in payload, payload
        terminal = json.loads(tools[-1]['content'])[0]['id']
        server.pty_calls[10] = ('read_terminal', {'terminal': terminal, 'offset': 5, 'wait_ms': 180})
        server.answers[11] = 'No new terminal output'
        ui.command('Read past the terminal output', server.answers[11])
        result = json.loads(next(m['content'] for m in reversed(server.requests[10]['messages']) if m['role'] == 'tool'))
        assert result['text'] == '' and result['next_offset'] == 5 and result['terminal']['total_bytes'] == 5, result
        server.pty_calls[12] = ('stop_terminal', {'terminal': terminal})
        server.answers[13] = 'Terminal stopped after its collector finished'
        at = ui.send('Stop the synthetic terminal\r')
        ui.wait('Type `yes` to approve:', at)
        ui.command('yes', server.answers[13])
        result = json.loads(next(m['content'] for m in reversed(server.requests[12]['messages']) if m['role'] == 'tool'))
        assert result['id'] == terminal and result['state'] in ('stopped', 'exited'), result
        assert all(r['model'] == 'model-c' for r in server.requests[5:])
        ui.send(b'\x11')
        record('models', dict(finish_launcher(ui, evidence), models_requested=[item['model'] for item in server.requests], browse_handoffs=0, sidebar_frames=len(frames), independent_sessions=True, restored_wall_times=True,
                             same_session_overlap=True, cross_model_overlap=True, draft_preserved=True,
                             conversation_preserved=True, text_envelope_unwrapped=True,
                             requested_json_preserved=True))
    finally:
        server.gates[3].set()
        ui.close(); server.shutdown()
    reopened = Terminal('remembered-model', 'live', [], environment,
                        command=[str(root / 'gui/run'), str(evidence / 'project')], cwd=root)
    try:
        reopened.wait('READY')
        at = reopened.send(b'\x10')
        reopened.wait('Current: model-c', at)
        reopened.send(b'\x1b\x11')
        record('remembered-model', finish_launcher(reopened, evidence))
    finally:
        reopened.close()
    record('requests', {'local_provider': len(server.requests), 'external_provider': 0})


def write_approval_recovery():
    global OUT
    root = Path(__file__).resolve().parents[1]
    OUT = evidence = Path(tempfile.mkdtemp(prefix='nomo-write-approval-'))
    project = evidence / 'project'
    project.mkdir()
    note = project / 'note.txt'
    note.write_text('original')
    print(f'Evidence: {evidence}', flush=True)
    server = ThreadingHTTPServer(('127.0.0.1', 0), Model)
    server.requests = []
    proposed = ''.join(f'Preview line {i:03} · 鹈鹕\n' for i in range(180)) + 'End of proposed file'
    server.pty_calls = {i: ('write_file', {'pathname': 'note.txt', 'content': content})
                        for i, content in enumerate(('first', proposed, 'third'), 1)}
    server.answer = 'Recovery result received.'
    threading.Thread(target=server.serve_forever, daemon=True).start()
    ui = Terminal('write-approval', 'live', [], {
        'NOMO_MODEL_BASE_URL': f'http://host.docker.internal:{server.server_port}/v1',
        'NOMO_MODEL_NAME': 'model-a', 'NOMO_MODEL_CHOICES': 'model-a',
        'NOMO_MODEL_ALLOW_PRIVATE': 'true', 'MINIMAX_API_KEY': 'synthetic-unused',
        'NOMO_MODEL_API_KEY': '', 'NOMO_MODEL_API_KEY_FILE': '', 'NOMO_NATIVE_STATE': str(evidence / 'state'),
    }, command=[str(root / 'gui/run'), str(project)], cwd=root)

    def answer(at, preview, decision):
        ui.wait('Type `yes` to approve:', at)
        # Docker may split the instruction and the answer field across PTY reads.
        ui.wait('\x1b[3D › \x1b8', at)
        prompt = ui.data[at:]
        assert prompt.index('Preparing prompt…'.encode()) < prompt.index(b'Type `yes` to approve:')
        assert preview.encode() in ui.data[at:], preview
        assert BACKGROUND_QUERY.encode() not in ui.data[at:], 'color reply could enter the Host approval line'
        start = len(ui.data)
        for key in decision + '\r':
            ui.send(key)
            ui.pump(0.05)
        return start

    try:
        ui.wait('Nomo · Opening workspace')
        opening_ms = round((time.monotonic() - ui.started) * 1000)
        ui.wait('READY')
        ready_ms = round((time.monotonic() - ui.started) * 1000)
        run, = (evidence / 'state/traces').glob('run-*')
        assert_prepared_tui(run)
        print('launcher', dict(opening_ms=opening_ms, ready_ms=ready_ms), flush=True)
        ui.command('/rename Backup checks', 'Backup checks')
        ui.command('/undo', 'There is no applied edit to undo.')
        at = ui.send('First write.\r')
        at = answer(at, '/bin/mkdir', 'yes')
        at = answer(at, '0-0.before', 'no')
        ui.wait('The Host did not authorize', at)
        ui.wait('READY', at)
        assert note.read_text() == 'original'

        at = ui.send('Second write.\r')
        at = answer(at, '/bin/mkdir', 'yes')
        at = answer(at, '0-0.before', 'yes')
        ui.wait('v full preview', at)
        assert b'Preview line 000' in ui.data[at:] and b'End of proposed file' not in ui.data[at:]
        at = ui.send('v')
        ui.wait('After · proposed file', at)
        at = ui.send(b'\x1b[<32;43;20M' * 12 + b'\t')
        ui.wait('Before · original file', at)
        redundant_previews = ui.data[at:].split('Before · original file'.encode())[0].count('After · proposed file'.encode())
        assert redundant_previews == 0, redundant_previews
        print('unchanged_preview_repaints', redundant_previews, flush=True)
        ui.wait('original', at)
        at = ui.send(b'\t')
        ui.wait('After · proposed file', at)
        for _ in range(30):
            if b'End of proposed file' in ui.data[at:]:
                break
            page = ui.send(b'\x1b[6~')
            ui.wait('Enter to answer', page)
        assert b'End of proposed file' in ui.data[at:]
        assert note.read_text() == 'original'
        at = ui.send('v')
        ui.wait('v full preview', at)
        at = ui.send('\r')
        at = answer(at, 'filesystem boundary', 'yes')
        at = answer(at, '0-0.after', 'no')
        ui.wait('The Host did not authorize', at)
        ui.wait('READY', at)
        assert note.read_text() == proposed

        ui.command('Third write.', server.answer)
        tools = [m for m in server.requests[-1]['messages'] if m['role'] == 'tool']
        result = json.loads(tools[-1]['content'])
        assert result['status'] == 'recovery_required' and result['edit'] in result['message'], result
        assert '/rollback ' + result['edit'] in result['message'] and note.read_text() == proposed
        server.answer = 'The interrupted write was rolled back.'
        server.pty_calls[len(server.requests) + 1] = ('rollback_changes', {'edit': result['edit']})
        at = ui.send('Roll back the interrupted write.\r')
        # A trackpad can still be reporting while the application draws the
        # approval preview. Stop as soon as the terminal disables reporting.
        deadline = time.monotonic() + 30
        reports = 0
        while time.monotonic() < deadline:
            ui.pump(0.012)
            if b'\x1b[?1000l' in ui.data[at:]:
                break
            ui.send(b'\x1b[<64;54;20M')
            reports += 1
        assert reports and b'\x1b[?1000l' in ui.data[at:]
        at = answer(at, '/bin/rm', 'yes')
        at = answer(at, '/bin/cp', 'yes')
        ui.wait(server.answer, at)
        tool = next(m for m in reversed(server.requests[-1]['messages']) if m['role'] == 'tool')
        assert json.loads(tool['content'])['status'] == 'rolled_back' and note.read_text() == 'original'
        ui.send(b'\x11')
        outcome = finish_launcher(ui, evidence)
        assert outcome['launches'] == 1
        run, = (evidence / 'state/traces').glob('run-*')
        assert (run / 'quit-requested').read_text().strip() == 'quit'
        usage = dict(line.split() for line in (run / 'memory-at-quit').read_text().splitlines())
        assert int(usage['anon']) > 0 and int(usage['file']) >= 0
        print('PASS backup decline, interrupted write and approved rollback after scrolling in the same Host', flush=True)
    finally:
        ui.close()
        server.shutdown()


def approvals():
    global OUT
    root = Path(__file__).resolve().parents[1]
    OUT = evidence = Path(tempfile.mkdtemp(prefix='nomo-gui-approval-'))
    project = evidence / 'project'
    project.mkdir()
    subprocess.run(['git', 'init', '-q', str(project)], check=True)
    note = project / 'note.txt'
    note.write_text('Original line\n')
    subprocess.run(['git', '-C', str(project), 'add', 'note.txt'], check=True)
    note.write_text('Revised line\n')
    print(f'Evidence: {evidence}', flush=True)
    server = ThreadingHTTPServer(('127.0.0.1', 0), Model)
    server.requests = []
    server.command_requests = (1,)
    server.file_requests = (2,)
    server.command = 'touch refused-by-user'
    server.gate = threading.Event()
    server.gate.set()
    server.answer = 'Conversation still active.'
    threading.Thread(target=server.serve_forever, daemon=True).start()
    ui = Terminal('approval', 'live', [], {
        'NOMO_MODEL_BASE_URL': f'http://host.docker.internal:{server.server_port}/v1',
        'NOMO_MODEL_NAME': 'model-a', 'NOMO_MODEL_CHOICES': 'model-a,model-b',
        'NOMO_MODEL_ALLOW_PRIVATE': 'true', 'MINIMAX_API_KEY': 'synthetic-unused',
        'NOMO_MODEL_API_KEY': '', 'NOMO_MODEL_API_KEY_FILE': '', 'NOMO_NATIVE_STATE': str(evidence / 'state'),
    }, command=[str(root / 'gui/run'), str(project), '--id', 'native-975'], cwd=root)

    def decline(at, paged=False):
        # Both native messages must land above the saved answer cursor and
        # restore it before canonical terminal input echoes the user's answer.
        if paged:
            deadline = time.monotonic() + 30
            while b'Type `yes` to approve:' not in ui.data[at:]:
                if b'Esc to answer' in ui.data[at:]:
                    ui.send(b'\x1b')
                    break
                assert ui.process.poll() is None and time.monotonic() < deadline
                ui.pump()
        ui.wait('\x1b8\x1b[1AType `yes` to approve:\x1b8', at)
        assert b'\x1b8\x1b[2APermission required:' in ui.data[at:]
        launches = set((evidence / 'state/traces').glob('run-*'))
        at = ui.paste('no', framed=False)
        ui.send('\r')
        ui.wait('The Host did not authorize', at)
        ui.wait('READY', at)
        assert launches == set((evidence / 'state/traces').glob('run-*')), 'denial restarted the Host'
        assert b'\x1b[?1049l' not in ui.data and b'analysis::' not in ui.data

    try:
        ui.wait('Request stopped')
        ui.wait('READY')
        ui.send(b'\x10')
        ui.wait('Choose model')
        at = ui.send('model-b\x1b')
        ui.wait(' Model model-a', at)
        assert not server.requests
        at = ui.send('Run the test command once.\r')
        decline(at)
        assert len(server.requests) == 1 and not (project / 'refused-by-user').exists()
        at = ui.send('Create the test note.\r')
        ui.wait('Type `yes` to approve:', at)
        assert b'/bin/mkdir' in ui.data[at:] and b'/native-state/edits/' in ui.data[at:]
        at = ui.send('yes\r')
        ui.wait('declined-note.txt', at)
        decline(at)
        assert len(server.requests) == 2 and not (project / 'declined-note.txt').exists()
        at = ui.send('/export declined-export.json\r')
        decline(at, paged=True)
        assert not (project / 'declined-export.json').exists()
        at = ui.send(b'\x1b[<64;49;20M\x1b[<0;8;7M\x1b[<0;8;7m')
        ui.wait('Choose session', at)
        at = ui.send(b'\x1b')
        ui.wait('READY', at)
        at = ui.send('/import missing.json\r')
        ui.wait('Restoring conversation…', at)
        ui.wait('Request stopped', at)
        ui.wait('READY', at)
        at = ui.send('/exec ["/bin/sh","-c","exit 7"]\r')
        ui.wait('Type `yes` to approve:', at)
        ui.command('yes', 'Command exited with code 7.')
        at = ui.send('/diff\r')
        ui.wait('Type `yes` to approve:', at)
        ui.command('yes', '+Revised line')
        ui.command('Please reply.', 'Conversation still active.')
        assert [r['model'] for r in server.requests] == ['model-a'] * 3
        assert b'analysis::' not in ui.data and b'\x1b[?1049l' not in ui.data
        ui.send(b'\x11')
        record('approval', finish_launcher(ui, evidence, failed=2))
    finally:
        ui.close()
        server.shutdown()


def observe_reply_commit(stop, stamps):
    """Watch the isolated fixture database for its first reserved and committed reply."""
    import sqlite3
    from native_memory_value import value

    with sqlite3.connect('file:/native-state/conversations.sqlite3?mode=ro', uri=True) as db:
        previous = None
        while not stop.is_set():
            version = db.execute('PRAGMA data_version').fetchone()[0]
            if version != previous:
                previous = version
                for key, raw in db.execute('SELECT key_json,value_json FROM memory_entries WHERE path = ?', ('["Events"]',)):
                    event = value(json.loads(raw))
                    if event['role'] == 'assistant':
                        name = 'committed' if event['complete'] else 'reserved'
                        stamps.setdefault(name, time.monotonic())
                        if name == 'committed':
                            prefix = value(json.loads(key)) + ':'
                            chunks = {value(json.loads(k)): value(json.loads(v)) for k, v in db.execute(
                                'SELECT key_json,value_json FROM memory_entries WHERE path = ?', ('["Chunks"]',))}
                            stamps['text'] = ''.join(chunks[prefix + str(i)] for i in range(event['chunks']))
                            return
            stop.wait(0.002)


def streaming_reply():
    allow_final = threading.Event()
    stop_observer = threading.Event()
    stamps = {}
    first_written = threading.Event()
    allow_error = threading.Event()
    allow_more = threading.Event()
    allow_table = threading.Event()
    allow_closing = threading.Event()
    allow_burst = threading.Event()
    partial_text = 'Partial answer before truncation'
    continuation = '\u0303\n\n> ' + '界面' * 49 + ' wrapped tail\n\n| Tool | State |'
    table_body = '\n| --- | --- |\n| **Read** | ok |\n\n```txt\n**literal**\n```\nSplit **str'
    long_page = ''.join(f'\nMarkdown row {i:02} with enough text for an indexed page.' for i in range(60))
    sent_at = []
    lead = '\n'.join([*(f'Stable line {i:02d}. Keep this row visible until Markdown is ready.' for i in range(24)), 'Stream begins here'])
    lead = lead.replace('Stable line 00.', '**Stable line 00.**')
    additions = [' segment0', ' segment1', ' segment2', ' **segment3']
    tail = ' and finishes here.**'
    next_chunk = [threading.Event() for _ in additions]
    written = []
    saved = lead + ''.join(additions) + tail

    class StreamingModel(BaseHTTPRequestHandler):
        def log_message(self, *_): pass

        def do_POST(self):
            request = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
            assert request.get('stream') is True
            self.send_response(200)
            self.send_header('Content-Type', 'text/event-stream')
            self.end_headers()
            truncated = bool(sent_at)
            chunks = ([(partial_text, None), (continuation, None), (table_body, None), ('ong**', None),
                       (long_page, None), ('\nBurst ', None), ('**finished**', None), ('', 'length')]
                      if truncated else [(lead, None), *((part, None) for part in additions), (tail, 'stop')])
            for index, (chunk, reason) in enumerate(chunks):
                event = {'choices': [{'index': 0, 'delta': {'content': chunk}, 'finish_reason': reason}]}
                if reason:
                    event['usage'] = {'prompt_tokens': 16, 'completion_tokens': 8, 'total_tokens': 24}
                if reason is None:
                    if index == 0:
                        sent_at.append(time.monotonic())
                    if not truncated:
                        written.append(time.monotonic())
                self.wfile.write(('data: ' + json.dumps(event) + '\n\n').encode())
                self.wfile.flush()
                if reason is None:
                    first_written.set()
                    if truncated:
                        gate = [allow_more, allow_table, allow_closing, allow_burst, None, None, allow_error][index]
                    else:
                        gate = next_chunk[index] if index < len(next_chunk) else allow_final
                    if gate is not None:
                        gate.wait(20)
            self.wfile.write(b'data: [DONE]\n\n')

    server = ThreadingHTTPServer(('127.0.0.1', 0), StreamingModel)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    ui = Terminal('stream', 'live', ['--workspace', '/project', '--new', '--title', 'Streaming test'], {
        'NOMO_MODEL_BASE_URL': f'http://127.0.0.1:{server.server_port}/v1', 'NOMO_MODEL_ALLOW_PRIVATE': 'true'})
    try:
        ui.wait('READY')
        time.sleep(0.5)
        idle_start = time.time_ns() // 1000
        time.sleep(1)
        idle_end = time.time_ns() // 1000
        at = ui.send('Please stream a sentence.\r')
        assert first_written.wait(15)
        ui.wait('Stream begins here', at, timeout=8)
        first_ms = round((time.monotonic() - sent_at[0]) * 1000)
        assert b'mStable line 00.' in ui.data[at:], 'Markdown was not styled while the stream was open'
        assert b'**Stable line 00.**' not in ui.data[at:]
        assert b'and finishes here' not in ui.data[at:]
        visible_at = ui.data.index(b'Stream begins here', at)
        patch_bytes, chunk_ms = [], []
        for i, part in enumerate(additions):
            pos = len(ui.data)
            next_chunk[i].set()
            ui.wait(part.strip(), pos, timeout=8)
            patch = ui.data[pos:]
            if i > 0:
                assert b'Stable line 20.' not in patch, 'a steady text delta repainted unchanged history'
            patch_bytes.append(len(patch))
            chunk_ms.append(round((time.monotonic() - written[i + 1]) * 1000))
        observer = threading.Thread(target=observe_reply_commit, args=(stop_observer, stamps), daemon=True)
        observer.start()
        final_at = len(ui.data)
        released = time.monotonic()
        released_us = time.time_ns() // 1000
        allow_final.set()
        ui.wait(' and finishes here.', final_at)
        tail_ms = round((time.monotonic() - released) * 1000)
        # This bold span opens in the penultimate chunk and closes in the
        # last. Measure its actual ANSI style, independently of plain text.
        ui.wait('msegment3 and finishes here.', final_at)
        markdown_ms = round((time.monotonic() - released) * 1000)
        ui.wait('READY', final_at)
        observer.join(3)
        assert stamps.get('text') == saved, 'committed reply differs from the streamed Markdown source'
        transition = ui.data[visible_at:]
        assert CANVAS_CLEAR not in transition, 'streaming cleared the mounted terminal'
        cleared_rows = rb'(?:\x1b\[\d+;31H\x1b\[0;49m\x1b\[K){2,}'
        assert not re.search(cleared_rows, transition), \
            'the renderer erased visible reply rows while typesetting the final answer'
        copied = ui.send('/copy\r')
        ui.expect_copy(saved, copied)
        at = ui.send('Test an interrupted stream.\r')
        ui.wait(partial_text, at, timeout=10)
        assert not re.search(cleared_rows, ui.data[at:]), 'appending a second turn erased formatted history'
        more_at = len(ui.data)
        allow_more.set()
        ui.wait('wrapped tail', more_at)
        # A quote spanning three terminal rows has its gutter on the last row
        # even while the final delimiter and the rest of the stream are pending.
        first_quote = ui.data.index('界面'.encode(), more_at)
        quoted_tail = ui.data.index(b'wrapped tail', first_quote)
        assert '│ '.encode() in ui.data[first_quote:quoted_tail], 'streamed quote lost its continuation gutter'
        assert (partial_text + '\u0303').encode() in ui.data[more_at:], 'split grapheme lost across deltas'
        table_at = len(ui.data)
        allow_table.set()
        ui.wait('Split ', table_at)
        assert all(mark.encode() in ui.data[table_at:] for mark in ('┌', '└', 'mRead', '**literal**'))
        styled_at = len(ui.data)
        allow_closing.set()
        ui.wait('mstrong', styled_at)
        assert b'**strong**' not in ui.data[styled_at:]
        burst_at = len(ui.data)
        allow_burst.set()
        ui.wait('mfinished', burst_at)
        assert CANVAS_CLEAR not in ui.data[burst_at:]
        allow_error.set()
        ui.wait('reached its output limit', at, timeout=15)
        ui.wait('READY', at)
        copied = ui.send('/copy\r')
        ui.expect_copy(saved, copied)
        ui.send(bytes([17]))
        completed = ui.finish()
        trace = json.loads((OUT / 'stream.trace.json').read_text())
        assert any(event.get('qualified_action') == 'Terminal.read_event'
                   and event['kind'] == 'host_request_started'
                   and event['started_at_unix_micros'] > idle_end for event in trace['events'])
        idle_ops = [event['qualified_action'] for event in trace['events']
                    if event.get('kind') == 'host_request_started'
                    and idle_start < event['started_at_unix_micros'] < idle_end]
        assert not idle_ops, idle_ops
        layout_timing = {}
        if os.environ.get('NOMO_TUI_TRACE') == '1':
            timing = [line.split()[:2] for line in (OUT / 'stream-build/ui-timing.log').read_text().splitlines()]
            start = next(int(t) for t, stage in timing if stage == 'ui.project.start' and int(t) * 1000 >= released_us)
            end = next(int(t) for t, stage in timing if stage == 'ui.project.end' and int(t) >= start)
            layout_timing = dict(final_projection_ms=end - start, final_to_projection_start_ms=round(start - released_us / 1000))
        record('streaming', dict(completed, **layout_timing, first_chunk_to_screen_ms=first_ms,
                                 patch_bytes=patch_bytes, chunk_to_screen_ms=chunk_ms, final_chunk_to_screen_ms=tail_ms,
                                 final_released_unix_us=released_us, final_to_markdown_ms=markdown_ms,
                                 final_to_reservation_ms=round(1000 * (stamps['reserved'] - released)),
                                 final_to_committed_ms=round(1000 * (stamps['committed'] - released)),
                                 reservation_to_commit_ms=round(1000 * (stamps['committed'] - stamps['reserved'])),
                                 stream_screen_clears=transition.count(CANVAS_CLEAR), idle_host_operations=len(idle_ops),
                                 styled_before_finish=True, streamed_table_and_split_bold=True, exact_final_copy=True, truncated_stream_discarded=True))
    finally:
        stop_observer.set()
        for gate in next_chunk:
            gate.set()
        allow_burst.set()
        allow_more.set()
        allow_table.set()
        allow_closing.set()
        allow_error.set()
        allow_final.set()
        ui.close()
        server.shutdown()


def markdown_quote():
    from gui_scroll_probe import wait_for

    body = 'start ' + 'crossing the margin ' * 12 + '**last**'
    quoted = '> ' + body + '\ncontinued here\n>\n> final'
    answer = quoted + '\n---\nOutside the quote.\n\n***\n\n___\n\n  * * *\n\n```text\n---\n```'
    server = ThreadingHTTPServer(('127.0.0.1', 0), Model)
    server.requests, server.answer = [], answer
    server.conversation_title = 'Quote'
    threading.Thread(target=server.serve_forever, daemon=True).start()
    env = dict(NOMO_MODEL_BASE_URL=f'http://127.0.0.1:{server.server_port}/v1', NOMO_MODEL_ALLOW_PRIVATE='true')
    ui = Terminal('markdown-quote', 'live', ['--workspace', '/project', '--new', '--title', 'Quote'], env)

    def screen(data):
        rows = {}
        for frame in re.finditer(rb'\x1b\[(\d+);31H((?:(?!\x1b\[\d+;\d+H).)*)', data, re.S):
            for i, line in enumerate(frame[2].split(b'\x1b[1E\x1b[31G')):
                value = re.sub(rb'\x1b\[[0-9;]*[mKX]', b'', line).decode(errors='replace')
                if value.strip():
                    rows[int(frame[1]) + i] = value.rstrip()
        return rows

    try:
        ui.wait('READY')
        ui.wait('\x1b[5 q')
        at = ui.paste('A鹈B')
        ui.wait_caret('A鹈B', 4, at)
        at = ui.send(b'\x1b[D')
        ui.wait_caret('A鹈B', 3, at)
        at = ui.send(b'\r')
        ui.wait('Outside the quote.', at)
        ui.wait('100 in / 30 out', at)
        wait_for(ui, lambda: list(screen(ui.data[at:]).values()).count('─' * 94) == 4)
        rows = screen(ui.data[at:])
        top = next(n for n, row in rows.items() if row.startswith('│ start'))
        bottom = next(n for n, row in rows.items() if row.startswith('│ final'))
        assert bottom - top >= 5 and all(rows[n].startswith('│') for n in range(top, bottom + 1)), rows
        assert rows[bottom - 2] == '│ continued here' and rows[bottom - 1] == '│'
        assert rows[bottom + 1] == '─' * 94 and '---' in rows.values(), rows
        assert any(row.startswith('Outside the quote.') for row in rows.values())
        copied = ui.send(f'\x1b[<0;31;{top}M\x1b[<32;37;{bottom}M\x1b[<0;37;{bottom}m')
        ui.expect_copy(quoted, copied)
        y = bottom + 1
        copied = ui.send(f'\x1b[<0;31;{y}M\x1b[<32;124;{y}M\x1b[<0;124;{y}m')
        ui.expect_copy('---', copied)
        payload = next(m['content'] for m in server.requests[0]['messages'] if m['role'] == 'user')
        size, count = len(payload.encode()), len(json.loads(payload)['history'])
        at = ui.send('/context\r')
        ui.wait(f'Context JSON {size} bytes', at)
        ui.wait(f'{count} history messages', at)
        ui.send(b'\x11')
        ui.finish()
        assert b'\x1b[0 q' in ui.data
        record('markdown-quote', dict(quote_rows=bottom-top+1, source_copy=True, context_bytes=size,
                                      history_messages=count, provider_tokens=[100, 30], blinking_bar=True))
    finally:
        ui.close()
        server.shutdown()


def markdown_table():
    from gui_scroll_probe import WHEEL_UP, WHEEL_DOWN, wait_for

    rows = ["| Tool | State | Count |", "| :--- | :---: | ---: |",
            "| **Read** | [OK](https://example.org) | 7 |",
            r"| 中文 | x\|y | 108 |"]
    rows += [f"| task {n:02} | done | {n} |" for n in range(5, 25)]
    rows += ["| last | **End** | 999 |"]
    source = "\r\n".join(rows)
    answer = "Tool results\n\n" + source + "\n\nTable finished."
    server = ThreadingHTTPServer(('127.0.0.1', 0), Model)
    server.requests, server.answer = [], answer
    threading.Thread(target=server.serve_forever, daemon=True).start()
    env = dict(NOMO_MODEL_BASE_URL=f'http://127.0.0.1:{server.server_port}/v1', NOMO_MODEL_ALLOW_PRIVATE='true')
    ui = Terminal('markdown-table', 'live', ['--workspace', '/project', '--new', '--title', 'Tables'], env)

    def read_screen(data):
        screen = {}
        for frame in re.finditer(rb'\x1b\[(\d+);(\d+)H([^\x1b]*(?:(?!\x1b\[\d+;\d+H).)*)', data, re.S):
            y, x = int(frame[1]), int(frame[2])
            for i, line in enumerate(re.split(rb'\x1b\[1E\x1b\[\d+G', frame[3])):
                text = re.sub(rb'\x1b\[[0-9;]*[mK]', b'', line).decode(errors='replace')
                if text.startswith(('│', '┌', '├', '└')):
                    screen[y + i] = (x, text)
        return screen

    def rule(borders, left, middle, right):
        return left + middle.join('─' * (b - a - 1) for a, b in zip(borders, borders[1:])) + right

    def drag(x, y, endx, endy, expected):
        at = ui.send(f'\x1b[<0;{x};{y}M\x1b[<32;{endx};{endy}M\x1b[<0;{endx};{endy}m')
        ui.expect_copy(expected, at)

    try:
        ui.wait('READY')
        at = ui.send('Show a table.\r')
        ui.wait('Table finished.', at)
        wait_for(ui, lambda: any('Tool' in row for _, row in read_screen(ui.data[at:]).values()))
        view = read_screen(ui.data[at:])
        header = next(y for y, (_, t) in view.items() if 'Tool' in t)
        last = next(y for y, (_, t) in view.items() if 'last' in t)
        x, title = view[header]
        borders = [i for i, c in enumerate(title) if c == '│']
        assert len(borders) == 4
        assert view[header - 1] == (x, rule(borders, '┌', '┬', '┐'))
        assert view[header + 1] == (x, rule(borders, '├', '┼', '┤'))
        assert view[last + 1] == (x, rule(borders, '└', '┴', '┘'))
        _, first = view[header + 2]
        assert [i for i,c in enumerate(first) if c == '│'] == borders
        assert title.index('Count') + 5 == first.index('7') + 1
        assert '中文' in view[header + 3][1] and 'x|y' in view[header + 3][1]
        drag(x + first.index('OK'), header + 2, x + first.index('OK') + 1, header + 2, '[OK](https://example.org)')
        drag(x + first.index('Read'), header + 2, x + first.index('Read') + 3, header + 2, '**Read**')
        drag(x, header, x + len(view[last][1]) - 1, last, source)
        drag(x, header - 1, x + borders[-1], last + 1, source)
        pos = ui.send(b'\x01/copy\r')
        ui.expect_copy(answer, pos)
        # A resize narrows the grid. A word in a styled cell reflows while
        # keeping the source punctuation and the following column in order.
        token = 'abcdefghij' * 5
        entry = f'| tag | **{token}** | end |'
        server.answer = 'Label | Description | Value\n:--- | :---: | ---:\n' + entry
        at = ui.send('Show narrow table.\r')
        ui.wait(token, at)
        ui.wait('READY', at)
        pos = len(ui.data)
        resize_started = time.monotonic()
        fcntl.ioctl(ui.slave, termios.TIOCSWINSZ, struct.pack('HHHH', 30, 80, 0, 0))
        os.kill(ui.process.pid, signal.SIGWINCH)
        def wrapped_cell():
            screen = read_screen(ui.data[pos:])
            hits = [(y,x,t) for y,(x,t) in sorted(screen.items()) if 'abcdefghij' in t or 'end' in t]
            return hits if len(hits) >= 2 and 'end' in hits[-1][2] else []
        wait_for(ui, wrapped_cell)
        resize_ms = round((time.monotonic() - resize_started) * 1000)
        hits = wrapped_cell()
        start_y, left, line = hits[0]
        end_y, _, final = hits[-1]
        rails = [i for i, glyph in enumerate(line) if glyph == '│']
        assert len(rails) == 4 and rails[0] == 0 and rails[-1] == len(line) - 1
        assert start_y < end_y and all(len(t) <= 58 and t.endswith('│')
            and [i for i, glyph in enumerate(t) if glyph == '│'] == rails for _, _, t in hits), hits
        drag(left, start_y, left + len(final) - 1, end_y, entry)
        # More rows than both the viewport and the indexer's 32-entry batches.
        tall = ['| Item | Qty |', '| :--- | ---: |',
                *(f'| row-{i:03d} | {i} |' for i in range(64))]
        server.answer = '\n'.join(tall)
        at = ui.send('Show a tall table.\r')
        def adjacent(data, label, offset, corner):
            screen = read_screen(data)
            return any(label in text and screen.get(y + offset, (0, ''))[1].startswith(corner)
                       for y, (_, text) in screen.items())

        wait_for(ui, lambda: adjacent(ui.data[at:], 'row-063', 1, '└'))
        ui.wait('READY', at)
        at = ui.send(WHEEL_UP * 18)
        wait_for(ui, lambda: adjacent(ui.data[at:], 'Item', -1, '┌'))
        at = ui.send(WHEEL_DOWN * 24)
        wait_for(ui, lambda: adjacent(ui.data[at:], 'row-063', 1, '└'))

        # When the columns cannot fit even at minimum width, the existing
        # stacked layout still has two rails. A header-only table closes at EOF.
        labels = [f'Field-{i:02d}' for i in range(15)]
        server.answer = ' | '.join(labels) + '\n' + ' | '.join(['---'] * len(labels))
        at = ui.send('Show a wide header-only table.\r')
        wait_for(ui, lambda: adjacent(ui.data[at:], labels[0], -1, '┌')
                 and adjacent(ui.data[at:], labels[-1], 1, '└'))
        stacked = read_screen(ui.data[at:])
        y = next(y for y, (_, t) in stacked.items() if labels[0] in t)
        edge = len(stacked[y][1]) - 1
        assert stacked[y - 1][1] == rule([0, edge], '┌', '┬', '┐')
        for i, label in enumerate(labels):
            text = stacked[y + i][1]
            assert text.startswith('│ ' + label) and text.endswith('│') and len(text) == edge + 1, text
        assert stacked[y + len(labels)][1] == rule([0, edge], '└', '┴', '┘')
        ui.send(b'\x11')
        ui.finish()
        record('markdown-table', dict(rows=len(rows), columns=len(borders)-1, source_copies=6, tall_body_rows=64, stacked_columns=15,
                                      narrow_width=80, resize_to_wrapped_row_ms=resize_ms))
    finally:
        ui.close(); server.shutdown()


def markdown(single_paragraph=False, unicode_body=False):
    from statistics import median
    from gui_scroll_probe import WHEEL_UP, WHEEL_DOWN, wait_for

    rows = [f'line {i:03d} · Verify **state** in `module_{i:03d}` and review [the docs](https://example.org/docs).' for i in range(180)]
    wrapped = 'Wrapped start ' + ('soft wrap ' * 14) + 'Wrapped end'
    excerpt = '\r\n'.join(['## Rendered heading', '- **重点** and `code` and [guide](https://example.org/a_(b))',
                           '> Quoted reply: `map[key] = f(x) * y;`', '```etas', '\t **literal**', '```', wrapped, 'Final marker'])
    answer = '\n'.join(rows) + '\n' + excerpt
    mode = 'markdown-long' if single_paragraph else 'markdown'
    unicode_label = '字é👩🏽‍💻🇭🇰'
    unicode_link = f'[{unicode_label}](https://example.org/unicode)'
    if unicode_body:
        mode = 'markdown-unicode'
        rows[20:-10] = [f'段落{i}，包含 **中文**、é、👩🏽‍💻、🇭🇰 与不同长度的词。' for i in range(150)]
    last_link = '[END_MARKER](https://example.org/' + 'deep/' * 60 + 'guide)'
    if single_paragraph:
        body = ' '.join(rows)
        answer = body + ' ' * ((250 - len(body.encode())) % 256) + last_link
        if unicode_body:
            answer += " " + unicode_link
    server = ThreadingHTTPServer(('127.0.0.1', 0), Model)
    server.requests, server.answer = [], answer
    server.response_gate = threading.Event()
    threading.Thread(target=server.serve_forever, daemon=True).start()
    env = {
        'NOMO_MODEL_BASE_URL': f'http://127.0.0.1:{server.server_port}/v1', 'NOMO_MODEL_ALLOW_PRIVATE': 'true',
    }
    ui = Terminal(mode, 'live', ['--workspace', '/project', '--new', '--title', 'Markdown'], env)

    def transcript(data):
        screen = {}
        for frame in re.finditer(rb'\x1b\[(\d+);31H([^\x1b]*(?:(?!\x1b\[\d+;\d+H).)*)', data, re.S):
            y = int(frame[1])
            for i, line in enumerate(frame[2].split(b'\x1b[1E\x1b[31G')):
                if line:
                    screen[y + i] = re.sub(rb'\x1b\[[0-9;]*[mK]', b'', line).decode(errors='replace')
        return screen

    def select(first, last, expected):
        x1, y1 = first
        x2, y2 = last
        at = ui.send(f'\x1b[<0;{x1};{y1}M\x1b[<32;{x2};{y2}M\x1b[<0;{x2};{y2}m')
        ui.expect_copy(expected, at)

    try:
        ui.wait('READY')
        at = ui.send('Show the test document.\r')
        wait_for(ui, lambda: hasattr(server, 'received_at'))
        released = time.monotonic()
        released_us = time.time_ns() // 1000
        server.response_gate.set()
        echo_ms = []
        key_samples = []
        draft = ''
        next_key = released + 0.12
        pending = None
        first_ms = None
        full_ms = None
        tail_ms = None
        tail_offset = None
        early_copy_ms = None
        prefix_ms = None
        top_row = re.compile(rb'\x1b\[5;31H(?:\x1b\[[0-9;]*[mK])*line 151')
        while full_ms is None or pending is not None or len(echo_ms) < 4:
            now = time.monotonic()
            assert now - released < 45, 'long reply or editor stopped responding'
            if pending is None and now >= next_key and (full_ms is None or len(echo_ms) < 4):
                if len(draft) >= 8:
                    key, draft = b'\x7f', draft[:-1]
                else:
                    key = str(len(echo_ms) % 10)
                    draft += key
                sent_us = time.time_ns() // 1000
                pending = (ui.send(key), now, sent_us)
            ui.pump(0.01)
            now = time.monotonic()
            if first_ms is None and (b'line 000' in ui.data[at:] or b'Final marker' in ui.data[at:]):
                first_ms = round((now - released) * 1000)
            if single_paragraph:
                if tail_ms is None and b'END_MARKER' in ui.data[at:]:
                    tail_offset = ui.data.index(b'END_MARKER', at)
                    tail_ms = round((now - released) * 1000)
                filled = tail_offset is not None and re.search(
                    rb'\x1b\[5;31H(?:\x1b\[[0-9;]*m)*(?:[ -~]{2,}|[\xc2-\xf4][\x80-\xbf])', ui.data[tail_offset:])
            else:
                if tail_ms is None and b'Final marker' in ui.data[at:]:
                    tail_ms = round((now - released) * 1000)
                filled = top_row.search(ui.data, at)
            if full_ms is None and filled:
                full_ms = round((now - released) * 1000)
            if pending and draft.encode() in ui.data[pending[0]:]:
                echo_ms.append(round((now - pending[1]) * 1000, 1))
                key_samples.append((pending[2], time.time_ns() // 1000))
                pending = None
                next_key = now + 0.12
            if single_paragraph and first_ms is not None and tail_ms is None and early_copy_ms is None and pending is None:
                screen = transcript(bytes(ui.data[at:]))
                first_row = next((y for y, line in screen.items() if 'line 000' in line), None)
                if first_row is not None:
                    for y, line in sorted(screen.items()):
                        code = re.search(r'module_00[1-5]', line)
                        if y > first_row and code:
                            opening_rows = y - first_row + 1
                            x = 31 + code.start()
                            began = time.monotonic()
                            select((x, y), (x + len(code[0]) - 1, y), '`' + code[0] + '`')
                            early_copy_ms = round((time.monotonic() - began) * 1000, 1)
                            break
            if single_paragraph and early_copy_ms is not None and prefix_ms is None and tail_ms is None and pending is None:
                for y, line in transcript(bytes(ui.data[at:])).items():
                    code = re.search(r'module_01[0-4]', line)
                    if code:
                        prefix_ms = round((time.monotonic() - released) * 1000)
                        x = 31 + code.start()
                        select((x, y), (x + len(code[0]) - 1, y), '`' + code[0] + '`')
                        break
        ui.wait('READY', at)
        (OUT / (mode + '.keys.json')).write_text(json.dumps(key_samples))
        (OUT / (mode + '.paint.json')).write_text(json.dumps(dict(
            provider_released_unix_us=released_us, first_ms=first_ms, tail_ms=tail_ms, viewport_ms=full_ms)))
        data = bytes(ui.data[at:])
        screen = transcript(data)
        def row(text): return next(y for y, line in screen.items() if text in line)
        if single_paragraph:
            assert early_copy_ms is not None, 'a second provisional row was unavailable for source selection'
            assert prefix_ms is not None, 'the worker did not publish a selectable prefix before the tail'
            y = row('END_MARKER')
            x = 31 + screen[y].index('END_MARKER')
            select((x, y), (x + len('END_MARKER') - 1, y), last_link)
            if unicode_body:
                y = row(unicode_label)
                x = 31 + screen[y].index(unicode_label)
                # The label occupies seven terminal cells across four graphemes.
                select((x, y), (x + 6, y), unicode_link)
                pos = ui.send(b'\x01/copy\r')
                ui.expect_copy(answer, pos)
            ui.send(bytes([17]))
            ui.finish()
            record(mode, dict(reply_bytes=len(answer.encode()), provider_to_paint_ms=first_ms, tail_visible_ms=tail_ms, full_viewport_ms=full_ms,
                              typing_during_reply_ms=echo_ms, opening_rows=opening_rows, early_copy_ms=early_copy_ms, confirmed_prefix_ms=prefix_ms, exact_source_copies=5 if unicode_body else 3))
            return
        assert '## Rendered heading' not in screen[row('Rendered heading')]
        assert screen[row('重点')].startswith('• 重点 and code and guide')
        assert screen[row('**literal**')].startswith('  **literal**')
        first_rows = []
        times = []
        for direction in [WHEEL_UP, WHEEL_DOWN] * 3:
            start = time.perf_counter()
            pos = ui.send(direction)
            target = 148 if direction == WHEEL_UP else 151
            marker = re.compile(rb'\x1b\[5;31H(?:\x1b\[[0-9;]*[mK])*line ' + str(target).encode())
            wait_for(ui, lambda: marker.search(ui.data, pos))
            first_rows.append(target)
            times.append(round((time.perf_counter() - start) * 1000, 1))
        assert first_rows[0] < first_rows[1] and first_rows == first_rows[:2] * 3, first_rows
        # Walk overlapping viewports. The clipboard alone cannot show that a
        # source line outside the initial screen can actually be read.
        walk = len(ui.data)
        for top in [121, 91, 61, 31, 1]:
            pos = ui.send(b'\x1b[5~' * 3)
            marker = re.compile(rb'\x1b\[5;31H(?:\x1b\[[0-9;]*[mK])*line ' + f'{top:03}'.encode())
            wait_for(ui, lambda: marker.search(ui.data, pos))
        pos = ui.send(b'\x1b[5~')
        ui.wait('line 000', pos)
        pos = ui.send(b'\x1b[6~' * 18)
        wait_for(ui, lambda: top_row.search(ui.data, pos))
        seen = {int(n) for n in re.findall(rb'line (\d{3})', ui.data[walk:])}
        assert seen == set(range(len(rows))), sorted(set(range(len(rows))) - seen)
        code = 'map[key] = f(x) * y;'
        y = row(code)
        start = 31 + screen[y].index(code)
        select((start, y), (start + len(code) - 1, y), f'`{code}`')
        # Shrink a live highlight across styled spans before releasing it.
        y = row('重点')
        at = ui.send(f'\x1b[<0;33;{y}M\x1b[<32;43;{y}M')
        ui.wait('\x1b[0;7m重点', at)
        shrink = ui.send(f'\x1b[<32;36;{y}M')
        ui.wait('\x1b[0;7m重点\x1b[0m', shrink)
        ui.send(f'\x1b[<0;36;{y}m')
        ui.expect_copy('**重点**', at)
        pasted = ui.send(bytes([22]))
        ui.wait('**重点**', pasted)
        select((31, row('Rendered heading')), (42, row('Final marker')), excerpt)
        # Whole-reply copy must include offscreen history and preserve the
        # original line endings. Keep typing while the clipboard is prepared.
        pos = ui.send(b'\x01/copy\r')
        start = time.monotonic()
        key = ui.send('z')
        ui.wait('z', key)
        copy_echo_ms = round((time.monotonic() - start) * 1000, 1)
        ui.expect_copy(answer, pos)
        clipboard_ms = round((time.monotonic() - start) * 1000, 1)
        ui.send(bytes([17]))
        ui.finish()
        # A new Host reconstructs the original Markdown from durable chunks.
        restored = Terminal('markdown-restored', 'live', ['--workspace', '/project', '--id', 'native-0'], env)
        try:
            restored.wait('Final marker')
            restored.wait('z')
            pos = restored.send(b'\x7f/copy\r')
            restored.expect_copy(answer, pos)
            restored.send(bytes([17]))
            restored.finish()
            assert len(server.requests) == 1
            # Docker has no desktop pasteboard. Each Host discovers that once,
            # then sends source selections and full copies to the terminal.
            for name in ('markdown', 'markdown-restored'):
                trace = json.loads((OUT / f'{name}.trace.json').read_text())
                assert sum(e.get('qualified_action') == 'Clipboard.write_text' for e in trace['events']) == 1
        finally:
            restored.close()
        record('markdown', dict(reply_bytes=len(answer.encode()), provider_to_paint_ms=first_ms, tail_visible_ms=tail_ms, full_viewport_ms=full_ms,
                                wheel_ms=times, median_ms=median(times), scrolled_source_lines=len(seen), typing_during_reply_ms=echo_ms, copy_echo_ms=copy_echo_ms, full_copy_ms=clipboard_ms, exact_source_copies=5))
    finally:
        server.response_gate.set()
        ui.close()
        server.shutdown()
        server.server_close()


def check_team_graph(ui, start, *, integrated):
    # A flat tool list also contains all three names. Check the branches
    # and the columns they connect, without fixing the terminal coordinates.
    ui.wait('3 team members' if integrated else '2 team members', start)
    for label in ('map_reduce', 'Specialist 1', 'Specialist 2', '┤'):
        ui.wait(label, start)
    if integrated:
        ui.wait('Integrator', start)
        ui.wait('├', start)
    else:
        ui.wait('•', start)
    positions = {label: (int(y), int(x)) for y, x, label in re.findall(
        rb'\x1b\[(\d+);(\d+)H(?:\x1b\[[0-9;]*m)*(map_reduce|Specialist [12]|Integrator)\x1b',
        ui.data[start:])}
    a, b = positions[b'Specialist 1'], positions[b'Specialist 2']
    assert a[0] != b[0] and positions[b'map_reduce'][1] < a[1] == b[1], positions
    if integrated:
        assert positions[b'Integrator'][1] > a[1], positions


def team_collaboration():
    gate = threading.Barrier(2, timeout=12)
    both_started = threading.Event()
    continue_workers = threading.Event()
    workers = []
    merged = []
    returned = []
    identifier = ''.join(f'{n:04X}' for n in range(34))
    answer = f'## TEAM_WORK_VERIFIED\n\n**Both designs reviewed.** [Report](https://example.org/report)\n\n`{identifier}`'

    class TeamModel(BaseHTTPRequestHandler):
        def log_message(self, *_): pass

        def do_POST(self):
            request = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
            messages = request['messages']
            if any('Write a short conversation title' in str(m.get('content', '')) for m in messages):
                body = completion(request, None, {'text': 'Collaboration'}, 'title')
            elif any('specialist delegated by Nomo' in str(m['content']) for m in messages if m['role'] == 'system'):
                task = json.loads(next(m['content'] for m in messages if m['role'] == 'user'))
                role = task['role']
                workers.append(role)
                assert not request.get('tools') and task['request'] == 'Compare the two designs.'
                if role == 'Integrator':
                    merged.extend(task['evidence'])
                    result = 'JOINT_REPORT'
                else:
                    gate.wait()
                    both_started.set()
                    if not continue_workers.wait(20):
                        raise AssertionError('workspace failed to display concurrent specialists')
                    result = 'Finding from ' + role
                body = completion(request, None, {'text': result}, role)
            elif any(m['role'] == 'tool' for m in messages):
                returned.extend(m['content'] for m in messages if m['role'] == 'tool')
                body = completion(request, None, {'text': answer}, 'final')
            else:
                body = completion(request, 'delegate_team', {'mode': 'map_reduce', 'mission': 'Compare designs.',
                                  'briefs': ['Check the interface.', 'Check the data flow.']}, 'team-call')
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)

    server = ThreadingHTTPServer(('127.0.0.1', 0), TeamModel)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    env = {'NOMO_MODEL_BASE_URL': f'http://127.0.0.1:{server.server_port}/v1', 'NOMO_MODEL_ALLOW_PRIVATE': 'true'}
    ui = Terminal('team', 'live', ['--workspace', '/project', '--new', '--title', 'Collaboration'], env)
    try:
        ui.wait('READY')
        at = ui.send('Compare the two designs.\r')
        ui.wait('Team delegated', at)
        assert both_started.wait(10)
        graph = ui.send(b'\t')
        ui.wait('Agent topology', graph)
        check_team_graph(ui, graph, integrated=False)
        continue_workers.set()
        ui.send(b'\t')
        ui.wait('TEAM_WORK_VERIFIED', at, timeout=35)
        assert sorted(workers) == ['Integrator', 'Specialist 1', 'Specialist 2'], workers
        assert all(any('Finding from Specialist ' + n in item for item in merged) for n in ('1', '2')), merged
        assert len(returned) == 1 and 'JOINT_REPORT' in returned[0], returned
        ui.wait('READY', at)
        # The 80-column workspace leaves 58 cells for the conversation. A
        # single unbroken code span must reflow inside it and copy as source.
        at = len(ui.data)
        fcntl.ioctl(ui.slave, termios.TIOCSWINSZ, struct.pack('HHHH', 24, 80, 0, 0))
        os.kill(ui.process.pid, signal.SIGWINCH)
        expected = [identifier[i:i+58].encode() for i in range(0, len(identifier), 58)]
        # A final wide frame can already be in the PTY. Only the new layout
        # contains the middle segment intact, followed by the narrow last row.
        ui.wait(expected[1].decode(), at)
        middle = ui.data.index(expected[1], at)
        ui.wait(expected[2].decode(), middle + len(expected[1]))
        wrapped = re.findall(rb'[0-9A-F]{16,}', ui.data[at:])
        assert any(wrapped[i:i+3] == expected for i in range(len(wrapped))), wrapped
        at = ui.send('/copy\r')
        ui.expect_copy(answer, at)
        ui.send(bytes([17]))
        ui.finish()
        restored = Terminal('team-restored', 'live', ['--workspace', '/project', '--id', 'native-0'], env)
        try:
            restored.wait('TEAM_WORK_VERIFIED')
            restored.wait('READY')
            graph = restored.send(b'\t')
            restored.wait('Agent topology', graph)
            check_team_graph(restored, graph, integrated=True)
            details = restored.send(b'5')
            restored.wait('From Specialist 1, Specialist 2', details)
            restored.wait('JOINT_REPORT', details)
            restored.send(bytes([17]))
            restored.finish()
        finally:
            restored.close()
        record('collaboration', dict(mode='map_reduce', parallel_workers=2, joined_reports=len(merged),
                                     wrapped_code_columns=[len(part) for part in expected], exact_source_copy=True))
    finally:
        continue_workers.set()
        ui.close()
        server.shutdown()
        server.server_close()


def parallel_tools():
    calls = [
        ('read-a', 'read_file', {'pathname': 'note.txt'}),
        ('read-b', 'read_file', {'pathname': 'second.txt'}),
        ('update-b', 'run_command', {'program': '/bin/sh', 'arguments': ['-c', 'printf updated > second.txt']}),
        ('updated-b', 'read_file', {'pathname': 'second.txt'}),
    ]
    class BatchModel(BaseHTTPRequestHandler):
        def log_message(self, *_): pass

        def do_POST(self):
            request = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
            self.server.requests.append(request)
            body = json.loads(completion(request, None, {'text': 'PARALLEL_TOOLS_OK'}, 'final'))
            if len(self.server.requests) in (1, 3):
                batch = calls if len(self.server.requests) == 1 else [
                    ('declined', 'run_command', {'program': '/bin/sh', 'arguments': ['-c', 'printf refused > second.txt']}),
                    ('after-decline', 'run_command', {'program': '/bin/sh', 'arguments': ['-c', 'printf unexpected > marker.txt']}),
                ]
                body['choices'][0] = {'finish_reason': 'tool_calls', 'message': {
                    'role': 'assistant', 'content': None, 'tool_calls': [
                        {'id': ident, 'type': 'function', 'function': {'name': name, 'arguments': json.dumps(args)}}
                        for ident, name, args in batch
                    ]}}
            data = json.dumps(body).encode()
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.send_header('Content-Length', str(len(data)))
            self.end_headers()
            self.wfile.write(data)

    Path('/project/second.txt').write_text('second observation')
    server = ThreadingHTTPServer(('127.0.0.1', 0), BatchModel)
    server.requests = []
    threading.Thread(target=server.serve_forever, daemon=True).start()
    ui = Terminal('parallel-tools', 'live', ['--workspace', '/project', '--new', '--title', 'Batch tools'], {
        'NOMO_MODEL_BASE_URL': f'http://127.0.0.1:{server.server_port}/v1', 'NOMO_MODEL_ALLOW_PRIVATE': 'true',
    })
    try:
        ui.wait('READY')
        at = ui.send('Inspect both files.' + chr(13))
        ui.wait('Type `yes` to approve:', at, timeout=45)
        assert 'printf updated' in ui.data[at:].decode(errors='replace')
        ui.command('yes', 'PARALLEL_TOOLS_OK')
        assert len(server.requests) == 2
        results = [m for m in server.requests[1]['messages'] if m['role'] == 'tool']
        assert [m['tool_call_id'] for m in results] == [call[0] for call in calls], results
        assert 'unicode-file' in results[0]['content'] and 'second observation' in results[1]['content'], results
        assert 'updated' in results[3]['content'] and 'second observation' not in results[3]['content'], results
        at = ui.send('Try the next batch.' + chr(13))
        ui.wait('Type `yes` to approve:', at)
        ui.command('no', 'The Host did not authorize')
        assert len(server.requests) == 3
        assert Path('/project/second.txt').read_text() == 'updated'
        assert not Path('/project/marker.txt').exists()
        prior = json.loads(next(m['content'] for m in server.requests[2]['messages'] if m['role'] == 'user'))
        reads = [m['role'] for m in prior['history'] if m['name'] == 'read_file']
        assert reads[:4] == ['observation_call', 'observation_call', 'tool', 'tool'], reads
        ui.send(bytes([17]))
        ui.finish()
        record('parallel_tools', [m['tool_call_id'] for m in results])
    finally:
        ui.close()
        server.shutdown()
        server.server_close()


def live_tools():
    class LiveToolsModel(BaseHTTPRequestHandler):
        def log_message(self, *_): pass

        def do_POST(self):
            request = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
            self.server.requests.append(request)
            number = len(self.server.requests)
            if number == 1:
                body = completion(request, 'read_file', {'pathname': 'index.html'}, 'read-live')
            elif number == 2:
                self.server.read_done.set()
                self.server.continue_tools.wait(120)
                body = completion(request, 'count_file', {'pathname': 'index.html'}, 'command-live')
            elif number == 3:
                self.server.command_done.set()
                self.server.finish.wait(120)
                body = completion(request, None, {'text': 'LIVE_TOOLS_VERIFIED'}, 'final-live')
            elif number == 4:
                body = completion(request, 'run_command', {'program': 'unlisted', 'arguments': []}, 'command-rejected')
            elif number == 5:
                body = completion(request, None, {'text': 'COMMAND_FAILED_HANDLED'}, 'command-failure')
            else:
                body = completion(request, None, {'text': 'AFTER_COMMAND_FAILURE'}, 'after-failure')
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)

    def card_position(term, label, start):
        mark = re.search(rb'\x1b\[(\d+);(\d+)H(?:\x1b\[[0-9;]+m)+' + re.escape(label.encode()) + rb'\x1b', term.data[start:])
        assert mark, 'missing card label ' + label
        return tuple(map(int, mark.groups()))

    def wait_card_status(term, label, status, start):
        term.wait(label, start)
        row, col = card_position(term, label, start)
        status_cell = f'\x1b[{row + 2};{col + 2}H'.encode()
        pattern = re.compile(re.escape(status_cell) + rb'(?:\x1b\[[0-9;]+m)+' + status.encode() + rb'\x1b')
        deadline = time.monotonic() + 15
        while not pattern.search(term.data, start):
            assert time.monotonic() < deadline, f'{label} did not show {status}'
            term.pump()

    fixture = '<html>synthetic tool preview · 鹈鹕</html>\nlast'.encode('utf-8')
    Path('/project/index.html').write_bytes(fixture)
    server = ThreadingHTTPServer(('127.0.0.1', 0), LiveToolsModel)
    server.requests = []
    server.read_done, server.continue_tools = threading.Event(), threading.Event()
    server.command_done, server.finish = threading.Event(), threading.Event()
    threading.Thread(target=server.serve_forever, daemon=True).start()
    env = {'NOMO_MODEL_BASE_URL': f'http://127.0.0.1:{server.server_port}/v1',
           'NOMO_MODEL_ALLOW_PRIVATE': 'true', 'MINIMAX_API_KEY': 'synthetic'}
    ui = Terminal('live-tools', 'live', ['--workspace', '/project', '--new', '--title', 'Live tool activity'], env)
    try:
        ui.wait('READY', timeout=240)
        at = ui.send('Read index.html and count its lines, words and bytes.\r')
        ui.wait('Tool requested', at)
        ui.wait('read_file · index.html', at)
        ui.wait('Tool returned', at)
        assert server.read_done.wait(5) and not server.continue_tools.is_set()
        ui.wait('Waiting for model reply…', at)
        assert re.search(rb'\x1b\[4;\d+H(?:\x1b\[[0-9;]+m)+Waiting for model reply', ui.data[at:])
        graph_start = time.monotonic()
        at = ui.send(b'\t')
        ui.wait('Ctrl+Q quit', at)
        to_graph_ms = round((time.monotonic() - graph_start) * 1000, 1)
        ui.wait('Agent details', at)
        assert all(t.encode() in ui.data[at:] for t in ('Agent topology', '╭──', '─›', 'read_file  #2', 'Agent details', 'Latest output'))
        server.continue_tools.set()
        ui.wait('Tool · count_file', at)
        ui.wait('Type `yes` to approve:', at)
        assert b'Running run_command' not in ui.data[at:]
        assert all(t.encode() in ui.data[at:] for t in ('count_file  #4', 'running', '─›'))
        at = ui.send('yes\r')
        assert server.command_done.wait(15) and not server.finish.is_set()
        ui.wait('Agent topology', at)
        ui.wait('working', at)
        # The node returns to its ordinary working status while the next HTTP reply is held.
        working = re.compile(rb'\x1b\[\d+;\d+H\x1b\[[0-9;]*mworking\x1b')
        deadline = time.monotonic() + 10
        while not working.search(ui.data, at):
            assert time.monotonic() < deadline, 'tool status still on node after return'
            ui.pump()
        ui.wait('count_file  #4', at)
        # Wait for the durable result to reach the graph, independently of the model stage.
        wait_card_status(ui, 'count_file  #4', 'returned', at)
        chat_start = time.monotonic()
        at = ui.send(b'\t')
        ui.wait('count_file · exit 0', at)
        to_chat_ms = round((time.monotonic() - chat_start) * 1000, 1)
        ui.wait('Tool returned', at)
        at = ui.send('Keep this draft')
        ui.wait('Keep this draft', at)
        server.finish.set()
        ui.wait('LIVE_TOOLS_VERIFIED', at)
        ui.wait('READY', at)
        assert len(server.requests) == 3
        assert re.search(rb'\x1b\[4;\d+H(?:\x1b\[[0-9;]+m)+Using tool  .*?index\.html', ui.data)
        assert 'synthetic tool preview' in json.dumps(server.requests[1])
        returned = next(msg['content'] for msg in reversed(server.requests[2]['messages']) if msg['role'] == 'tool')
        for field, expected in {'lines': 1, 'words': 6, 'bytes': len(fixture)}.items():
            assert re.search(fr'"{field}"\s*:\s*{expected}\b', returned), returned
        ui.send(b'\x15')
        at = ui.send('Run the synthetic unlisted command.\r')
        ui.wait('command · unlisted', at)
        ui.wait('Type `yes` to approve:', at)
        at = ui.send('yes\r')
        ui.wait('unlisted did not start', at)
        ui.wait('AuthorityDenied', at)
        ui.wait('READY', at)
        ui.wait('COMMAND_FAILED_HANDLED', at)
        assert len(server.requests) == 5
        assert 'unlisted did not start: command execution is not allowlisted (AuthorityDenied).' in json.dumps(server.requests[4]), 'the model must receive the tool failure'
        at = ui.send('Continue after the command failure.\r')
        ui.wait('AFTER_COMMAND_FAILURE', at)
        ui.wait('READY', at)
        assert len(server.requests) == 6
        ui.send(b'\x11')
        finished = ui.finish()
        reopened = Terminal('tool-history', 'live', ['--workspace', '/project', '--latest'], env)
        try:
            reopened.wait('READY')
            at = reopened.send(b'\t')
            reopened.wait('3 tool calls', at)
            loaded = reopened.data.index(b'3 tool calls', at)
            reopened.wait('Agent details', loaded)
            graph = reopened.data[at:]
            assert all(t.encode() in graph for t in ('command  #', 'failed', 'count_file  #4', 'read_file  #2', '─›', '╭──'))
            assert graph.count(b'returned') >= 2
            row, col = card_position(reopened, 'read_file  #2', loaded)
            at = reopened.send(f'\x1b[<0;{col};{row}M\x1b[<0;{col};{row}m')
            reopened.wait('Tool details', at)
            reopened.wait('index.html', at)
            assert len(server.requests) == 6
            reopened.send(b'\x11')
            reopened.finish()
        finally:
            reopened.close()
        report = json.loads((OUT / 'live-tools.trace.json').read_text())
        commands = [event for event in report['events']
                    if event['kind'] == 'host_request_started' and event.get('request_kind') == 'command']
        rejected = [event for event in report['events']
                    if event['kind'] == 'host_request_finished' and isinstance(event.get('outcome'), dict)
                    and event['outcome'].get('code') == 'AuthorityDenied']
        assert len(commands) == 2 and len(rejected) == 1, 'each approved command is dispatched exactly once'
        record('live-tools', dict(finished, live_read=True, live_command=True, live_result=True, wc_bytes=len(fixture),
                                  topology_tool_lifecycle=True, restored_tool_edges=3, to_graph_ms=to_graph_ms, to_chat_ms=to_chat_ms, composer_contains_tool_names=False, model_requests=6, native_approvals=2,
                                  native_commands=2, rejected_commands=1, automatic_command_replays=0,
                                  rejected_command_reported_in_chat=True, usable_after_command_failure=True))
    finally:
        server.continue_tools.set()
        server.finish.set()
        ui.close()
        server.shutdown()


def seed_native_fixture(fixture, marker):
    database = Path('/native-state/conversations.sqlite3')
    if not database.exists():
        from native_sources import copy_sources
        root = Path(__file__).resolve().parents[1]
        package = OUT / (fixture + '-seed')
        package.mkdir(exist_ok=True)
        (package / '.etas').mkdir(exist_ok=True)
        copy_sources(root, package, root / 'tests/fixtures' / fixture / 'src/app/main.es')
        (package / 'etas.toml').write_text('''[package]
name="nomo"
version="0.1.0"
edition="2026"
[source]
root="src"
[runtime]
default_profile="local"
[runtime.profiles.local.memory]
backend="sqlite"
path="/native-state/conversations.sqlite3"
[runtime.profiles.local.clock]
allow=["now","monotonic","sleep"]
[runtime.profiles.local.policy]
mode="local-static"
rules=["memory=allow","console=allow","clock=allow"]
[[bin]]
name="seed"
module="app.main"
flow="main"
''')
        seeded = subprocess.run([CLI, '--no-config', '--cache', 'off', 'run', str(package), '--allow-effects'],
                                capture_output=True, text=True, timeout=180)
        assert seeded.returncode == 0 and marker in seeded.stdout, seeded.stderr


def pending_command_recovery():
    database = Path('/native-state/conversations.sqlite3')
    seed_native_fixture('pending_command', 'PENDING_COMMAND_SEEDED')
    server = ThreadingHTTPServer(('127.0.0.1', 0), Model)
    server.requests = []
    server.answer = 'PENDING_RECOVERED'
    threading.Thread(target=server.serve_forever, daemon=True).start()
    env = {'NOMO_MODEL_BASE_URL': f'http://127.0.0.1:{server.server_port}/v1',
           'NOMO_MODEL_ALLOW_PRIVATE': 'true', 'MINIMAX_API_KEY': 'synthetic'}
    ui = Terminal('pending-command', 'live', ['--workspace', '/project', '--id', 'native-0'], env)
    try:
        ui.wait('RECOVERY REQUIRED', timeout=240)
        at = ui.send('Continue the synthetic task\r')
        ui.wait('Recover previous turn', at)
        ui.wait('command · wc · dispatching', at)
        assert not server.requests, 'model was called before pending command recovery'
        at = ui.send('\r')
        ui.wait('READY', at)
        ui.wait('Continue the synthetic task', at)
        assert not server.requests, 'recovery replayed the draft'
        at = ui.send('\r')
        ui.wait('PENDING_RECOVERED', at)
        ui.wait('READY', at)
        ui.send(b'\x11')
        result = ui.finish()
        trace = json.loads((OUT / 'pending-command.trace.json').read_text())
        assert not any(event.get('kind') == 'host_request_started' and
                       event.get('qualified_action', '').startswith('Command.') for event in trace['events'])
        import sqlite3
        from native_memory_value import value
        with sqlite3.connect(database) as db:
            entries = [(path, value(json.loads(key)), value(json.loads(raw)))
                       for path, key, raw in db.execute('SELECT path,key_json,value_json FROM memory_entries')
                       if path in ['["Sessions"]', '["Attempts"]', '["Events"]']]
        session = next(raw for path, key, raw in entries if path == '["Sessions"]' and key == 'native-0')
        command = next(raw for path, key, raw in entries if path == '["Attempts"]' and raw['kind']['name'] == 'Command')
        assert session['pending'] == '' and command['phase']['name'] == 'ClosedUnknown'
        assert len(server.requests) == 1
        record('pending-command', dict(result, stopped_before_inference=True, draft_preserved=True,
                                       outcome_retained='unknown', requests=1, commands_executed=0))
    finally:
        ui.close()
        server.shutdown()


def session_titles():
    class TitlesModel(BaseHTTPRequestHandler):
        def log_message(self, *_): pass

        def do_POST(self):
            request = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
            encoded = json.dumps(request, ensure_ascii=False)
            title = 'Write a short conversation title' in encoded
            topic = 'bicycle' if 'Build a bicycle page' in encoded else 'dark'
            key = (topic, title)
            self.server.requests.append(key)
            self.server.seen[key].set()
            self.server.release[key].wait(120)
            reply = ('Bicycle page' if topic == 'bicycle' else 'Dark mode design') if title else 'Completed ' + topic
            body = completion(request, None, {'text': reply}, 'titles')
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)

    server = ThreadingHTTPServer(('127.0.0.1', 0), TitlesModel)
    keys = [(topic, title) for topic in ['bicycle', 'dark'] for title in [False, True]]
    server.seen = {key: threading.Event() for key in keys}
    server.release = {key: threading.Event() for key in keys}
    server.requests = []
    threading.Thread(target=server.serve_forever, daemon=True).start()
    env = {'NOMO_MODEL_BASE_URL': f'http://127.0.0.1:{server.server_port}/v1',
           'NOMO_MODEL_ALLOW_PRIVATE': 'true', 'MINIMAX_API_KEY': 'synthetic'}
    ui = Terminal('titles', 'live', ['--workspace', '/project'], env)

    def seen(key):
        deadline = time.monotonic() + 45
        while not server.seen[key].is_set() and time.monotonic() < deadline:
            ui.pump()
        assert server.seen[key].is_set(), ('missing request', key, server.requests)

    def rename(title, click=False):
        at = ui.send(b'\x1b[<0;40;3M\x1b[<0;40;3m' if click else b'\x1bOQ')
        ui.wait('Rename conversation', at)
        at = ui.send('\x15' + title + '\r')
        ui.wait('▎ ' + title, at)
        ui.wait(' Model ', at)

    try:
        ui.wait('READY')
        at = ui.send('Build a bicycle page\r')
        ui.wait('Thinking…', at)
        seen(('bicycle', False))
        seen(('bicycle', True))
        ui.pump(.5)
        spinner_at = len(ui.data)
        for _ in range(12): ui.pump(.1)
        def frames(start, row):
            return set(re.findall(rb'\x1b\[' + str(row).encode() + rb';23H\x1b\[[0-9;]+m([^\x1b]+)', ui.data[start:]))
        assert len(frames(spinner_at, 10)) >= 2, 'active sidebar animation'
        # A second session can send while the first waits, with its own animation.
        at = ui.send(b'\x0e')
        ui.wait('What would you like to work on?', at)
        ui.wait('READY', at)
        at = ui.send('Add dark mode\r')
        ui.wait('Thinking…', at)
        seen(('dark', False))
        seen(('dark', True))
        at = len(ui.data)
        for _ in range(12): ui.pump(.1)
        assert len(frames(at, 10)) >= 2 and len(frames(at, 11)) >= 2, 'background sidebar animation'
        rename('My custom title', click=True)
        # A late generated title must preserve the user's name.
        server.release[('dark', False)].set()
        ui.wait('Completed dark', at)
        ui.wait('READY', at)
        server.release[('dark', True)].set()
        server.release[('bicycle', True)].set()
        ui.wait('Bicycle page', len(ui.data))
        at = ui.send(b'\x1b[<0;7;10M\x1b[<0;7;10m')
        ui.wait('▎ Bicycle page', at)
        ui.wait('Thinking…', at)
        at = ui.send(b'\t')
        ui.wait('Agent topology', at)
        rename_at = ui.send(b'\t')
        ui.wait(' Model ', rename_at)
        server.release[('bicycle', False)].set()
        ui.wait('Completed bicycle', rename_at)
        ui.wait('READY', rename_at)
        rename('自行车页面', click=False)
        ui.send(b'\x11')
        first = ui.finish()
        assert sorted(server.requests) == sorted(keys), server.requests
    finally:
        for gate in server.release.values(): gate.set()
        ui.close()
        server.shutdown()
    ui = Terminal('titles-reopen', 'live', ['--workspace', '/project'])
    try:
        ui.wait('READY')
        ui.wait('▎ 自行车页面')
        ui.wait('My custom title')
        assert b'Dark mode design' not in ui.data
        ui.send(b'\x11')
        record('titles', dict(first, reopened=ui.finish(), automatic=True, manual=True,
                             late_title_preserved=True, sidebar_animation=True, requests=len(server.requests)))
    finally:
        ui.close()


def smoke():
    ui = Terminal('smoke', 'live', ['--workspace', '/project'],
                  {'NOMO_MODEL_BASE_URL': 'https://ark.cn-beijing.volces.com/api/coding/v3/',
                   'NOMO_MODEL_NAME': 'doubao-seed-2.1-lite',
                   'NOMO_MODEL_CHOICES': 'doubao-seed-2.1-lite,model-b, model-b '})
    try:
        ui.wait('READY')
        ui.wait('What would you like to work on?')
        at = ui.send(b'\x1b[<0;36;19M\x1b[<32;33;19M')
        ui.wait('\x1b[0;7mWhat', at)
        at = ui.send(b'\x1b[<0;33;19m')
        ui.expect_copy('What', at)
        # Starting over a sidebar control must not open it when dragging its label.
        at = ui.send(b'\x1b[<0;3;4M\x1b[<32;9;4M\x1b[<0;9;4m')
        ui.expect_copy('Project', at)
        assert b'Choose project' not in ui.data[at:]
        at = ui.paste('ac')
        ui.wait('ac', at)
        at = ui.send(b'\x1b[D')
        ui.wait_caret('ac', 1, at)
        at = ui.send('b')
        ui.wait_caret('abc', 2, at)
        at = ui.send(b'\x1b[C')
        ui.wait('abc', at)
        at = ui.send(b'\x15')
        ui.wait(' Message Nomo', at)
        # At a soft wrap, a wide glyph occupies both cells without moving its neighbours.
        at = ui.paste('x' * 96 + '鹈e\u0301')
        ui.wait('鹈e\u0301', at)
        at = ui.send(b'\x1b[D')
        ui.wait_caret('鹈e\u0301', 2, at)
        at = ui.send(b'\x1b[D')
        ui.wait_caret('鹈e\u0301', 0, at)
        at = ui.send(b'\x1b[<0;34;46M\x1b[<32;37;46M\x1b[<0;37;46m')
        ui.expect_copy('鹈e\u0301', at)
        at = ui.send(b'\x1b[F\x15')
        ui.wait(' Message Nomo', at)
        at = ui.send('鹈鹕')
        ui.wait('鹈鹕', at)
        at = ui.send(b'\x1b[<0;35;46M\x1b[<32;37;46M\x1b[<0;37;46m')
        ui.expect_copy('鹈鹕', at)
        at = ui.send(b'\x10')
        ui.wait('Choose model', at)
        ui.wait('model-b', at)
        ui.wait('ark-code-latest  ·  Ark console selection', at)
        ui.wait('glm-latest  ·  alias of glm-5.3', at)
        ui.wait('kimi-k3.1-pro', at)
        at = ui.send(b'\x07')
        ui.wait('Select text: drag, then copy', at)
        assert b'\x1b[?1002l' in ui.data[at:] and b'\x1b[?1006l' in ui.data[at:]
        at = ui.send(b'\x1b')
        ui.wait('Choose model', at)
        assert b'\x1b[?1002h' in ui.data[at:] and b'\x1b[?1006h' in ui.data[at:]
        at = ui.send('DEEPSEEK')
        ui.wait('Filter: DEEPSEEK', at)
        ui.wait('› deepseek-v4.1-flash', at)
        at = ui.send(b'\x1b')
        ui.wait('READY', at)
        etas = [p.name for p in Path('/proc').iterdir() if p.name.isdigit()
                and (p / 'cmdline').exists() and (p / 'cmdline').read_bytes().split(b'\0')[0].endswith(b'/etas')]
        assert len(etas) == 1, etas
        assert (Path('/proc') / etas[0] / 'status').read_text().split('PPid:\t', 1)[1].splitlines()[0] == str(ui.process.pid)
        ui.send(b'\x11')
        record('smoke', dict(ui.finish(), etas_processes=1))
    finally:
        ui.close()


def drag():
    line = 'Drag ' + 'abcdefghijklmnopqrstuvwxyz' * 2 + '012345!'
    chinese = '选择这段文字，保留格式。' * 2 + '终'
    packet = {'format': 'nomo-native-conversation-1',
              'session': {'id': 'source', 'workspace': 'test', 'title': 'Drag latency', 'metadata': '{}'},
              'events': [{'id': '0', 'role': 'assistant', 'name': '',
                          'text': '\n'.join([line, chinese] * 15)},
                         {'id': '1', 'role': 'user', 'name': '', 'text': '  code 鹈鹕'}]}
    Path('/project/history.json').write_text(json.dumps(packet))
    ui = Terminal('drag', 'live', ['--workspace', '/project', '--import', 'history.json'])
    def measured(data, marker):
        started = time.perf_counter()
        at = ui.send(data)
        ui.wait(marker, at)
        return round((time.perf_counter() - started) * 1000, 1), at
    try:
        ui.wait('Loading conversation…')
        ui.wait('READY')
        # 48 terminal rows, one composer row, and a trailing transcript separator.
        user_row = 42
        first_row = user_row - 32
        wide_row = first_row + 1
        ui.wait(line)
        # Wait for the saved body, not its first incremental preview, before
        # measuring a drag against the final transcript row coordinates.
        ui.wait('◆  Nomo')
        first, _ = measured(f'\x1b[<0;31;{first_row}M\x1b[<32;32;{first_row}M', 'Dr\x1b[0m')
        last = 30 + len(line)
        sweep = b''.join(f'\x1b[<32;{x};{first_row}M'.encode() for x in range(33, last + 1))
        follow, at = measured(sweep, '!\x1b[0m')
        frames = ui.data[at:].count(b'\x1b[0;7m')
        release, _ = measured(f'\x1b[<0;{last};{first_row}m'.encode(),
                              '\x1b]52;;' + base64.b64encode(line.encode()).decode() + '\x1b\\')
        assert frames < (last - 32) // 2, 'drag motion was painted cell by cell'
        ui.wait('Drag to copy', at)
        wide_first, _ = measured(f'\x1b[<0;31;{wide_row}M\x1b[<32;32;{wide_row}M', '选\x1b[0m')
        edge = 30 + len(chinese) * 2
        wide_steps = []
        for n, char in enumerate(chinese[1:5], start=2):
            elapsed, _ = measured(f'\x1b[<32;{30 + 2*n};{wide_row}M'.encode(), char + '\x1b[0m')
            wide_steps.append(elapsed)
        wide_follow, _ = measured(b''.join(f'\x1b[<32;{x};{wide_row}M'.encode() for x in range(41, edge + 1)), '终\x1b[0m')
        # Retract back across the row boundary; the first Chinese character and
        # the tail of the ASCII row must agree with the clipboard on release.
        cross, at = measured(f'\x1b[<32;{last};{first_row}M'.encode(), '!\x1b[0m')
        at_up = ui.send(f'\x1b[<0;{last};{first_row}m')
        ui.expect_copy('!\n选', at_up)
        assert b'\x1b[2J' not in ui.data[at:at_up], 'reversing a drag cleared the entire screen'
        # Drag from the outer gutter to the far side of both message types.
        # Only the two spaces authored in the user message belong to the copy.
        for row, content in ((first_row, line), (user_row, '  code 鹈鹕')):
            for left, right in ((29, 132), (132, 29)):
                at = ui.send(f'\x1b[<0;{left};{row}M\x1b[<32;{right};{row}M\x1b[<0;{right};{row}m')
                ui.expect_copy(content, at)
                ui.wait('\x1b[0;7m' + content + '\x1b[0m', at)
        at = ui.send(f'\x1b[<0;132;{user_row + 1}M\x1b[<32;29;{user_row}M\x1b[<0;29;{user_row}m')
        ui.expect_copy('  code 鹈鹕', at)
        ui.send(b'\x11')
        record('drag', dict(ui.finish(), first_ms=first, follow_ms=follow, release_ms=release,
                            motion_events=last - 32, highlight_runs=frames, wide_first_ms=wide_first,
                            wide_step_ms=wide_steps, wide_follow_ms=wide_follow, cross_row_ms=cross))
    finally:
        ui.close()



def navigation_latency():
    server = ThreadingHTTPServer(('127.0.0.1', 0), Model)
    server.requests = []
    server.gates = {1: threading.Event(), 2: threading.Event()}
    server.answers = {1: 'Answer for Alpha', 2: 'Answer for Beta'}
    threading.Thread(target=server.serve_forever, daemon=True).start()
    env = {'NOMO_MODEL_BASE_URL': f'http://127.0.0.1:{server.server_port}/v1',
           'NOMO_MODEL_ALLOW_PRIVATE': 'true', 'MINIMAX_API_KEY': 'synthetic'}
    ui = Terminal('navigation', 'live', ['--workspace', '/project'], env)
    timings, dispatch_ms, thinking_ms, dispatch_cpu_ms = [], [], [], []

    def measure(waiting, operation, data, marker):
        wall = time.time_ns() // 1000
        started = time.perf_counter()
        at = ui.send(data)
        ui.wait(marker, at)
        if operation != 'input_hint':
            ui.wait('Ctrl+Q quit', at)
        timings.append(dict(waiting=waiting, operation=operation, start_us=wall,
                            ms=round((time.perf_counter() - started) * 1000, 1)))
        (OUT / 'navigation-times.json').write_text(json.dumps(timings))

    def switch(waiting, target):
        frame = bytes(ui.data[ui.data.rfind(CANVAS_CLEAR):])
        pattern = rb'\x1b\[(10|11);2H(?:\x1b\[[0-9;]*m)*  ' + target.encode()
        row = re.search(pattern, frame)[1].decode()
        click = f'\x1b[<0;8;{row}M\x1b[<0;8;{row}m'
        if waiting is None:
            ui.wait('▎ ' + target, ui.send(click))
        else:
            measure(waiting, 'sidebar', click, '▎ ' + target)

    def sample(waiting, current, other):
        for _ in range(2):
            switch(waiting, other)
            switch(waiting, current)
            measure(waiting, 'agents', b'\t', 'Agent topology')
            measure(waiting, 'conversation', b'\t', ' Model ')
            measure(waiting, 'activity', b'\x0c', 'Run activity')
            measure(waiting, 'conversation', b'\x0c', ' Model ')
            # Same input loop and runtime, with a short terminal write before page layout.
            measure(waiting, 'input_hint', b'\x07', 'Select text: drag, then copy')
            at = ui.send(b'\x1b')
            ui.wait(' Model ', at)

    def send_and_hold(text, count):
        at = ui.send(text)
        ui.wait(text, at)
        started_cpu = server.runtime_cpu()
        started = time.monotonic()
        at = ui.send('\r')
        ui.wait('Thinking…', at)
        thinking_ms.append(round((time.monotonic() - started) * 1000, 1))
        deadline = time.monotonic() + 60
        while len(server.requests) < count and time.monotonic() < deadline:
            ui.pump()
        assert len(server.requests) == count
        dispatch_ms.append(round((server.received_at - started) * 1000, 1))
        dispatch_cpu_ms.append(round((server.received_cpu - started_cpu) * 1000, 1))

    try:
        ui.wait('READY')
        # One Etas process serves this isolated PTY. Count user and kernel CPU,
        # across its threads, over the same Enter-to-HTTP interval as wall time.
        proc, = [p.parent for p in Path('/proc').glob('[0-9]*/comm') if p.read_text().strip() == 'etas']
        ticks = os.sysconf('SC_CLK_TCK')
        def runtime_cpu():
            stat = (proc / 'stat').read_text().rsplit(')', 1)[1].split()
            return (int(stat[11]) + int(stat[12])) / ticks
        server.runtime_cpu = runtime_cpu
        ui.command('/new Alpha')
        sample(0, 'Alpha', 'New conversation')
        send_and_hold('Alpha only', 1)
        sample(1, 'Alpha', 'New conversation')
        switch(None, 'New conversation')
        send_and_hold('Beta only', 2)
        sample(2, 'New conversation', 'Alpha')
        assert not any(gate.is_set() for gate in server.gates.values())
        def model_input(request):
            return json.loads(next(item['content'] for item in request['messages'] if item['role'] == 'user'))

        for request, prompt in zip(server.requests, ['Alpha only', 'Beta only'], strict=True):
            context = model_input(request)
            assert context['initial_request'] == context['request'] == prompt
            assert context['history'] == [dict(id='0', name='', role='user', text=prompt)]
        server.gates[2].set()
        ui.wait('Answer for Beta')
        assert b'Answer for Alpha' not in ui.data
        switch(None, 'Alpha')
        at = len(ui.data)
        server.gates[1].set()
        ui.wait('Answer for Alpha', at)
        ui.wait('READY', at)
        # Submit back-to-back in different conversations, before waiting for either HTTP arrival.
        server.gates.update({3: threading.Event(), 4: threading.Event()})
        burst = {}
        for title, prompt in [('Alpha', 'Burst alpha'), ('New conversation', 'Burst beta')]:
            if title != 'Alpha':
                switch(None, title)
            at = ui.send(prompt)
            ui.wait(prompt, at)
            burst[title] = time.perf_counter()
            at = ui.send('\r')
            ui.wait('Thinking…', at)
        deadline = time.monotonic() + 60
        while len(server.requests) < 4 and time.monotonic() < deadline:
            ui.pump()
        assert len(server.requests) == 4 and not any(server.gates[n].is_set() for n in (3, 4))
        bodies = [json.dumps(req['messages']) for req in server.requests[2:]]
        alpha, = [n for n, body in enumerate(bodies, 3) if 'Burst alpha' in body]
        beta, = [n for n, body in enumerate(bodies, 3) if 'Burst beta' in body]
        assert alpha != beta
        for index, initial, answer, prompt in [(alpha, 'Alpha only', 'Answer for Alpha', 'Burst alpha'),
                                               (beta, 'Beta only', 'Answer for Beta', 'Burst beta')]:
            context = model_input(server.requests[index - 1])
            assert context['initial_request'] == initial and context['request'] == prompt
            assert [(m['role'], m['text']) for m in context['history']] == [
                ('user', initial), ('assistant', answer), ('user', prompt)]
        server.answers.update({alpha: 'Burst alpha finished', beta: 'Burst beta finished'})
        server.gates[beta].set()
        ui.wait('Burst beta finished', at)
        assert b'Burst alpha finished' not in ui.data
        switch(None, 'Alpha')
        at = len(ui.data)
        server.gates[alpha].set()
        ui.wait('Burst alpha finished', at)
        ui.wait('READY', at)
        # Quit as soon as the new conversation body appears. Its asynchronous
        # selection write must be durable before the process releases the workbench.
        switch(None, 'New conversation')
        ui.send(b'\x11')
        result = ui.finish()
        resumed = Terminal('navigation-resume', 'live', ['--workspace', '/project', '--latest'], env)
        try:
            resumed.wait('Burst beta finished')
            resumed.wait('READY')
            assert b'Burst alpha finished' not in resumed.data
            # In a small viewport, help fills multiple screens of Activity.
            # The first log entries should still load when scrolling back.
            fcntl.ioctl(resumed.slave, termios.TIOCSWINSZ, struct.pack('HHHH', 24, 90, 0, 0))
            resumed.command('/help', '/resolve-run ID')
            at = resumed.send(b'\x1b[5~' * 8)
            resumed.wait('Projects: /projects', at)
            resumed.send(b'\x11')
            resumed.finish()
        finally:
            resumed.close()
        assert len(server.requests) == 4
        record('navigation', dict(result, last_selection_restored=True, first_activity_page_reachable=True, requests=len(server.requests), dispatch_ms=dispatch_ms, thinking_ms=thinking_ms, dispatch_cpu_ms=dispatch_cpu_ms, concurrent_requests=2, burst_send_gap_ms=round(1000 * (burst['New conversation'] - burst['Alpha'])), timings=timings))
    finally:
        for gate in server.gates.values():
            gate.set()
        ui.close()
        server.shutdown()


def request_preparation():
    seed_native_fixture('request_preparation', 'PREPARE_HISTORY_SEEDED')
    bodies = [f'fixture-{i} ' + 'abcdefghijklmnop' * 126 for i in range(330)]
    server = ThreadingHTTPServer(('127.0.0.1', 0), Model)
    server.requests, server.answer = [], 'Preparation request answered'
    threading.Thread(target=server.serve_forever, daemon=True).start()
    ui = Terminal('request-prepare', 'live', ['--workspace', '/project', '--id', 'native-0'], {
        'NOMO_MODEL_BASE_URL': f'http://127.0.0.1:{server.server_port}/v1', 'NOMO_MODEL_ALLOW_PRIVATE': 'true'})
    try:
        ui.wait('Preparation fixture ready', timeout=300)
        ui.wait('READY')
        times = []
        phase_times = []
        for number in (1, 2):
            previous_answer = server.answer
            server.answer = f'Preparation reply {number} done'
            prompt = f'Preparation request {number}'
            ui.send(prompt)
            ui.wait(prompt)
            start = time.monotonic()
            at = ui.send('\r')
            phases = {}
            while server.answer.encode() not in ui.data[at:]:
                ui.pump()
                elapsed = time.monotonic() - start
                assert elapsed < 120 and ui.process.poll() is None, 'request did not complete'
                for label in ('Loading conversation context', 'Encoding conversation context', 'Recording model request', 'Waiting for model reply'):
                    if label not in phases and label.encode() in ui.data[at:]:
                        phases[label] = round(1000 * elapsed)
            phase_times.append(phases)
            times.append(round(1000 * (server.received_at - start)))
            ui.wait('READY', at)
            request = json.loads(server.requests[-1]['messages'][-1]['content'])
            history = request['history']
            expected = [{'id': str(i), 'name': 'fixture', 'role': 'tool' if i % 2 else 'edit_preview', 'text': text}
                        for i, text in enumerate(bodies)]
            assert history[:len(expected)] == expected
            assert len(history) == len(bodies) + 2 * number
            assert history[-1]['text'] == prompt and (number == 1 or history[-2]['text'] == previous_answer)
        ui.send(b'\x11')
        ui.finish()
        record('request_preparation', dict(history_events=len(bodies) + 1, submit_to_provider_ms=times, phase_visible_ms=phase_times))
    finally:
        ui.close()
        server.shutdown()


def session_latency():
    events = [{'id': str(i), 'role': 'assistant' if i % 2 else 'user', 'name': '',
               'text': f'Message {i:03d} in saved history.'} for i in range(80)]
    paragraph = 'Readable history with 中文 and café. ' * 12
    events[-1]['text'] = '\n'.join([paragraph] * 24 + ['LATEST SAVED ANSWER'])
    packet = {'format': 'nomo-native-conversation-1',
              'session': {'id': 'long', 'workspace': 'synthetic', 'title': 'Long switch fixture', 'metadata': '{}'},
              'events': events}
    Path('/project/history.json').write_text(json.dumps(packet, ensure_ascii=False))
    server = ThreadingHTTPServer(('127.0.0.1', 0), Model)
    server.requests, server.response_gate, server.answer = [], threading.Event(), 'LOCAL REPLY COMPLETED'
    threading.Thread(target=server.serve_forever, daemon=True).start()
    env = {'NOMO_MODEL_BASE_URL': f'http://127.0.0.1:{server.server_port}/v1', 'NOMO_MODEL_ALLOW_PRIVATE': 'true'}
    source = ['--id', 'native-0'] if Path('/native-state/conversations.sqlite3').exists() else ['--import', 'history.json']
    ui = Terminal('latency-setup', 'live', ['--workspace', '/project', *source], env)
    try:
        ui.wait('LATEST SAVED ANSWER')
        ui.wait('READY')
        at = ui.send('/new Short switch fixture\r')
        ui.wait('What would you like to work on?', at)
        ui.wait('READY', at)
        ui.send(b'\x11')
        ui.finish()
        ui.close()
        ui = Terminal('latency', 'live', ['--workspace', '/project', '--latest'], env)
        ui.wait('What would you like to work on?')
        ui.wait('READY')
        def click_title(title, target):
            frame = ui.data[ui.data.rfind(CANVAS_CLEAR):]
            row = int(re.findall(rb'\x1b\[(\d+);2H\x1b\[[0-9;]*m  ' + title, frame)[-1])
            started = time.perf_counter()
            at = ui.send(f'\x1b[<0;12;{row}M\x1b[<0;12;{row}m')
            ui.wait('▎ ' + title.decode(), at)
            selected = round((time.perf_counter() - started) * 1000)
            ui.wait(target, at)
            elapsed = round((time.perf_counter() - started) * 1000)
            ui.wait('READY', at)
            return selected, elapsed, round((time.perf_counter() - started) * 1000)
        switch_start = time.time_ns() // 1000
        selected_ms, switch_ms, cold_ready_ms = click_title(b'Long switch fixture', 'LATEST SAVED ANSWER')
        switch_end = time.time_ns() // 1000
        click_title(b'Short switch fixture', 'What would you like to work on?')
        _, revisit_ms, warm_ready_ms = click_title(b'Long switch fixture', 'LATEST SAVED ANSWER')
        prompt = 'Time the visible send frame'
        at = ui.send(prompt)
        ui.wait(prompt, at)
        started = time.perf_counter()
        at = ui.send('\r')
        ui.wait(' ' + prompt + ' ', at)
        echo_ms = round((time.perf_counter() - started) * 1000)
        ui.wait('Thinking…', at)
        thinking_ms = round((time.perf_counter() - started) * 1000)
        started = time.perf_counter()
        ui.wait('Thinking…', len(ui.data))
        tick_ms = round((time.perf_counter() - started) * 1000)
        last_frame = time.perf_counter()
        gaps = [tick_ms]
        deadline = last_frame + 60
        gate_until = None
        while gate_until is None or time.perf_counter() < gate_until:
            assert time.perf_counter() < deadline, 'local model never received the prompt'
            if server.requests and gate_until is None:
                gate_until = time.perf_counter() + 0.4
            pos = len(ui.data)
            ui.pump(0.02)
            if 'Thinking…'.encode() in ui.data[pos:]:
                now = time.perf_counter()
                gaps.append(round((now - last_frame) * 1000))
                last_frame = now
        server.response_gate.set()
        ui.wait('LOCAL REPLY COMPLETED', at)
        ui.wait('READY', at)
        # Earlier pages remain available following the switch and a new turn.
        at = ui.send(b'\x1b[5~' * 60)
        ui.wait('Loading earlier messages…', at)
        ui.wait('Message 000 in saved history.', at, timeout=60)
        ui.send(b'\x11')
        result = ui.finish()
        trace = json.loads((OUT / 'latency.trace.json').read_text())
        reads = [event for event in trace['events'] if event.get('qualified_action') == 'Memory.read'
                 and switch_start <= event['started_at_unix_micros'] <= switch_end]
        record('latency', dict(result, events=len(events), last_bytes=len(events[-1]['text'].encode()),
                               click_to_selected_ms=selected_ms, click_to_latest_ms=switch_ms, cold_ready_ms=cold_ready_ms, revisit_ms=revisit_ms,
                               revisit_ready_ms=warm_ready_ms, enter_to_echo_ms=echo_ms,
                               enter_to_thinking_ms=thinking_ms, next_thinking_frame_ms=tick_ms, longest_thinking_gap_ms=max(gaps),
                               switch_memory_reads=len(reads), earliest_reachable=True))
        assert max(echo_ms, thinking_ms) < 1200, 'the prompt waited for history layout or the model'
        assert len(reads) < len(events), 'session switch read the whole archive'
    finally:
        server.response_gate.set()
        ui.close()
        server.shutdown()


def recent_sessions():
    title = 'Cache 00'
    packet = {
        'format': 'nomo-native-conversation-1',
        'session': {'id': 'seed', 'workspace': 'synthetic', 'title': title, 'metadata': '{}'},
        'events': [{'id': '0', 'role': 'assistant', 'name': '', 'text': 'Saved text in the first session.'}],
    }
    Path('/project/cache.json').write_text(json.dumps(packet))
    ui = Terminal('recent-sessions', 'live', ['--workspace', '/project', '--import', 'cache.json'],
                  {'NOMO_MODEL_BASE_URL': 'http://127.0.0.1:1/v1', 'NOMO_MODEL_ALLOW_PRIVATE': 'true'})
    switches = []

    def create(n):
        at = ui.send(f'/new Cache {n:02d}\r')
        ui.wait(f'▎ Cache {n:02d}', at)
        ui.wait('READY', at)

    def click(n, marker, cached):
        # The sidebar marks the selected title with a bar and the rest with spaces.
        frame = bytes(ui.data[ui.data.rfind(CANVAS_CLEAR):])
        row = re.findall(rb'\x1b\[(\d+);2H(?:\x1b\[[0-9;]*m)*  Cache ' + f'{n:02d}'.encode(), frame)[-1].decode()
        start = time.monotonic()
        at = ui.send(f'\x1b[<0;8;{row}M\x1b[<0;8;{row}m')
        ui.wait(f'▎ Cache {n:02d}', at)
        ui.wait(marker, at)
        ui.wait('READY', at)
        frame = ui.data[at:]
        reloaded = 'Loading conversation…'.encode() in frame or b'OPENING SESSION' in frame
        assert reloaded != cached, (n, cached, reloaded)
        switches.append(dict(session=n, ms=round((time.monotonic()-start)*1000, 1), reloaded=reloaded))

    try:
        ui.wait('Saved text in the first session.')
        ui.wait('READY')
        for n in range(1, 16):
            create(n)
        click(0, 'Saved text in the first session.', True)
        click(7, 'What would you like to work on?', True)
        click(15, 'What would you like to work on?', True)
        create(16)
        click(0, 'Saved text in the first session.', True)
        click(1, 'What would you like to work on?', False)
        ui.send(b'\x11')
        ui.finish()
        record('recent-sessions', dict(distinct=17, switches=switches))
    finally:
        ui.close()


def switch_scroll_latency(two_pending=False):
    from gui_scroll_probe import TOP_ROW, WHEEL_DOWN, WHEEL_UP, move
    from statistics import median

    body = '\n'.join(f'scroll row {i:03d} – 鹈鹕 café. Read this saved conversation.' for i in range(180))
    packet = {
        'format': 'nomo-native-conversation-1',
        'session': {'id': 'long', 'workspace': 'synthetic', 'title': 'Long history', 'metadata': '{}'},
        'events': [{'id': '0', 'role': 'assistant', 'name': '', 'text': body}],
    }
    if two_pending:
        # A saved tool result is one long paragraph with mixed Unicode and long tokens.
        tool_line = 'START-OF-TOOL ' + ('entry=value; detail ' * 35 + '界' + 'x' * 135) * 16 + ' TOOL-END'
        packet['events'] = [
            dict(id='0', role='tool', name='read_file', text=tool_line),
            dict(id='1', role='assistant', name='', text=body),
        ]
    Path('/project/history.json').write_text(json.dumps(packet))
    server = ThreadingHTTPServer(('127.0.0.1', 0), Model)
    server.requests, server.response_gate, server.answer = [], threading.Event(), 'Short completed'
    threading.Thread(target=server.serve_forever, daemon=True).start()
    env = {'NOMO_MODEL_BASE_URL': f'http://127.0.0.1:{server.server_port}/v1', 'NOMO_MODEL_ALLOW_PRIVATE': 'true'}
    ui = Terminal('setup', 'live', ['--workspace', '/project', '--import', 'history.json'], env)

    def switch(title, body_marker):
        frame = ui.data[ui.data.rfind(CANVAS_CLEAR):]
        row = int(re.findall(rb'\x1b\[(\d+);2H(?:\x1b\[[0-9;]*m)*  ' + title.encode(), frame)[-1])
        started = time.perf_counter()
        at = ui.send(f'\x1b[<0;8;{row}M\x1b[<0;8;{row}m')
        ui.wait('▎ ' + title, at)
        selected = (time.perf_counter() - started) * 1000
        ui.wait(body_marker, at)
        return {'selected_ms': round(selected, 1), 'body_ms': round((time.perf_counter() - started) * 1000, 1)}

    def scroll(direction, count, top):
        first, end = move(ui, direction, count, top)
        return {'first_ms': round(first, 1), 'settled_ms': round(end, 1)}

    try:
        # On a fresh cache compilation precedes the setup UI and is outside the timed interaction.
        ui.wait('OPENING SESSION', timeout=300)
        ui.wait('scroll row 179')
        ui.wait('READY')
        ui.command('/new Short history', 'What would you like to work on?')
        ui.send(b'\x11')
        ui.finish()
        ui.close()
        ui = Terminal('switch-scroll', 'live', ['--workspace', '/project', '--latest'], env)
        ui.wait('What would you like to work on?')
        ui.wait('READY')
        ui.wait('Synthetic prompt', ui.send('Synthetic prompt'))
        ui.wait('Thinking…', ui.send('\r'))
        result = {'http_requests_at_click': len(server.requests)}
        result['cold_switch'] = switch('Long history', 'scroll row 179')
        if two_pending:
            ui.wait('Second synthetic prompt', ui.send('Second synthetic prompt'))
            ui.wait('Thinking…', ui.send('\r'))
            deadline = time.monotonic() + 120
            while len(server.requests) < 2 and time.monotonic() < deadline:
                ui.pump()
            assert len(server.requests) == 2
            server.answers = {
                n: 'Long conversation answered' if 'Second synthetic prompt' in json.dumps(request['messages'])
                else 'Short conversation answered'
                for n, request in enumerate(server.requests, 1)
            }
            assert set(server.answers.values()) == {'Long conversation answered', 'Short conversation answered'}
            start = time.monotonic()
            result['early_switch_short'] = switch('Short history', 'Synthetic prompt')
            result['early_switch_long'] = switch('Long history', 'scroll row 179')
            switch('Short history', 'Synthetic prompt')
            while time.monotonic() - start < 105:
                ui.pump(0.25)
            result['pending_seconds'] = round(time.monotonic() - start, 1)
            result['switch_after_wait'] = switch('Long history', 'scroll row 179')
            started = time.monotonic()
            at = ui.send(WHEEL_UP * 80)
            ui.wait('scroll row ', at)
            result['first_scroll_frame_ms'] = round((time.monotonic() - started) * 1000, 1)
            ui.wait('read_file', at)
            result['scroll_to_tool_ms'] = round((time.monotonic() - started) * 1000, 1)
            started = time.monotonic()
            at = ui.send(WHEEL_DOWN * 80)
            ui.wait('scroll row 179', at)
            result['scroll_back_ms'] = round((time.monotonic() - started) * 1000, 1)
            server.response_gate.set()
            ui.wait('Long conversation answered', at)
            switch('Short history', 'Short conversation answered')
            ui.send(b'\x11')
            ui.finish()
            record('pending_scroll', result)
            return
        top = int(TOP_ROW.findall(ui.data)[-1])
        result['first_up'] = scroll(WHEEL_UP, 1, top - 3)
        result['first_down'] = scroll(WHEEL_DOWN, 1, top)
        warm_up, warm_down, revisits = [], [], []
        for _ in range(3):
            revisits.append(switch('Short history', 'Synthetic prompt'))
            revisits.append(switch('Long history', 'scroll row 179'))
            warm_up.append(scroll(WHEEL_UP, 1, top - 3)['settled_ms'])
            warm_down.append(scroll(WHEEL_DOWN, 1, top)['settled_ms'])
        result.update(revisits=revisits, warm_up_ms=warm_up, warm_down_ms=warm_down,
                      warm_up_median_ms=median(warm_up), warm_down_median_ms=median(warm_down))
        result['burst_32_up'] = scroll(WHEEL_UP, 32, top - 96)
        result['burst_32_down'] = scroll(WHEEL_DOWN, 32, top)
        assert len(server.requests) == 1
        switch('Short history', 'Synthetic prompt')
        if os.environ.get('NOMO_TUI_TRACE') == '1':
            trace = (OUT / 'switch-scroll-build/ui-timing.log').read_text()
            stages = {line.split()[1] for line in trace.splitlines()}
            assert {'ui.open', 'ui.input.prepare', 'input.enter', 'turn.submit', 'turn.run', 'session.switch',
                    'input.scroll-up', 'input.scroll-down', 'ui.layout', 'ui.paint', 'ui.flushed'} <= stages
            assert 'Synthetic prompt' not in trace and 'scroll row' not in trace
            assert b'NOMO_TUI_TIMING' not in ui.data
            assert ui.process.poll() is None
            result['timing_readable_while_running'] = True
        server.response_gate.set()
        ui.wait('Short completed')
        ui.wait('READY', ui.data.rfind(CANVAS_CLEAR))
        switch('Long history', 'scroll row 179')
        # One large scroll destination, immediately followed by quit. Terminal cleanup
        # starts after the application handles the key, before trace serialization.
        started = time.perf_counter()
        at = ui.send(b'\x1b[5~' * 3 + b'\x11')
        ui.wait('\x1b[?1002l', at)
        result['scroll_then_quit_ms'] = round((time.perf_counter() - started) * 1000, 1)
        ui.finish()
        record('switch_scroll', result)
    finally:
        server.response_gate.set()
        ui.close()
        server.shutdown()


def inside(mode):
    try:
        if mode == 'prompt-upgrade':
            from prompt_store_upgrade_probe import check
            check()
            record('prompt_upgrade', 'text, absent time and epoch time restored')
        elif mode == 'request-prepare':
            request_preparation()
        elif mode == 'pending-scroll':
            switch_scroll_latency(two_pending=True)
        else:
            {'streaming': streaming_reply, 'switch-scroll': switch_scroll_latency, 'recent-sessions': recent_sessions, 'navigation': navigation_latency, 'switch-busy': switch_during_generation, 'controls': conversation_controls, 'latency': session_latency, 'drag': drag, 'demo': demo, 'live': live, 'recovery': recovery, 'models': models, 'smoke': smoke, 'titles': session_titles, 'markdown-quote': markdown_quote, 'markdown-table': markdown_table, 'markdown': markdown, 'markdown-long': lambda: markdown(True), 'markdown-unicode': lambda: markdown(True, True), 'team': team_collaboration, 'parallel-tools': parallel_tools, 'live-tools': live_tools, 'pending-command': pending_command_recovery, 'tool': tool, 'busy': busy}[mode]()
    finally:
        record('resources', {name: (Path('/sys/fs/cgroup') / name).read_text()
                            for name in ['memory.max', 'memory.peak', 'memory.events']})


def runtime_terminal():
    """Exercise the real ABC launcher, including its model-free TUI policy."""
    global OUT
    root = Path(__file__).resolve().parents[1]
    OUT = Path(tempfile.mkdtemp(prefix='nomo-abc-terminal-'))
    project = OUT / 'project'
    project.mkdir()
    print(f'Evidence: {OUT}', flush=True)
    ui = Terminal('runtime', 'live', [], command=[
        str(root / 'gui/run'), str(project), '--runtime', '--offline',
    ], cwd=root)
    try:
        ui.wait(BACKGROUND_QUERY, timeout=600)
        at = ui.send(b'\x1b]11;rgb:ffff/ffff/ffff\x07')
        ui.wait('READY')
        for style in (LIGHT_INK, '48;2;239;242;248', '48;2;220;225;249'):
            ui.wait(style, at, 5)
        at = ui.send(b'\x1b]11;rgb:10/18/20\x1b\\')
        for style in (DARK_INK, '48;2;27;34;48', '48;2;45;51;79'):
            ui.wait(style, at, 5)
        assert b'Select text: drag' not in ui.data
        paste_navigation(ui)
        at = ui.paste('abc abc tail')
        ui.wait('abc abc tail', at, 5)
        at = ui.send(b'\x1b[<0;38;46M\x1b[<32;41;46M\x1b[<0;41;46m')
        ui.expect_copy('abc', at, 5)
        ui.send(b'\x11')
        ui.finish_terminal()
        assert b'Run activity' not in ui.data[at:]
        record('runtime_terminal', dict(light=True, dark=True, osc52=True, restored=True))
    finally:
        ui.close()


def provider_terminal(name, project, server, runtime):
    root = Path(__file__).resolve().parents[1]
    env = dict(NOMO_MODEL_BASE_URL=f'http://host.docker.internal:{server.server_port}/v1',
               NOMO_MODEL_ALLOW_PRIVATE='true', NOMO_MODEL_NAME='alpha-test', NOMO_MODEL_CHOICES='beta-test',
               NOMO_MODEL_API_KEY='synthetic', NOMO_MODEL_API_KEY_FILE='', NOMO_NATIVE_STATE=str(OUT/'native'),
               XDG_CONFIG_HOME=str(OUT/'config'), XDG_STATE_HOME=str(OUT/'state'),
               ARK_API_KEY_FILE=str(OUT/'missing'), MINIMAX_API_KEY_FILE=str(OUT/'missing'))
    cmd = [str(root/'gui/run'), str(project)] + (['--runtime'] if runtime else [])
    return Terminal(name, 'live', [], environment=env, command=cmd, cwd=root)


def runtime_permissions():
    """Exercise the project floor, transient TUI controls and command approval."""
    global OUT
    OUT = Path(tempfile.mkdtemp(prefix='nomo-permissions-'))
    print(f'Evidence: {OUT}', flush=True)
    project = OUT / 'project'
    project.mkdir()
    (project / 'note.txt').write_text('one two\n')
    (project / '.nomo.toml').write_text('[permissions]\nask = ["read_file"]\ndeny = ["python3"]\n')
    server = ThreadingHTTPServer(('127.0.0.1', 0), Model)
    server.requests = []
    server.conversation_title = 'Permission test'
    server.pty_calls = {
        1: ('count_file', {'pathname': 'note.txt'}),
        3: ('run_command', {'program': '/usr/bin/python3', 'arguments': ['--version']}),
        5: ('run_command', {'program': 'head', 'arguments': ['note.txt']}),
        7: ('read_file', {'pathname': 'note.txt'}),
        9: ('search_project', {'pathname': '.', 'pattern': 'two', 'regex': False}),
        11: ('write_file', {'pathname': 'note.txt', 'content': 'three\n'}),
    }
    server.answers = {2: 'COUNT_OK', 4: 'DENIED_OK', 6: 'APPROVED_OK',
                      8: 'READ_OK', 10: 'SEARCH_OK', 12: 'EDIT_OK'}
    threading.Thread(target=server.serve_forever, daemon=True).start()
    ui = provider_terminal('permissions', project, server, True)
    try:
        ui.wait('READY', timeout=180)
        for command, expected in [('/permissions', 'Permissions · this workspace'),
                                  ('/permissions ask python3', 'The project denies python3'),
                                  ('/permissions deny head', 'Deny · head'),
                                  ('/permissions reset head', 'Ask · head'),
                                  ('Count this file.', 'COUNT_OK'),
                                  ('Run the blocked program.', 'DENIED_OK')]:
            at = ui.send(command + '\r')
            ui.wait(expected, at, 18)
            ui.wait('READY', at, 10)
            assert b'Type yes to approve' not in ui.data[at:]
        assert 'bytes' in str(server.requests[1]['messages'][-1]) and '8' in str(server.requests[1]['messages'][-1])
        assert 'does not allow /usr/bin/python3' in str(server.requests[3]['messages'][-1])
        at = ui.send('Show the first line.\r')
        ui.wait('Type yes to approve', at, 15)
        assert b'/usr/bin/head' in ui.data[at:]
        at = ui.send('yes\r')
        ui.wait('APPROVED_OK', at, 15)
        assert 'one two' in str(server.requests[5]['messages'][-1])
        ui.wait('READY', at, 10)
        at = ui.send('Read the file.\r')
        ui.wait('Type yes to approve', at, 15)
        assert b'read_file' in ui.data[at:] and b'note.txt' in ui.data[at:]
        at = ui.send('yes\r')
        ui.wait('READ_OK', at, 15)
        ui.wait('READY', at, 10)
        at = ui.send('Search the project.\r')
        ui.wait('SEARCH_OK', at, 15)
        assert b'Type yes to approve' not in ui.data[at:]
        assert 'note.txt:1:one two' in str(server.requests[9]['messages'][-1])
        ui.wait('READY', at, 10)
        at = ui.send('Update the file.\r')
        for preview in (b'/bin/mkdir', b'0-0.before', b'three', b'0-0.after'):
            ui.wait(preview.decode(), at, 15)
            ui.wait('Type yes to approve', ui.data.index(preview, at), 15)
            at = ui.send('yes\r')
        ui.wait('EDIT_OK', at, 15)
        assert (project / 'note.txt').read_text() == 'three\n'
        ui.send(b'\x11')
        ui.finish_terminal()
        record('permissions', dict(automatic=2, denied=1, approvals=6))
    finally:
        ui.close()
        server.shutdown()
        server.server_close()


def runtime_recovery():
    """One rejected program, one approved command and a transient post-tool failure."""
    global OUT
    OUT = Path(tempfile.mkdtemp(prefix='nomo-runtime-recovery-'))
    project = OUT / 'project'
    project.mkdir()
    (project / 'note.txt').write_text('abc')
    server = ThreadingHTTPServer(('127.0.0.1', 0), Model)
    server.requests = []
    server.conversation_title = 'Retry test'
    server.pty_calls = {
        1: ('run_command', {'program': 'node', 'arguments': ['--version']}),
        3: ('run_command', {'program': 'wc', 'arguments': ['-c', 'note.txt']}),
    }
    server.failures = {4: (503, {'error': {'message': 'Temporary outage'}})}
    server.answers = {2: 'PROGRAM_REFUSED', 5: 'COMMAND_RECOVERED'}
    threading.Thread(target=server.serve_forever, daemon=True).start()
    ui = provider_terminal('runtime-recovery', project, server, True)
    try:
        ui.wait('READY', timeout=600)
        at = ui.send('Check the unavailable program.\r')
        ui.wait('PROGRAM_REFUSED', at, 15)
        ui.wait('READY', at)
        assert b'Type yes to approve' not in ui.data[at:]
        assert 'does not allow node' in str(server.requests[1]['messages'][-1])
        at = ui.send('Count the file.\r')
        ui.wait('Type yes to approve', at, 15)
        assert b'/usr/bin/wc' in ui.data[at:] and b'note.txt' in ui.data[at:]
        at = ui.send('yes\r')
        ui.wait('Retrying model', at, 15)
        ui.wait('COMMAND_RECOVERED', at, 15)
        ui.wait('READY', at)
        assert len(server.requests) == 5
        messages = server.requests[3]['messages']
        assert '3 note.txt' in str(messages[-1])
        assert messages == server.requests[4]['messages']
        assert b'RECOVERY REQUIRED' not in ui.data
        ui.send(b'\x11')
        ui.finish_terminal()
        record('runtime_recovery', dict(model_requests=5, approvals=1, model_retries=1))
    finally:
        ui.close()
        server.shutdown()
        server.server_close()


def providers(runtime):
    """Real TUI and loopback HTTP. A new provider is saved without contacting it."""
    global OUT
    OUT = Path(tempfile.mkdtemp(prefix='nomo-providers-'))
    project = OUT / 'project'
    project.mkdir()
    print(f'Evidence: {OUT}', flush=True)
    server = ThreadingHTTPServer(('127.0.0.1', 0), Model)
    server.requests = []
    server.conversation_title = 'Synthetic title'
    server.answers = {1: 'First route answered', 2: 'Second route answered'}
    threading.Thread(target=server.serve_forever, daemon=True).start()
    def choose(name):
        at = ui.send(b'\x10')
        ui.wait('Choose model', at)
        ui.wait('Filter: ' + name, ui.send(name))
        ui.wait('READY', ui.send('\r'))
        ui.wait(name, at)
    def exit_ui():
        ui.send(b'\x11')
        deadline = time.monotonic() + 25
        while ui.process.poll() is None and time.monotonic() < deadline:
            ui.pump()
        assert ui.process.returncode == 0
    secret = 'synthetic-only-provider-test'
    ui = provider_terminal('provider', project, server, runtime)
    try:
        ui.wait('READY', timeout=600)
        ui.command('First test', 'First route answered')
        before = len(ui.data)
        choose('beta-test')
        ui.command('Second test', 'Second route answered')
        assert [r['model'] for r in server.requests] == ['alpha-test', 'beta-test']
        assert b'\x1b[?1049l' not in ui.data[before:] and b'OPENING' not in ui.data[before:]
        at = ui.send('/provider\r')
        ui.wait('Choose provider', at)
        for preset in ('MiniMax', 'DeepSeek', 'Kimi'):
            ui.wait(preset, at)
        # The first row is this test's loopback provider. The next one is
        # Coding Plan, whose suggestions are available without networking.
        ui.wait('Provider settings', ui.send(b'\x1b[B\r'), 600)
        ui.paste(secret)
        ui.wait('Ark Coding Plan  ·  local suggestions', ui.send('\r'), 90)
        ui.wait('READY', ui.send(b'\x1b'), 30)
        assert not list((OUT/'config/nomo/providers').glob('*/key'))
        ui.wait('Choose provider', ui.send('/provider\r'))
        ui.wait('› + Add provider', ui.send(b'\x1b[B' * 8))
        ui.wait('Provider settings', ui.send('\r'), 60)
        for field in ['Test service', 'https://example.invalid/v1', 'one-test,two-test', secret]:
            ui.paste(field)
            at = ui.send('\r')
        ui.wait('READY', at)
        ui.wait('one-test', at)
        assert secret.encode() not in ui.data
        key, = (OUT/'config/nomo/providers').glob('*/key')
        assert key.stat().st_mode & 0o777 == 0o600 and key.read_text() == secret
        assert secret not in (key.parent/'provider.json').read_text()
        choose('two-test')
        exit_ui()
        ui.close()
        ui = provider_terminal('reopen', project, server, runtime)
        ui.wait('READY')
        ui.wait('two-test')
        exit_ui()
        assert len(server.requests) == 2
        assert all(secret.encode() not in file.read_bytes() for file in OUT.rglob('*') if file.is_file() and file != key)
        record('providers', dict(runtime=runtime, models=[r['model'] for r in server.requests],
                                 masked=True, mode='0600', restored=True))
    finally:
        ui.close()
        server.shutdown()
        server.server_close()


def host(mode):
    if mode == 'runtime-permissions':
        return runtime_permissions()
    if mode == 'runtime-recovery':
        return runtime_recovery()
    if mode in ('runtime-providers', 'providers'):
        return providers(mode == 'runtime-providers')
    if mode == 'runtime-terminal':
        return runtime_terminal()
    if mode == 'write-approval':
        return write_approval_recovery()
    if mode == 'approval':
        return approvals()
    if mode == 'startup':
        return startup()
    if mode == 'models':
        return models()
    if mode in ('launcher', 'interrupt'):
        return launcher(mode == 'interrupt')
    root = Path(__file__).resolve().parents[1]
    evidence = Path(tempfile.mkdtemp(prefix='nomo-gui-acceptance-'))
    for name in ['project', 'state', 'control', 'proof', 'cache']:
        (evidence / name).mkdir()
    (evidence / 'project/note.txt').write_text('unicode-file: 鹈鹕 café\n')
    return container(mode, evidence)


def container(mode, evidence):
    root = Path(__file__).resolve().parents[1]
    uid, gid = os.getuid(), os.getgid()
    cache = Path(os.environ.get('NOMO_TEST_APP_CACHE', evidence / 'cache'))
    if mode in ('recovery', 'tool'):
        # Match the launcher. A cold HIR build can exceed the 4 GiB runtime limit.
        subprocess.run([root / 'scripts/nomo-application', '--prepare', 'native_tui', cache], check=True)
    command = ['docker', 'run', '--rm', '--network', 'none', '--init',
               '--cpus', '8', '--memory', '4g', '--memory-swap', '4g', '--pids-limit', '256',
               '--user', f'{uid}:{gid}', '--group-add', '10001', '--read-only',
               '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges:true',
               '--tmpfs', '/tmp:rw,nosuid,nodev,noexec,size=512m,mode=1777']
    if mode in ('streaming', 'switch-scroll', 'pending-scroll', 'markdown', 'markdown-long') and os.environ.get('NOMO_TUI_TRACE') == '1':
        command += ['-e', 'NOMO_TUI_TRACE=1']
    command += ['--tmpfs', f'/workspace/.etas:rw,nosuid,nodev,noexec,size=16m,uid={uid},gid={gid},mode=0700']
    mounts = [(root, '/workspace', True), (evidence / 'project', '/project', False),
              (cache, '/native-code-cache', False),
              (evidence / 'state', '/native-state', False), (evidence / 'control', '/native-launch', False),
              (evidence / 'proof', '/proof', False), (evidence / 'proof', '/native-evidence', False)]
    for source, target, readonly in mounts:
        command += ['--mount', f'type=bind,source={source},target={target}' + (',readonly' if readonly else '')]
    command += ['--mount', 'type=volume,source=nomo-cargo-0230-20261126-f904fa0,target=/home/nomo/.cargo,readonly',
                '-e', 'HOME=/home/nomo', '-e', 'CARGO_HOME=/home/nomo/.cargo',
                '-e', 'NOMO_TEST_WORKSPACE=' + str((evidence / 'project').resolve()), '-w', '/workspace',
                'nomo-dev:ubuntu-26.04-arm64', 'python3', '/workspace/tests/gui_terminal_probe.py', '--inside', mode]
    print(f'Evidence: {evidence}', flush=True)
    return subprocess.call(command)


def assert_prepared_tui(run):
    assert (run / 'compile.log').read_text().strip() == 'Using prepared native_tui image.'
    assert not (run / 'compile.profile.json').exists()


def startup():
    """Measure gui/run including Docker startup, first with an import, then a restore."""
    global OUT
    root = Path(__file__).resolve().parents[1]
    OUT = evidence = Path(tempfile.mkdtemp(prefix='nomo-tui-startup-'))
    project = evidence / 'project'
    project.mkdir()
    cache = Path(os.environ.get('NOMO_APPLICATION_CACHE_DIR', evidence / 'cache')).resolve()
    packet = {'format': 'nomo-native-conversation-1',
              'session': {'id': 'source', 'workspace': 'synthetic', 'title': 'Small saved conversation', 'metadata': '{}'},
              'events': [{'id': '0', 'role': 'user', 'name': '', 'text': 'Keep my short request.'},
                         {'id': '1', 'role': 'assistant', 'name': '', 'text': 'Two saved messages · 鹈鹕 café.'}]}
    (evidence / 'project/history.json').write_text(json.dumps(packet, ensure_ascii=False))
    print(f'Evidence: {evidence}', flush=True)
    env = {
        'NOMO_MODEL_BASE_URL': 'http://127.0.0.1:1/v1', 'NOMO_MODEL_ALLOW_PRIVATE': 'true',
        'NOMO_MODEL_NAME': 'smoke-test', 'NOMO_MODEL_API_KEY': 'synthetic', 'NOMO_MODEL_API_KEY_FILE': '',
        'ARK_API_KEY_FILE': '/dev/null', 'MINIMAX_API_KEY_FILE': '/dev/null',
        'XDG_CONFIG_HOME': str(evidence / 'config'), 'NOMO_NATIVE_STATE': str(evidence / 'state'),
        'NOMO_NATIVE_TRACE_ROOT': str(evidence / 'state/traces'), 'NOMO_APPLICATION_CACHE_DIR': str(cache),
    }
    stamp = cache / 'artifacts/native_tui.artifact.source'
    profile = cache / 'profiles/native_tui/compile.profile.json'
    for name, args in [('launcher_import', ['--import', 'history.json']), ('launcher_warm', ['--latest'])]:
        previous_runs = set((evidence / 'state/traces').glob('run-*'))
        ui = Terminal(name, 'live', [], environment=env,
                      command=[str(root / 'gui/run'), str(project), *args], cwd=root)
        try:
            ui.wait('n o m o', timeout=300)
            frame = time.monotonic() - ui.started
            ui.wait('READY')
            ready = time.monotonic() - ui.started
            ui.wait('Two saved messages · 鹈鹕 café.')
            ui.send(b'\x11')
            result = finish_launcher(ui, evidence)
            run, = set((evidence / 'state/traces').glob('run-*')) - previous_runs
            assert_prepared_tui(run)
            assert (run / 'exec.profile.json').exists() == (os.environ.get('NOMO_TUI_TRACE') == '1')
            build = (stamp.stat().st_mtime_ns, profile.stat().st_mtime_ns)
            if name == 'launcher_import':
                prepared = build
            else:
                assert build == prepared, 'warm launch repeated the prepare step'
            record(name, dict(result, first_frame_s=round(frame, 3), ready_s=round(ready, 3)))
        finally:
            ui.close()
    return 0


def finish_launcher(ui, evidence, failed=0):
    deadline = time.monotonic() + 60
    while ui.process.poll() is None and time.monotonic() < deadline:
        ui.pump()
    assert ui.process.wait(timeout=5) == 0
    ui.pump(0)
    assert termios.tcgetattr(ui.slave) == ui.before
    assert b'\x1b[?1049l' in ui.data
    runs = list((evidence / 'state/traces').glob('run-*'))
    failures = 0
    for run in runs:
        report = json.loads((run / 'trace.json').read_text())
        if report['outcome']['kind'] == 'failed':
            failures += 1
        else:
            assert report['outcome']['kind'] == 'completed', report['outcome']
        assert report['termination']['local_work_settled']
        assert not subprocess.check_output(['docker', 'ps', '-aq', '--filter',
            'name=^/nomo-gui-' + run.name + '$'], text=True).strip()
    assert failures == failed, failures
    return {'exit': 0, 'terminal_modes_restored': True, 'local_work_settled': True,
            'containers_removed': True, 'launches': len(runs)}


def draft_shortcuts(ui):
    at = ui.paste('abc123abc')
    ui.wait('abc123abc', at)
    assert ' ▸ \x1b[97X'.encode() in ui.data[at:] and b'abc123abc\x1b' in ui.data[at:], 'draft padding was printed as spaces'
    # Both gestures were captured on Terminal.app. Send actual control bytes to
    # the public launcher, including its host PTY and Docker Compose transport.
    at = ui.send(b'\x1b[<0;90;47M\x1b[<32;91;47M\x1b[<32;92;47M\x1b[<32;93;47M\x1b[<0;93;47m')
    ui.expect_copy('123', at)
    at = ui.send(b'\x03')  # Ctrl+C
    ui.expect_copy('123', at)
    at = ui.send(b'\x1b[F\x16')  # End, Ctrl+V
    ui.wait('abc123abc123', at)
    at = ui.send(b'\x1a')  # Ctrl+Z
    ui.wait('abc123abc', at)
    at = ui.send(b'\x1b[<0;93;47M\x1b[<32;92;47M\x1b[<32;91;47M\x1b[<32;90;47M\x1b[<0;90;47m')
    ui.expect_copy('123', at)
    at = ui.send(b'\x18')  # Ctrl+X
    ui.wait_caret('abcabc', 3, at)
    at = ui.send(b'\x07')  # Native selection mode must let the next undo through.
    ui.wait('Select text: drag, then copy', at)
    at = ui.send(b'\x1a')
    ui.wait('abc123abc', at)
    at = ui.send(b'\x19')
    ui.wait_caret('abcabc', 3, at)
    at = ui.send(b'\x19\x16')  # An empty redo stack must not capture later keys.
    ui.wait_caret('abc123abc', 6, at)
    # System clipboard paste over a mouse range is a single undoable edit.
    at = ui.send(b'\x1b[<0;90;47M\x1b[<32;93;47M\x1b[<0;93;47m')
    ui.expect_copy('123', at)
    at = ui.paste('X')
    ui.wait_caret('abcXabc', 4, at)
    at = ui.send(b'\x1a')
    ui.wait_caret('abc123abc', 6, at)
    at = ui.send(b'\x15')
    ui.wait(' Message Nomo', at)
    record('draft_shortcuts', {'copy': True, 'cut': True, 'paste': True, 'undo': True, 'redo': True})


def launcher(interrupt=False):
    global OUT
    root = Path(__file__).resolve().parents[1]
    OUT = evidence = Path(tempfile.mkdtemp(prefix='nomo-gui-launcher-'))
    for name in ['project', 'second', 'state']:
        (evidence / name).mkdir()
    ui = object.__new__(Terminal)
    ui.name = 'launcher'
    ui.master, ui.slave = pty.openpty()
    fcntl.ioctl(ui.slave, termios.TIOCSWINSZ, struct.pack('HHHH', 49, 237, 0, 0))
    ui.before = termios.tcgetattr(ui.slave)
    ui.data = bytearray()
    ui.queries = ui.keyboard_queries = 0
    print(f'Evidence: {evidence}', flush=True)
    ui.process = subprocess.Popen([str(root / 'gui/run'), str(evidence / 'project')], cwd=root,
        stdin=ui.slave, stdout=ui.slave, stderr=ui.slave,
        env=dict(os.environ, TERM='xterm-256color', MINIMAX_API_KEY='synthetic-unused',
                 NOMO_MODEL_BASE_URL='http://127.0.0.1:1/v1', NOMO_MODEL_ALLOW_PRIVATE='true',
                 NOMO_NATIVE_STATE=str(evidence / 'state'), NOMO_GUI_CACHE_DIR=str(evidence / 'cache'), NOMO_GUI_TRACE='1'))
    try:
        ui.wait('READY')
        if not interrupt:
            draft_shortcuts(ui)
        record('typing_launcher', typing(ui))
        record('typing_long_draft', long_draft(ui))
        if interrupt:
            ui.process.terminate()
        else:
            at = ui.send(b'\x13')
            ui.wait('Choose session', at)
            at = ui.send(b'\x1b')
            ui.wait('READY', at)
            at = ui.send('saved project draft')
            ui.wait('saved project draft', at)
            for target in [evidence / 'second', evidence / 'project']:
                at = ui.send(b'\x0f')
                ui.wait('Choose project', at)
                at = ui.send(b'\r')
                ui.wait('Folder path', at)
                at = ui.send(str(target) + '\r')
                ui.wait('Type `yes` to approve:', at)
                at = ui.send('yes\r')
                ui.wait('READY', at)
            ui.wait('saved project draft', at)
            ui.send(b'\x11')
        deadline = time.monotonic() + 60
        while ui.process.poll() is None and time.monotonic() < deadline:
            ui.pump()
        ui.process.wait(timeout=5)
        ui.pump(0)
        assert ui.process.returncode == (143 if interrupt else 0), ui.process.returncode
        assert b'was created for project' not in ui.data, 'shared SDK volume treated as project-owned'
        assert b'Found orphan containers' not in ui.data, 'GUI shares the resident worker project'
        assert not list((evidence / 'state/traces').glob('run-*/docker-client')), 'temporary Docker configuration not removed'
        assert termios.tcgetattr(ui.slave) == ui.before
        runs = list((evidence / 'state/traces').glob('run-*'))
        for run in runs:
            container = 'nomo-gui-' + run.name
            assert not subprocess.check_output(['docker', 'ps', '-aq', '--filter',
                                                 'name=^/' + container + '$'], text=True).strip()
        if not interrupt:
            assert len(runs) == 3
            for run in runs:
                for name in ['trace.json']:
                    report = json.loads((run / name).read_text())
                    assert report['outcome']['kind'] == 'completed', report['outcome']
                    assert report['termination']['local_work_settled']
        result = {'exit': ui.process.returncode, 'host_terminal_restored': True,
                  'containers_removed': True, 'project_handoff': not interrupt, 'project_draft_restored': not interrupt, 'external_requests': 0,
                  'capability_queries': ui.queries + ui.keyboard_queries, 'compose_warnings': 0,
                  'typing': STAGES['typing_launcher'], 'long_draft': STAGES['typing_long_draft']}
        (evidence / 'result.json').write_text(json.dumps(result, indent=2))
        print(result, flush=True)
        return 0
    finally:
        ui.close()


if __name__ == '__main__':
    if sys.argv[1:2] == ['--inside']:
        inside(sys.argv[2])
    else:
        raise SystemExit(host(sys.argv[1] if len(sys.argv) > 1 else 'live'))
