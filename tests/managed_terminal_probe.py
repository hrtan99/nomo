"""Positive retained managed-PTY candidate on the selected SDK; no model requests.

Run from the host: python3 tests/managed_terminal_probe.py
Fresh synthetic project, approvals bound to the fixture, retained evidence.
"""
from pathlib import Path
import hashlib
import json
import os
import pty
import re
import select
import shutil
import subprocess
import time
import sys
import tempfile

OUT = Path('/proof')
SDK = Path('/home/nomo/.cargo/etas-0262-release')
CLI = str(SDK / 'install/bin/etas')
TEXT = '鹈鹕 café\n'
SCRIPT = 'test -t 0 && test -t 1 && test -t 2 || exit 99; printf "pid:%s\\n" "$$"; stty size; printf "tty-ready\\n"; IFS= read -r line; stty size; printf "尾:%s" "$line" >&2; exit 7'
STOP_SCRIPT = 'printf "stop-ready\\n"; IFS= read -r line'
STAGES = {}


def save():
    (OUT / 'stages.json').write_text(json.dumps(STAGES, ensure_ascii=False, indent=2) + '\n')


def run(label, args):
    before = time.monotonic()
    with (OUT / (label + '.stdout')).open('w') as stdout, (OUT / (label + '.stderr')).open('w') as stderr:
        result = subprocess.run([CLI, '--no-config', '--cache', 'off', *args], stdout=stdout, stderr=stderr, timeout=240)
    STAGES[label] = {'exit': result.returncode, 'seconds': time.monotonic() - before}
    save()
    print(label, STAGES[label], flush=True)
    assert result.returncode == 0, label


def tagged(text, tag):
    return [json.loads(line.split(tag, 1)[1]) for line in text.splitlines() if tag in line]


class Client:
    def __init__(self, name):
        self.name = name
        self.output = bytearray()
        self.approvals = 0
        self.stop_id = None
        self.master, slave = pty.openpty()
        args = [CLI, '--no-config', '--cache', 'read-write', '--cache-root', '/proof/cache',
                'run', '/workspace', '--flow', 'native_project', '--profile', 'nomo-native',
                '--allow-effects', '--trace-out', '/proof/' + name + '.trace.json',
                '--args', '--workspace', '/project']
        self.process = subprocess.Popen(args, stdin=slave, stdout=slave, stderr=slave, cwd='/workspace')
        os.close(slave)

    def collect(self, prompt=True, approve=False, timeout=120):
        before = time.monotonic()
        start = len(self.output)
        approvals = 0
        while time.monotonic() - before < timeout:
            if select.select([self.master], [], [], 0.2)[0]:
                try:
                    data = os.read(self.master, 65536)
                except OSError:
                    break
                if not data:
                    break
                self.output.extend(data)
                (OUT / (self.name + '.txt')).write_bytes(self.output)
                fresh = self.output[start:]
                if approve and fresh.count(b'Type `yes` to approve:') > approvals:
                    value = tagged(fresh.decode(), '[TERMINAL] ')[-1]
                    if isinstance(value, str):
                        assert value == self.stop_id, value
                    elif 'program' in value:
                        assert value['program'] == '/bin/sh' and value['arguments'] in (['-c', SCRIPT], ['-c', STOP_SCRIPT]), value
                    elif 'rows' in value:
                        assert value['cols'] == 120 and value['rows'] == 40, value
                    else:
                        assert value['bytes'] == len(TEXT.encode()), value
                    os.write(self.master, b'yes\n')
                    approvals += 1
                    self.approvals += 1
                if prompt and b'nomo> ' in fresh:
                    return fresh.decode()
            elif self.process.poll() is not None:
                break
        assert not prompt, 'native prompt not reached: ' + self.name
        return self.output[start:].decode()

    def send(self, value):
        before = time.monotonic()
        os.write(self.master, (value + '\n').encode())
        result = self.collect(approve=True)
        print(value.split(' ', 2)[:2], round(time.monotonic() - before, 3), flush=True)
        return result

    def leave(self):
        os.write(self.master, b'/quit\n')
        self.collect(prompt=False, timeout=60)
        assert self.process.wait(timeout=5) == 0

    def close(self):
        if self.process.poll() is None:
            self.process.terminate()
            try:
                self.process.wait(timeout=10)
            except subprocess.TimeoutExpired:
                self.process.kill()
                self.process.wait()
        os.close(self.master)


