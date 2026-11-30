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
CLI = '/home/nomo/.cargo/etas-0276-release/install/bin/etas'
SOURCE_CLI = '/home/nomo/.cargo/etas-0264-release/install/bin/etas'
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
        self.server.received_at = time.monotonic()
        self.server.requests.append(value)
        (OUT / 'model-request.json').write_text(json.dumps(value, ensure_ascii=False, indent=2))
        if hasattr(self.server, 'response_gate'):
            self.server.response_gate.wait()
        reply = getattr(self.server, 'failures', {}).get(len(self.server.requests))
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
        if len(self.server.requests) in getattr(self.server, 'command_requests', ()):
            self.server.gate.wait()
            assert any(tool['function']['name'] == 'run_command' for tool in value['tools'])
            name = 'run_command'
            arguments = {'program': '/bin/sh', 'arguments': ['-c', getattr(self.server, 'command', 'printf model-tool-ok')]}
        elif len(self.server.requests) in getattr(self.server, 'file_requests', ()):
            name, arguments = 'create_file', {'pathname': 'declined-note.txt', 'content': 'synthetic'}
        else:
            assert not any(tool['function']['name'] == 'etas_emit_output' for tool in value['tools'])
            name, arguments = None, {'text': getattr(self.server, 'answer', LONG_ANSWER)}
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
                args = [*args, '--gui-settings', '--gui-model', model, '--gui-service', url,
                        '--gui-models', environment.get('NOMO_MODEL_CHOICES', ''), '--gui-host', name]
                environment.update(ETAS_HOST_MODEL_NAME=model, ETAS_HOST_MODEL_BASE_URL=url,
                                   ETAS_HOST_MODEL_API_KEY=environment.get('MINIMAX_API_KEY', 'synthetic-unused'),
                                   ETAS_HOST_MODEL_ALLOW_PRIVATE=environment.get('NOMO_MODEL_ALLOW_PRIVATE', 'false'))
            environment.update(
                NOMO_COMPILE_PROFILE_OUT='/proof/' + name + '.compile.profile.json',
                NOMO_EXEC_PROFILE_OUT='/proof/' + name + '.profile.json',
                NOMO_NATIVE_EVIDENCE='/proof/' + name + '-build')
            command = ['/bin/bash', '/workspace/scripts/nomo-application', '--flow', entry,
                       '--profile', profile, '--allow-effects',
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

    def expect_copy(self, text, start):
        payload = base64.b64encode(text.encode()).decode()
        self.wait(f'\x1b]52;;{payload}\x1b\\', start)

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

    def finish(self, expected=0):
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
        # Switch the terminal profile while paused. Answer its next query.
        ui.wait(BACKGROUND_QUERY, before, timeout=18)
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
        ui.wait(draft + '▏', at)
        latencies.append(round((time.monotonic() - before) * 1000, 3))
    size = len(ui.data) - start
    clears = ui.data[start:].count(b'\x1b[2J')
    assert clears == 0, 'typing repainted the entire conversation'
    assert max(latencies) < 250, f'typing latency regressed: {latencies} ms'
    for keys, marker in [(b'\x1b[D', 'typing4▏2'), (b'\x7f', 'typing▏2'),
                         (b'\x1b[3~', 'typing▏'), (b'\x1b[H', '▏typing'),
                         (b'\x1b[F', 'typing▏'), ('鹈鹕e\u0301', 'typing鹈鹕e\u0301▏'),
                         (b'\x7f', 'typing鹈鹕▏')]:
        at = ui.send(keys)
        ui.wait(marker, at)
    at = ui.send(b'\x15')
    ui.wait('▏', at)
    return {'key_ms': latencies, 'output_bytes': size, 'screen_clears': clears}


def long_draft(ui):
    at = ui.paste('draft ' * 200 + 'tail')
    ui.wait('tail▏', at)
    before = time.monotonic()
    at = ui.send('x')
    ui.wait('tailx▏', at)
    elapsed = round((time.monotonic() - before) * 1000, 3)
    at = ui.send(b'\x15')
    ui.wait('▏', at)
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
        ui.wait('▏ Your answer…', at)
        ui.command('1')
        # Select the second of two identical words by its displayed position.
        at = ui.paste('abc abc tail')
        ui.wait('abc abc tail▏', at)
        started = time.monotonic()
        at = ui.send(b'\x1b[<0;38;46M\x1b[<32;41;46M\x1b[<0;41;46m')
        ui.expect_copy('abc', at)
        released = time.monotonic()
        at = ui.command_shortcut('c')
        ui.expect_copy('abc', at)
        copied = time.monotonic()
        at = ui.command_shortcut('x')
        ui.expect_copy('abc', at)
        ui.wait('abc ▏ tail', at)
        record('selection_ms', {'drag_to_clipboard_request': round((released - started) * 1000),
                                'command_c_to_clipboard_request': round((copied - released) * 1000),
                                'command_x_to_draft_paint': round((time.monotonic() - copied) * 1000)})
        at = ui.send(b'\x1a')
        ui.wait('abc abc tail▏', at)
        at = ui.paste(' abc  ')
        ui.wait('abc abc tail abc  ▏', at)
        at = ui.send(b'\x15')
        ui.wait('▏ Message Nomo', at)
        at = ui.paste('A\t鹈鹕\nsecond')
        ui.wait('second▏', at)
        at = ui.send(b'\x1b[<0;35;45M\x1b[<32;36;46M\x1b[<0;36;46m')
        ui.expect_copy('\t鹈鹕\nse', at)
        at = ui.command_shortcut('x')
        ui.expect_copy('\t鹈鹕\nse', at)
        ui.wait('A▏cond', at)
        at = ui.send(b'\x1a')
        ui.wait('second▏', at)
        at = ui.send(b'\x15')
        ui.wait('▏ Message Nomo', at)
        at = ui.paste('code 鹈鹕')
        ui.wait('code 鹈鹕▏', at)
        at = ui.send(b'\x01\x03')
        ui.expect_copy('code 鹈鹕', at)
        at = ui.send(b'\x18')
        ui.expect_copy('code 鹈鹕', at)
        ui.wait('▏ Message Nomo', at)
        at = ui.send(b'\x1a')
        ui.wait('code 鹈鹕▏', at)
        at = ui.send(b'\x19')
        ui.wait('▏ Message Nomo', at)
        at = ui.paste('x' * 150)
        ui.wait('x' * 53 + '▏', at)
        assert b'\x1b[45;31H' in ui.data[at:] and b'\x1b[46;31H' in ui.data[at:]
        at = ui.send(b'\x15')
        ui.wait('▏ Message Nomo', at)
        at = ui.send(b'\x07')
        ui.wait('Select text: drag, then copy', at)
        at = ui.paste(PROMPT.replace('\n', '\r\n', 1).replace('\n    line_1', '\r    line_1'))
        ui.wait('不要修改文件。▏', at)
        assert not server.requests
        for _ in range(3):
            at = ui.send(b'\x1b[<64;60;43M')
        ui.wait('请只回复测试确认。', at)
        at = ui.send(b'\x1b[6~')
        ui.wait('不要修改文件。▏', at)
        at = ui.send(b'\x1b[F')
        ui.send(b'!')
        ui.wait('不要修改文件。!▏', at)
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
        ui.wait('Read @note.txt ▏', at)
        ui.send(b'\x15')
        at = ui.send('/res')
        ui.wait('Tab complete', at)
        at = ui.send(b'\t')
        ui.wait('/resume ▏', at)
        ui.send(b'\x15')
        at = ui.send('First request\r')
        ui.wait('Thinking…', at)
        at = ui.send('Follow-up request\r')
        ui.wait('Queued 1', at)
        at = ui.send(b'\x1b[A')
        ui.wait('Follow-up request▏', at)
        at = ui.send(b'\r')
        ui.wait('Queued 1', at)
        at = ui.send('My draft')
        ui.wait('My draft▏', at)
        server.response_gate.set()
        deadline = time.monotonic() + 20
        while len(server.requests) < 2 and time.monotonic() < deadline:
            ui.pump()
        assert len(server.requests) == 2
        ui.wait('READY', at)
        assert 'Follow-up request' in json.dumps(server.requests[1])
        assert 'My draft' not in json.dumps(server.requests)
        at = ui.send(b'\x1b[A')
        ui.wait('Follow-up request▏', at)
        at = ui.send(b'\x1b[A')
        ui.wait('First request▏', at)
        at = ui.send(b'\x1b[B\x1b[B')
        ui.wait('My draft▏', at)
        ui.send(b'\x03')  # clear just the draft
        server.response_gate.clear()
        at = ui.send('Interrupt this turn\r')
        ui.wait('Thinking…', at)
        deadline = time.monotonic() + 10
        while len(server.requests) < 3 and time.monotonic() < deadline:
            ui.pump()
        assert len(server.requests) == 3
        at = ui.send('Held follow-up\r')
        ui.wait('Queued 1', at)
        at = ui.send(b'\x1b')
        ui.wait('You stopped this turn.', at, timeout=12)
        ui.wait('READY', at)
        ui.wait('Held 1', at)
        assert len(server.requests) == 3
        server.response_gate.set()
        at = ui.send(b'\x1b[A')
        ui.wait('Held follow-up▏', at)
        ui.command('', 'Reply from the local fixture.')
        assert len(server.requests) == 4
        ui.send(b'\x11')
        record('conversation-controls', dict(ui.finish(), local_requests=4, external_requests=0))
    finally:
        server.response_gate.set()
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
        restored.wait('saved-draft▏', at)
        at = restored.send(b'\x12')
        restored.wait('native-0-run-0', at)
        restored.wait('Enter close record', at)
        at = restored.send(b'\r')
        restored.wait('READY', at)
        restored.wait('saved-draft▏', at)
        restored.send(b'\x11')
        record('interrupted', restored.finish())
        report = json.loads((OUT / 'interrupted.trace.json').read_text())
        assert not any(event.get('request_kind') == 'model' for event in report['events'])
    finally:
        restored.close()


def tool():
    server = ThreadingHTTPServer(('127.0.0.1', 0), Model)
    server.requests = []
    server.command_requests = (1, 3)
    server.failures = {4: (503, {'error': {'message': 'Temporarily unavailable'}})}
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
        ui.wait('queued draft▏', at)
        assert not server.gate.is_set()
        server.gate.set()
        ui.wait('Type `yes` to approve:', at)
        assert b'"program":"/bin/sh"' in ui.data[at:]
        assert b'printf model-tool-ok' in ui.data[at:]
        assert 'Running run_command · /bin/sh'.encode() in ui.data[at:]
        ui.command('yes', 'MODEL_TOOL_VERIFIED')
        assert len(server.requests) == 2
        assert 'model-tool-ok' in json.dumps(server.requests[-1])
        assert 'queued draft' not in json.dumps(server.requests[-1])
        ui.wait('Completed in', at)
        at = ui.send(b'\x1b[<64;45;20M')
        ui.wait('Interaction transcript line 043', at)
        assert b'MODEL_TOOL_VERIFIED' not in ui.data[at:]
        top = re.search(rb'\x1b\[5;31H\x1b\[[0-9;]*mInteraction transcript line (\d+)', ui.data[at:])
        assert top, 'missing first visible row after scrolling'
        at = ui.send(b'\x1b[<0;59;5M\x1b[<32;61;5M\x1b[<0;61;5m')
        ui.expect_copy(top[1].decode(), at)
        # Release copies once; the following full paint must retain the visible selection.
        ui.wait('Drag to copy', at)
        after_frame = ui.data.index(b'Drag to copy', at)
        ui.wait('\x1b[5;59H\x1b[0;7m' + top[1].decode(), after_frame, timeout=3)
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
        ui.wait('▏', at)
        at = ui.send('Run the synthetic command again.\r')
        ui.wait('Type `yes` to approve:', at)
        ui.command('yes', 'Model error')
        assert len(server.requests) == 4
        assert 'model-tool-ok' in json.dumps(server.requests[-1]['messages'])
        assert b'Tool requested' in ui.data[at:] and b'Tool returned' in ui.data[at:]
        assert 'returned from run_command'.encode() in ui.data
        ui.send(b'\x11')
        record('tool', dict(ui.finish(), model_requests=4, native_approvals=2,
                           failure_after_tool=True,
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
    usage = {'prompt_tokens': 100, 'completion_tokens': 30, 'total_tokens': 130}
    def response(reason, **fields):
        return (200, {'choices': [{'message': {'role': 'assistant', **fields}, 'finish_reason': reason}],
                      'usage': usage})

    rejected = {'error': {'message': 'Synthetic provider error'}}
    unavailable = 'The model request failed.'
    cases = [
        ('Authentication', (401, rejected), unavailable),
        ('Rate limit', (429, rejected), unavailable),
        ('Service unavailable', (503, rejected), unavailable),
        ('Connection closed', 'disconnect', unavailable),
        ('Request timed out', 'timeout', unavailable),
        ('Malformed JSON', (200, b'{'), unavailable),
        ('Blank answer', response('stop', content='   '), 'empty reply'),
        ('Refusal', response('content_filter', content=None), 'declined to generate'),
        ('Unknown tool', response('tool_calls', content=None, tool_calls=[{'id': 'unknown',
            'type': 'function', 'function': {'name': 'not_a_real_tool', 'arguments': '{}'}}]),
            'invalid tool request'),
        ('Truncation', response('length', content='unfinished'), 'reached its output limit'),
    ]
    server.failures = {i: reply for i, (_, reply, _) in enumerate(cases, 1)}
    server.failures[len(cases) + 2] = (402, rejected)
    server.answer = 'RECOVERY_OK'
    threading.Thread(target=server.serve_forever, daemon=True).start()
    environment = {'NOMO_MODEL_BASE_URL': f'http://127.0.0.1:{server.server_port}/v1',
                   'NOMO_MODEL_ALLOW_PRIVATE': 'true', 'MINIMAX_API_KEY': 'synthetic-unused'}
    environment.update(ETAS_HOST_MODEL_REQUEST_DEADLINE_MS='1500', ETAS_HOST_MODEL_CONNECT_TIMEOUT_MS='1000')
    ui = Terminal('recovery', 'live', ['--workspace', '/project'], environment)
    try:
        ui.wait('READY')
        for i, (label, _, expected) in enumerate(cases, 1):
            at = ui.send(label + ' synthetic request\r')
            ui.wait(expected, at)
            ui.wait('READY', at)
            assert b'\x1b[?1049l' not in ui.data[at:]
            assert b'RECOVERY REQUIRED' not in ui.data[at:]
            assert len(server.requests) == i, label
        at = ui.send('Final explicit synthetic request\r')
        ui.wait('RECOVERY_OK', at)
        ui.wait('READY', at)
        fcntl.ioctl(ui.slave, termios.TIOCSWINSZ, struct.pack('HHHH', 48, 200, 0, 0))
        ui.command('/runs', '"phase":"failed"')
        at = ui.send('/compact\r')
        ui.wait('Model error', at)
        ui.wait('The model request failed.', at)
        ui.wait('READY', at)
        assert b'Summary saved' not in ui.data[at:]
        Path('/project/.nomo.toml').write_text('[project]\nmax_output_tokens = 4096\n')
        at = ui.send('Check the configured output limit\r')
        for program in [b'/bin/taplo', b'/usr/bin/jq']:
            ui.wait('Type `yes` to approve:', at)
            assert program in ui.data[at:] and b'max_output_tokens' in ui.data[at:]
            at = ui.send('yes\r')
        ui.wait('Set max_output_tokens to 131072', at)
        ui.wait('READY', at)
        ui.send(b'\x11')
        record('recovery', ui.finish())
        trace = json.loads((OUT / 'recovery.trace.json').read_text())
        assert any(event.get('outcome', {}).get('code') == 'ProviderRejected' for event in trace['events'])
    finally:
        ui.close()
        server.shutdown()
    restored = Terminal('restored', 'live', ['--workspace', '/project'], environment)
    try:
        restored.wait('READY')
        restored.wait('Model error')
        restored.wait('reached its output limit')
        restored.wait('RECOVERY_OK')
        restored.send(b'\x11')
        record('restored', restored.finish())
    finally:
        restored.close()
    assert len(server.requests) == len(cases) + 2
    record('requests', {'local_provider': len(server.requests), 'external_provider': 0, 'automatic_replays': 0})


def models():
    global OUT
    root = Path(__file__).resolve().parents[1]
    OUT = evidence = Path(tempfile.mkdtemp(prefix='nomo-gui-models-'))
    for name in ['project', 'state', 'cache']:
        (evidence / name).mkdir()
    print(f'Evidence: {evidence}', flush=True)
    server = ThreadingHTTPServer(('127.0.0.1', 0), Model)
    server.requests = []
    # Exact malformed outer envelope observed with the compatible provider.
    body = 'Readable reply · 鹈鹕 café\n\n- Explore files\n- Edit code'
    server.answer = '{"text": "' + json.dumps({'type': 'text', 'text': body}, ensure_ascii=False, separators=(',', ':')) + '"}'
    threading.Thread(target=server.serve_forever, daemon=True).start()
    environment = {'NOMO_MODEL_BASE_URL': f'http://host.docker.internal:{server.server_port}/v1',
                   'NOMO_MODEL_NAME': 'model-a', 'NOMO_MODEL_CHOICES': 'model-a,model-b',
                   'NOMO_MODEL_ALLOW_PRIVATE': 'true', 'MINIMAX_API_KEY': 'synthetic-unused',
                   'NOMO_MODEL_API_KEY': '', 'NOMO_MODEL_API_KEY_FILE': '',
                   'NOMO_NATIVE_STATE': str(evidence / 'state'),
                   'NOMO_GUI_CACHE_DIR': str(evidence / 'cache')}
    ui = Terminal('models', 'live', [], environment,
                  command=[str(root / 'gui/run'), str(evidence / 'project')], cwd=root)
    try:
        ui.wait('READY')
        ui.wait(' Model model-a')
        ui.wait('model-a')
        ui.command('Hello', 'Readable reply · 鹈鹕 café')
        ui.wait('- Explore files')
        ui.wait('- Edit code')
        ui.wait('READY')
        assert b'"type":"text"' not in ui.data and b'{"text":' not in ui.data
        at = ui.send('saved model draft')
        ui.wait('saved model draft▏', at)
        at = ui.send(b'\x1b[<0;104;45M\x1b[<0;104;45m')
        ui.wait('Choose model', at)
        ui.wait('model-b', at)
        ui.wait(environment['NOMO_MODEL_BASE_URL'], at)
        at = ui.send('MODEL-B')
        ui.wait('Filter: MODEL-B', at)
        ui.wait('› model-b', at)
        at = ui.send(b'\r')
        ui.wait('Type `yes` to approve:', at)
        at = ui.send('yes\r')
        ui.wait('READY', at)
        ui.wait('model-b', at)
        ui.wait('saved model draft▏', at)
        ui.wait('Readable reply · 鹈鹕 café', at)
        assert len(server.requests) == 1, 'switching the model generated a request'
        server.answer = '{"result":"ok"}'
        ui.command('', '{"result":"ok"}')
        ui.wait('READY')
        assert [item['model'] for item in server.requests] == ['model-a', 'model-b']
        assert 'saved model draft' in json.dumps(server.requests[-1], ensure_ascii=False)
        at = ui.send('/model\r')
        ui.wait('Choose model', at)
        at = ui.send('model-c\r')
        ui.wait('Model ID', at)
        ui.wait('model-c▏', at)
        at = ui.send(b'\r')
        ui.wait('Type `yes` to approve:', at)
        at = ui.send('yes\r')
        ui.wait('READY', at)
        ui.wait(' Model model-c', at)
        ui.wait('{"result":"ok"}', at)
        times = re.findall(rb'\d{4}-\d\d-\d\d \d\d:\d\d:\d\d', ui.data[ui.data.rfind(CANVAS_CLEAR):])
        assert len(times) >= 4, 'both user and assistant messages need stored wall times'
        def resume(command, model):
            at = ui.send(command + '\r')
            ui.wait('Type `yes` to approve:', at)
            at = ui.send('yes\r')
            ui.wait(' Model ' + model, at)
            ui.wait('READY', at)
        resume('/new Independent session', 'model-a')
        ui.command('Second session only', '{"result":"ok"}')
        resume('/resume native-0', 'model-c')
        assert times == re.findall(rb'\d{4}-\d\d-\d\d \d\d:\d\d:\d\d', ui.data[ui.data.rfind(CANVAS_CLEAR):])
        ui.command('Back in first session', '{"result":"ok"}')
        assert [item['model'] for item in server.requests] == ['model-a', 'model-b', 'model-a', 'model-c']
        assert 'Second session only' not in json.dumps(server.requests[-1])

        ui.send(b'\x11')
        record('models', dict(finish_launcher(ui, evidence), models_requested=[item['model'] for item in server.requests], independent_sessions=True, restored_wall_times=True,
                             custom_model_selected='model-c', draft_preserved=True,
                             conversation_preserved=True, text_envelope_unwrapped=True,
                             requested_json_preserved=True))
    finally:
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
            ui.wait('Esc to answer', at)
            ui.send(b'\x1b')
        ui.wait('\x1b8\x1b[1AType `yes` to approve:\x1b8', at)
        assert b'\x1b8\x1b[2APermission required:' in ui.data[at:]
        launches = set((evidence / 'state/traces').glob('run-*'))
        at = ui.paste('no', framed=False)
        ui.send('\r')
        ui.wait('Approval declined.', at)
        ui.wait('READY', at)
        assert launches == set((evidence / 'state/traces').glob('run-*')), 'denial restarted the Host'
        assert b'\x1b[?1049l' not in ui.data and b'analysis::' not in ui.data

    try:
        ui.wait('Request stopped')
        ui.wait('READY')
        ui.send(b'\x10')
        ui.wait('Choose model')
        at = ui.send('model-b\r')
        decline(at)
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
        at = ui.send('鹈鹕')
        ui.wait('鹈鹕▏', at)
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
                          'text': '\n'.join([line, chinese] * 16)}]}
    Path('/project/history.json').write_text(json.dumps(packet))
    ui = Terminal('drag', 'live', ['--workspace', '/project', '--import', 'history.json'])
    def measured(data, marker):
        started = time.perf_counter()
        at = ui.send(data)
        ui.wait(marker, at)
        return round((time.perf_counter() - started) * 1000, 1), at
    try:
        ui.wait('READY')
        ui.wait(line)
        first, _ = measured(b'\x1b[<0;31;6M\x1b[<32;32;6M', 'Dr\x1b[0m')
        last = 30 + len(line)
        sweep = b''.join(f'\x1b[<32;{x};6M'.encode() for x in range(33, last + 1))
        follow, at = measured(sweep, '!\x1b[0m')
        frames = ui.data[at:].count(b'\x1b[0;7m')
        release, _ = measured(f'\x1b[<0;{last};6m'.encode(),
                              '\x1b]52;;' + base64.b64encode(line.encode()).decode() + '\x1b\\')
        assert frames < (last - 32) // 2, 'drag motion was painted cell by cell'
        ui.wait('Drag to copy', at)
        wide_first, _ = measured(b'\x1b[<0;31;7M\x1b[<32;32;7M', '选\x1b[0m')
        edge = 30 + len(chinese) * 2
        wide_steps = []
        for n, char in enumerate(chinese[1:5], start=2):
            elapsed, _ = measured(f'\x1b[<32;{30 + 2*n};7M'.encode(), char + '\x1b[0m')
            wide_steps.append(elapsed)
        wide_follow, _ = measured(b''.join(f'\x1b[<32;{x};7M'.encode() for x in range(41, edge + 1)), '终\x1b[0m')
        # Retract back across the row boundary; the first Chinese character and
        # the tail of the ASCII row must agree with the clipboard on release.
        cross, at = measured(f'\x1b[<32;{last};6M'.encode(), '!\x1b[0m')
        at_up = ui.send(f'\x1b[<0;{last};6m')
        ui.expect_copy('!\n选', at_up)
        assert b'\x1b[2J' not in ui.data[at:at_up], 'reversing a drag cleared the entire screen'
        ui.send(b'\x11')
        record('drag', dict(ui.finish(), first_ms=first, follow_ms=follow, release_ms=release,
                            motion_events=last - 32, highlight_runs=frames, wide_first_ms=wide_first,
                            wide_step_ms=wide_steps, wide_follow_ms=wide_follow, cross_row_ms=cross))
    finally:
        ui.close()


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
            ui.wait(target, at)
            elapsed = round((time.perf_counter() - started) * 1000)
            ui.wait('READY', at)
            return elapsed, round((time.perf_counter() - started) * 1000)
        switch_start = time.time_ns() // 1000
        switch_ms, cold_ready_ms = click_title(b'Long switch fixture', 'LATEST SAVED ANSWER')
        switch_end = time.time_ns() // 1000
        click_title(b'Short switch fixture', 'What would you like to work on?')
        revisit_ms, warm_ready_ms = click_title(b'Long switch fixture', 'LATEST SAVED ANSWER')
        prompt = 'Time the visible send frame'
        at = ui.send(prompt)
        ui.wait(prompt + '▏', at)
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
        ui.wait('Message 000 in saved history.', at, timeout=60)
        ui.send(b'\x11')
        result = ui.finish()
        trace = json.loads((OUT / 'latency.trace.json').read_text())
        reads = [event for event in trace['events'] if event.get('qualified_action') == 'Memory.read'
                 and switch_start <= event['started_at_unix_micros'] <= switch_end]
        record('latency', dict(result, events=len(events), last_bytes=len(events[-1]['text'].encode()),
                               click_to_latest_ms=switch_ms, cold_ready_ms=cold_ready_ms, revisit_ms=revisit_ms,
                               revisit_ready_ms=warm_ready_ms, enter_to_echo_ms=echo_ms,
                               enter_to_thinking_ms=thinking_ms, next_thinking_frame_ms=tick_ms, longest_thinking_gap_ms=max(gaps),
                               switch_memory_reads=len(reads), earliest_reachable=True))
        assert max(echo_ms, thinking_ms) < 1200, 'the prompt waited for history layout or the model'
        assert len(reads) < len(events), 'session switch read the whole archive'
    finally:
        server.response_gate.set()
        ui.close()
        server.shutdown()


