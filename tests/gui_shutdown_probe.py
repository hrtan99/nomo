"""Actual wheel/interrupt recovery and a real forced CLI report; no model calls."""
from pathlib import Path
import fcntl
import json
import os
import select
import signal
import struct
import subprocess
import sys
import tempfile
import termios
import time

ROOT = Path(__file__).resolve().parent.parent


def forced_inside():
    process = subprocess.Popen([
        '/bin/bash', '/workspace/scripts/nomo-application', '--flow', 'main',
        '--profile', 'test', '--allow-effects', '--trace-out', '/proof/trace.json',
    ], stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    output = bytearray()
    deadline = time.monotonic() + 12
    sent = False
    try:
        while process.poll() is None and time.monotonic() < deadline:
            if select.select([process.stderr], [], [], 0.1)[0]:
                output.extend(os.read(process.stderr.fileno(), 65536))
            if b'FORCE_READY' in output and not sent:
                # Leave stdout undrained, matching the SDK's real blocked-output
                # cancellation scenario. Its full report must reach the file.
                time.sleep(0.1)
                process.send_signal(signal.SIGINT)
                time.sleep(0.1)
                process.send_signal(signal.SIGTERM)
                sent = True
        assert process.wait(timeout=5) == 130
        output.extend(process.stderr.read())
        assert b'[STOP   ] Interrupted.' in output, output[-1000:]
        assert b'host_request_started' not in output and b'"events"' not in output
        retained = Path('/proof/runtime.stderr.log').read_text()
        assert 'execution stopped waiting (' in retained and '"events"' in retained
        report = json.loads(Path('/proof/trace.json').read_text())
        assert report['incomplete'] and report['outcome']['kind'] == 'cancelled'
        assert report['trigger'] == 'second_signal'
        result = {'exit': 130, 'forced_trace_retained': True,
                  'internal_json_on_screen': False, 'model_requests': 0}
        Path('/proof/result.json').write_text(json.dumps(result, indent=2) + '\n')
        print(result, flush=True)
    finally:
        Path('/proof/driver.stderr').write_bytes(output)
        if process.poll() is None:
            process.kill()
            process.wait()
        process.stdout.close()
        process.stderr.close()


def forced(evidence):
    project = evidence / 'fixture'
    for name in ['src', 'scripts', '.etas']:
        (project / name).mkdir(parents=True, exist_ok=True)
    (project / 'scripts/nomo-application').touch()
    (project / 'Etas.toml').write_text('''[package]
name = "shutdown_probe"
version = "0.1.0"
edition = "2026"
[source]
root = "src"
[runtime]
default_profile = "test"
[runtime.profiles.test.policy]
mode = "local-static"
rules = ["console=allow"]
[[bin]]
name = "shutdown_probe"
module = "main"
flow = "main"
profile = "test"
''')
    (project / 'src/main.es').write_text(
        'module main; flow main(args: Array<string>) -> i32 { '
        'perform std.effects.Console.stderr_write("FORCE_READY\\n"); '
        'std.io.println("' + 'x' * (1024 * 1024) + '"); return 0; }\n')
    command = ['docker', 'run', '--rm', '--network', 'none', '--init',
               '--cpus', '4', '--memory', '4g', '--memory-swap', '4g',
               '--user', f'{os.getuid()}:{os.getgid()}', '--group-add', '10001',
               '--read-only', '--tmpfs', '/tmp:rw,mode=1777',
               '--tmpfs', f'/workspace/.etas:rw,size=16m,uid={os.getuid()},gid={os.getgid()},mode=0700']
    for source, target in [(project, '/workspace'),
                           (ROOT / 'scripts/nomo-application', '/workspace/scripts/nomo-application'),
                           (Path(__file__), '/driver.py')]:
        command += ['--mount', f'type=bind,source={source},target={target},readonly']
    for source, target in [(evidence / 'cache', '/native-code-cache'), (evidence / 'proof', '/proof')]:
        source.mkdir()
        command += ['--mount', f'type=bind,source={source},target={target}']
    command += ['--mount', 'type=volume,source=nomo-cargo-0230-20261126-f904fa0,target=/home/nomo/.cargo,readonly',
                '-e', 'HOME=/tmp', '-e', 'NOMO_NATIVE_EVIDENCE=/proof', '-w', '/workspace',
                'nomo-dev:ubuntu-26.04-arm64', 'python3', '/driver.py', '--inside-report']
    subprocess.run(command, check=True)


def gui_exit(evidence, demo, *, stop_kind='signal'):
    import gui_terminal_probe as gui
    gui.OUT = evidence
    (evidence / 'project').mkdir()
    (evidence / 'state').mkdir()
    ui = gui.Terminal('demo' if demo else 'live', 'live', [], environment={
        'MINIMAX_API_KEY': 'synthetic-unused', 'NOMO_MODEL_API_KEY': '', 'NOMO_MODEL_API_KEY_FILE': '',
        'NOMO_MODEL_BASE_URL': 'http://127.0.0.1:1/v1', 'NOMO_MODEL_ALLOW_PRIVATE': 'true',
        'NOMO_NATIVE_STATE': str(evidence / 'state'),
        'NOMO_APPLICATION_CACHE_DIR': str(Path.home() / '.cache/nomo/etas-0.27.5'),
    }, command=[str(ROOT / 'gui/run'), *(['--demo'] if demo else [str(evidence / 'project')])], cwd=ROOT)
    fcntl.ioctl(ui.slave, termios.TIOCSWINSZ, struct.pack('HHHH', 49, 256, 0, 0))
    try:
        ui.wait('Where does the reader save' if demo else 'READY')
        started = time.monotonic()
        if demo:
            at = ui.send(b'\x10')
            ui.wait('Choose model', at, timeout=8)
            quiet_ms = round((time.monotonic() - started) * 1000, 3)
            at = ui.send(b'\x1b')
            ui.wait('Where does the reader save', at, timeout=8)
        else:
            at = ui.send('ready')
            ui.wait('ready▏', at, timeout=8)
            quiet_ms = round((time.monotonic() - started) * 1000, 3)
            ui.send(b'\x15')
        # Cross the default 256-event queue and application batch boundary.
        # Backpressure must preserve the input that follows the first batch.
        burst = b'\x1b[<65;49;20M' * 300 + b'\x1b[<64;49;20M' * 100
        started = time.monotonic()
        at = ui.send(burst)
        if demo:
            at = ui.send(b'\x10')
            ui.wait('Choose model', at, timeout=8)
        else:
            ui.send('wheel survived')
            ui.wait('wheel survived▏', at, timeout=8)
        burst_ms = round((time.monotonic() - started) * 1000, 3)
        click_ms = None
        if not demo:
            started = time.monotonic()
            at = ui.send(b'\x1b[<0;175;46M\x1b[<0;175;46m')
            ui.wait('Choose model', at, timeout=8)
            click_ms = round((time.monotonic() - started) * 1000, 3)
            at = ui.send(b'\x1b[<0;40;11M\x1b[<0;40;11m')
            ui.wait('wheel survived▏', at, timeout=8)
            ui.send(b'\x1b[<0;49;20M\x1b[<0;49;20m')
            at = ui.send(' click survived')
            ui.wait('wheel survived click survived▏', at, timeout=8)
        at = len(ui.data)
        stop = signal.SIGTERM if demo else signal.SIGINT
        started = time.monotonic()
        if stop_kind == 'key':
            ui.send(b'\x03')
        else:
            ui.process.send_signal(stop)
        ui.wait('\x1b[?1006l', at, timeout=2)
        if stop_kind == 'signal' and ui.process.poll() is None:
            ui.process.send_signal(stop)
        deadline = time.monotonic() + 15
        while ui.process.poll() is None and time.monotonic() < deadline:
            ui.pump()
        expected = 0 if stop_kind == 'key' else (143 if demo else 130)
        assert ui.process.wait(timeout=5) == expected
        stop_ms = round((time.monotonic() - started) * 1000, 3)
        ui.pump(0)
        assert termios.tcgetattr(ui.slave) == ui.before
        assert b'host_request_started' not in ui.data and b'"events"' not in ui.data
        for mode in [1000, 1002, 1003, 1006]:
            assert ui.data.rfind(f'\x1b[?{mode}l'.encode()) > ui.data.rfind(f'\x1b[?{mode}h'.encode())
        prefix = f'nomo-demo-{ui.process.pid}-' if demo else 'nomo-gui-run-'
        maximum_reads = None
        if demo:
            assert not subprocess.check_output(['docker', 'ps', '-aq', '--filter', 'name=' + prefix]).strip()
        else:
            for run in (evidence / 'state/traces').glob('run-*'):
                assert not subprocess.check_output(['docker', 'ps', '-aq', '--filter', 'name=nomo-gui-' + run.name]).strip()
                if stop_kind == 'key':
                    report = json.loads((run / 'trace.json').read_text())
                    assert report['outcome']['kind'] == 'completed'
                    # A native read may return None, so this bound includes
                    # that final poll as well as delivered input events.
                    reads = maximum = 0
                    for event in report['events']:
                        if event.get('kind') == 'host_request_started':
                            if event.get('qualified_action') == 'Terminal.read_event':
                                reads += 1
                            elif event.get('qualified_action') == 'Terminal.flush':
                                maximum = max(maximum, reads)
                                reads = 0
                    assert maximum <= 256, maximum
                    maximum_reads = maximum
        result = {'continuous_wheel_alive': True, 'wheel_events': 400,
                  'mouse_click_after_wheel': not demo,
                  'stop_kind': 'Ctrl+C key' if stop_kind == 'key' else signal.Signals(stop).name,
                  'signal_target': 'Nomo key handler' if stop_kind == 'key' else 'host launcher',
                  'exit': expected, 'repeated_interrupt': stop_kind == 'signal',
                  'quiet_response_ms': quiet_ms, 'burst_then_key_ms': burst_ms,
                  'click_ms': click_ms, 'stop_ms': stop_ms,
                  'configured_queue_slots': 256, 'application_batch_limit': 256,
                  'max_native_reads_between_flushes': maximum_reads,
                  'mouse_modes_released': [1000, 1002, 1003, 1006], 'terminal_restored': True,
                  'containers_removed': True, 'internal_json_on_screen': False, 'model_requests': 0}
        (evidence / 'result.json').write_text(json.dumps(result, indent=2) + '\n')
        print('demo' if demo else 'live', result, flush=True)
    finally:
        ui.close()


def main():
    evidence = Path(tempfile.mkdtemp(prefix='nomo-shutdown-'))
    print('Evidence:', evidence, flush=True)
    for case in ['forced', 'live', 'demo']:
        target = evidence / case
        target.mkdir()
        if case == 'forced':
            forced(target)
        else:
            gui_exit(target, case == 'demo')


if __name__ == '__main__':
    forced_inside() if '--inside-report' in sys.argv else main()