def trace(name):
    data = json.loads((OUT / (name + '.trace.json')).read_text())
    assert data['outcome']['kind'] == 'completed', data['outcome']
    assert data['termination']['local_work_settled'] is True
    assert all(not operation['cleanup_errors'] for operation in data['termination']['operations'])
    events = [item for item in data['events'] if item['kind'] == 'host_request_started']
    assert not any(item.get('qualified_action', '').startswith('Agentic.') for item in events)
    return {'completed': True, 'local_work_settled': True,
            'clock_requests': [item['qualified_action'] for item in events if item.get('qualified_action', '').startswith('Clock.')],
            'pty_requests': [item['qualified_action'] for item in events if '_pty' in item.get('qualified_action', '')]}


def main():
    shutil.copy2(SDK / 'binary.json', OUT / 'sdk.json')
    example = OUT / 'managed_pty'
    source = SDK / 'src/cli/examples/managed_pty'
    shutil.copytree(source, example)
    original = {str(p.relative_to(source)): hashlib.sha256(p.read_bytes()).hexdigest()
                for p in source.rglob('*') if p.is_file()}
    run('example_lock', ['pkg', 'lock', str(example)])
    run('official_example', ['run', str(example), '--allow-effects', '--trace-out', '/proof/official.trace.json'])
    assert all(hashlib.sha256((example / p).read_bytes()).hexdigest() == digest for p, digest in original.items())
    STAGES['official_trace'] = trace('official')
    save()
    first = Client('native')
    try:
        before = time.monotonic()
        first.collect(timeout=240)
        STAGES['native_startup'] = {'seconds': time.monotonic() - before}
        save()
        print('native prompt reached', STAGES['native_startup'], flush=True)
        started = tagged(first.send('/terminal start ' + json.dumps(['/bin/sh', '-c', SCRIPT])), '[PTY    ] ')[-1]
        terminal = started['terminal']['id']
        assert started['availability'] == 'live', started
        page = tagged(first.send('/terminal read ' + terminal), '[PTY OUT] ')[-1]
        output, cursor = page['text'], page['next_offset']
        deadline = time.monotonic() + 60
        while 'tty-ready\r\n' not in output and time.monotonic() < deadline:
            page = tagged(first.send('/terminal read ' + terminal + ' ' + str(int(cursor))), '[PTY OUT] ')[-1]
            output += page['text']
            cursor = page['next_offset']
        child = re.search(r'pid:(\d+)', output).group(1)
        assert output == 'pid:' + child + '\r\n24 80\r\ntty-ready\r\n', repr(output)
        waited = tagged(first.send('/terminal read ' + terminal + ' ' + str(int(cursor))), '[PTY OUT] ')[-1]
        assert waited['text'] == '' and waited['next_offset'] == cursor
        resized = tagged(first.send('/terminal resize ' + terminal + ' 120 40'), '[PTY    ] ')[-1]
        assert resized['size'] == {'cols': 120, 'rows': 40}, resized
        first.send('/terminal write ' + terminal + ' ' + json.dumps(TEXT, ensure_ascii=False))
        deadline = time.monotonic() + 60
        while page['terminal']['head']['state'] == 'running' and time.monotonic() < deadline:
            page = tagged(first.send('/terminal read ' + terminal + ' ' + str(int(cursor))), '[PTY OUT] ')[-1]
            output += page['text']
            cursor = page['next_offset']
        expected = 'pid:' + child + '\r\n24 80\r\ntty-ready\r\n' + TEXT.replace('\n', '\r\n') + '40 120\r\n尾:' + TEXT.rstrip('\n')
        assert output == expected, repr(output)
        assert page['terminal']['head']['state'] == 'exited', page
        assert page['terminal']['head']['exit'] == {'name': 'Some', 'fields': [{'name': 'Code', 'fields': [7]}]}, page
        assert page['terminal']['availability'] == 'unavailable', page
        STAGES['native_pty'] = {'terminal': terminal, 'pid': child, 'text': output,
                                'head': page['terminal']['head'], 'approvals': first.approvals}
        save()
        stopped = tagged(first.send('/terminal start ' + json.dumps(['/bin/sh', '-c', STOP_SCRIPT])), '[PTY    ] ')[-1]
        stop_id = stopped['terminal']['id']
        ready = tagged(first.send('/terminal read ' + stop_id), '[PTY OUT] ')[-1]
        assert ready['text'] == 'stop-ready\r\n', ready
        first.stop_id = stop_id
        stopped = tagged(first.send('/terminal stop ' + stop_id), '[PTY    ] ')[-1]
        assert stopped['head']['state'] in ('stopped', 'exited') and stopped['availability'] == 'unavailable', stopped
        STAGES['native_stop'] = stopped['head']
        first.leave()
        STAGES['native_trace'] = trace('native')
        assert 'Clock.monotonic' in STAGES['native_trace']['clock_requests']
        assert 'Clock.sleep' in STAGES['native_trace']['clock_requests']
        save()
    finally:
        first.close()
    restored = Client('restored')
    try:
        restored.collect(timeout=240)
        page = tagged(restored.send('/terminal output ' + terminal), '[PTY OUT] ')[-1]
        assert page['text'] == output and page['terminal']['availability'] == 'unavailable', page
        restored.leave()
        STAGES['restored_trace'] = trace('restored')
        assert not STAGES['restored_trace']['pty_requests']
        STAGES['status'] = 'passed'
        save()
        print('PASS', flush=True)
    finally:
        restored.close()