def inside(mode):
    try:
        {'controls': conversation_controls, 'latency': session_latency, 'drag': drag, 'demo': demo, 'live': live, 'recovery': recovery, 'models': models, 'smoke': smoke, 'tool': tool, 'busy': busy, 'startup': startup_inside}[mode]()
    finally:
        record('resources', {name: (Path('/sys/fs/cgroup') / name).read_text()
                            for name in ['memory.max', 'memory.peak', 'memory.events']})


def host(mode):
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
    command = ['docker', 'run', '--rm', '--network', 'none', '--init',
               '--cpus', '8', '--memory', '4g', '--memory-swap', '4g', '--pids-limit', '256',
               '--user', f'{uid}:{gid}', '--group-add', '10001', '--read-only',
               '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges:true',
               '--tmpfs', '/tmp:rw,nosuid,nodev,noexec,size=512m,mode=1777']
    for cache in ['/workspace/.etas']:
        command += ['--tmpfs', f'{cache}:rw,nosuid,nodev,noexec,size=16m,uid={uid},gid={gid},mode=0700']
    mounts = [(root, '/workspace', True), (evidence / 'project', '/project', False),
              (Path(os.environ.get('NOMO_TEST_APP_CACHE', evidence / 'cache')), '/native-code-cache', False),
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


def startup_inside():
    workspace = os.environ['NOMO_TEST_WORKSPACE']
    environment = {'NOMO_MODEL_BASE_URL': 'http://127.0.0.1:1/v1',
                   'NOMO_MODEL_ALLOW_PRIVATE': 'true', 'MINIMAX_API_KEY': 'synthetic-unused'}
    cases = [('cold_artifact', ['--import', 'history.json']),
             ('source_0264', ['--latest']), ('warm_artifact', ['--latest'])]
    for name, args in cases:
        if name == 'source_0264':
            command = [SOURCE_CLI, '--no-config', '--cache', 'read-write',
                       '--cache-root', '/proof/source-cache',
                       '--profile-out', '/proof/' + name + '.profile.json',
                       'run', '/workspace', '--flow', 'native_tui', '--profile', 'nomo-tui',
                       '--allow-effects', '--trace-out', '/proof/' + name + '.trace.json',
                       '--args', '--workspace', workspace, *args]
            native = dict(environment, ETAS_HOST_MODEL_API_KEY='synthetic-unused',
                          ETAS_HOST_MODEL_BASE_URL=environment['NOMO_MODEL_BASE_URL'],
                          ETAS_HOST_MODEL_ALLOW_PRIVATE='true')
            ui = Terminal(name, 'live', [], native, command=command)
        else:
            ui = Terminal(name, 'live', ['--workspace', workspace, *args], environment)
        try:
            ui.wait('n o m o')
            frame = time.monotonic() - ui.started
            ui.wait('READY')
            ready = time.monotonic() - ui.started
            ui.wait('Two saved messages · 鹈鹕 café.')
            ui.send(b'\x11')
            result = ui.finish()
            profile = json.loads((OUT / (name + '.profile.json')).read_text())
            frontend = sum(s['duration_ns'] for s in profile['spans'] if s['name'] == 'frontend.check') / 1e9
            result.update(first_frame_s=round(frame, 3), ready_s=round(ready, 3),
                          frontend_check_s=round(frontend, 3), restored_messages=2)
            compile_path = OUT / (name + '.compile.profile.json')
            if compile_path.exists():
                build = json.loads(compile_path.read_text())
                result['compile_s'] = round(build['total_duration_ns'] / 1e9, 3)
                result['artifact_hit'] = next(c['value'] for c in build['counters'] if c['name'] == 'compile.artifact_hit')
                result['exec_load_s'] = round(sum(s['duration_ns'] for s in profile['spans']
                    if s['name'] == 'exec.load_artifact') / 1e9, 3)
                assert not frontend, 'exec entered frontend.check'
            record(name, result)
        finally:
            ui.close()
    assert STAGES['warm_artifact']['artifact_hit'] == 1
    assert STAGES['warm_artifact']['first_frame_s'] < STAGES['source_0264']['first_frame_s']
    record('requests', {'model': 0, 'external_provider': 0})
    record('artifact', {'bytes': Path('/native-code-cache/artifacts/native_tui.artifact').stat().st_size})


def startup():
    global OUT
    root = Path(__file__).resolve().parents[1]
    OUT = evidence = Path(tempfile.mkdtemp(prefix='nomo-0276-startup-'))
    for name in ['project', 'state', 'cache', 'control', 'proof']:
        (evidence / name).mkdir()
    packet = {'format': 'nomo-native-conversation-1',
              'session': {'id': 'source', 'workspace': 'synthetic', 'title': 'Small saved conversation', 'metadata': '{}'},
              'events': [{'id': '0', 'role': 'user', 'name': '', 'text': 'Keep my short request.'},
                         {'id': '1', 'role': 'assistant', 'name': '', 'text': 'Two saved messages · 鹈鹕 café.'}]}
    (evidence / 'project/history.json').write_text(json.dumps(packet, ensure_ascii=False))
    print(f'Evidence: {evidence}', flush=True)
    status = container('startup', evidence)
    if status:
        return status
    return startup_launcher(evidence)


def startup_launcher(evidence):
    global OUT
    root = Path(__file__).resolve().parents[1]
    OUT = evidence
    STAGES.update(json.loads((evidence / 'proof/result.json').read_text()))
    previous_runs = set((evidence / 'state/traces').glob('run-*'))
    ui = Terminal('launcher_warm', 'live', [], environment={
        'MINIMAX_API_KEY': 'synthetic-unused', 'NOMO_MODEL_API_KEY_FILE': '', 'NOMO_MODEL_API_KEY': '',
        'NOMO_MODEL_BASE_URL': 'http://127.0.0.1:1/v1', 'NOMO_MODEL_ALLOW_PRIVATE': 'true',
        'NOMO_APPLICATION_CACHE_DIR': str(evidence / 'cache'), 'NOMO_NATIVE_STATE': str(evidence / 'state')},
        command=[str(root / 'gui/run'), str(evidence / 'project'), '--latest'], cwd=root)
    try:
        ui.wait('n o m o')
        frame = time.monotonic() - ui.started
        ui.wait('READY')
        ready = time.monotonic() - ui.started
        ui.wait('Two saved messages · 鹈鹕 café.')
        ui.send(b'\x11')
        result = finish_launcher(ui, evidence)
        run, = set((evidence / 'state/traces').glob('run-*')) - previous_runs
        build = json.loads((run / 'compile.profile.json').read_text())
        execution = json.loads((run / 'exec.profile.json').read_text())
        assert next(c['value'] for c in build['counters'] if c['name'] == 'compile.artifact_hit') == 1
        assert not any(s['name'] == 'frontend.check' for s in execution['spans'])
        record('launcher_warm', dict(result, first_frame_s=round(frame, 3), ready_s=round(ready, 3), artifact_hit=1))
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
    ui.wait('abc123abc▏', at)
    assert re.search('abc123abc▏'.encode() + rb'\x1b\[\d+X', ui.data[at:]), 'draft padding was printed as spaces'
    # Both gestures were captured on Terminal.app. Send actual control bytes to
    # the public launcher, including its host PTY and Docker Compose transport.
    at = ui.send(b'\x1b[<0;90;47M\x1b[<32;91;47M\x1b[<32;92;47M\x1b[<32;93;47M\x1b[<0;93;47m')
    ui.expect_copy('123', at)
    at = ui.send(b'\x03')  # Ctrl+C
    ui.expect_copy('123', at)
    at = ui.send(b'\x1b[F\x16')  # End, Ctrl+V
    ui.wait('abc123abc123▏', at)
    at = ui.send(b'\x1a')  # Ctrl+Z
    ui.wait('abc123abc▏', at)
    at = ui.send(b'\x1b[<0;93;47M\x1b[<32;92;47M\x1b[<32;91;47M\x1b[<32;90;47M\x1b[<0;90;47m')
    ui.expect_copy('123', at)
    at = ui.send(b'\x18')  # Ctrl+X
    ui.wait('abc▏abc', at)
    at = ui.send(b'\x07')  # Native selection mode must let the next undo through.
    ui.wait('Select text: drag, then copy', at)
    at = ui.send(b'\x1a')
    ui.wait('abc123abc▏', at)
    at = ui.send(b'\x19')
    ui.wait('abc▏abc', at)
    at = ui.send(b'\x19\x16')  # An empty redo stack must not capture later keys.
    ui.wait('abc123▏abc', at)
    # System clipboard paste over a mouse range is a single undoable edit.
    at = ui.send(b'\x1b[<0;90;47M\x1b[<32;93;47M\x1b[<0;93;47m')
    ui.expect_copy('123', at)
    at = ui.paste('X')
    ui.wait('abcX▏abc', at)
    at = ui.send(b'\x1a')
    ui.wait('abc123▏abc', at)
    at = ui.send(b'\x15')
    ui.wait('▏ Message Nomo', at)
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
            ui.wait('saved project draft▏', at)
            for target in [evidence / 'second', evidence / 'project']:
                at = ui.send(b'\x0f')
                ui.wait('Choose project', at)
                at = ui.send(b'\r')
                ui.wait('Folder path', at)
                at = ui.send(str(target) + '\r')
                ui.wait('Type `yes` to approve:', at)
                at = ui.send('yes\r')
                ui.wait('READY', at)
            ui.wait('saved project draft▏', at)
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