def host():
    root = Path(__file__).resolve().parents[1]
    evidence = Path(tempfile.mkdtemp(prefix='nomo-pty-0262-')).resolve()
    for name in ['project', 'state', 'control', 'proof']:
        (evidence / name).mkdir()
    source = evidence / 'source'
    source.mkdir()
    shutil.copytree(root / 'src', source / 'src')
    for name in ['etas.toml', 'etas.lock']:
        shutil.copy2(root / name, source / name)
    (source / '.etas').mkdir()
    patch = root / 'examples/native-project/candidates/managed-terminal-0262.patch'
    subprocess.run(['git', 'apply', str(patch)], cwd=source, check=True)
    expected = json.loads((patch.with_suffix('.json')).read_text())
    assert {str(p.relative_to(source)): hashlib.sha256(p.read_bytes()).hexdigest()
            for p in (source / 'src').rglob('*.es')} == expected['source_sha256']
    assert hashlib.sha256((source / 'etas.toml').read_bytes()).hexdigest() == expected['manifest_sha256']
    uid, gid = os.getuid(), os.getgid()
    command = ['docker', 'run', '--rm', '--network', 'none', '--init',
               '--cpus', '4', '--memory', '4g', '--memory-swap', '4g', '--pids-limit', '256',
               '--user', f'{uid}:{gid}', '--group-add', '10001', '--read-only',
               '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges:true',
               '--tmpfs', '/tmp:rw,nosuid,nodev,noexec,size=512m,mode=1777',
               '--tmpfs', f'/workspace/.etas:rw,size=16m,uid={uid},gid={gid},mode=0700']
    for source, target, readonly in [(source, '/workspace', True), (root / 'tests/managed_terminal_probe.py', '/probe.py', True), (evidence / 'project', '/project', False),
            (evidence / 'state', '/native-state', False), (evidence / 'control', '/native-launch', False),
            (evidence / 'proof', '/proof', False)]:
        command += ['--mount', f'type=bind,source={source},target={target}' + (',readonly' if readonly else '')]
    command += ['--mount', 'type=volume,source=nomo-cargo-0230-20261126-f904fa0,target=/home/nomo/.cargo,readonly',
                '-e', 'HOME=/home/nomo', '-e', 'CARGO_HOME=/home/nomo/.cargo',
                '-e', 'MINIMAX_API_KEY=synthetic-no-request', '-w', '/workspace',
                'nomo-dev:ubuntu-26.04-arm64', 'python3', '/probe.py', '--inside']
    print('Evidence: ' + str(evidence), flush=True)
    return subprocess.call(command)


if __name__ == '__main__':
    if sys.argv[1:] == ['--inside']:
        try:
            main()
        finally:
            STAGES['resources'] = {name: (Path('/sys/fs/cgroup') / name).read_text()
                                  for name in ['memory.max', 'memory.peak', 'memory.events', 'cpu.max', 'pids.max']}
            save()
    else:
        raise SystemExit(host())
