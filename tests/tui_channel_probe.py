"""Run the real TUI mailbox with synthetic commands, replies and terminal handoffs."""
from pathlib import Path
from native_sources import copy_sources
import argparse
import json
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]
FIXTURE = ROOT / 'tests/fixtures/tui_channels'


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--cli', required=True, type=Path)
    parser.add_argument('--evidence-dir', type=Path)
    args = parser.parse_args()
    evidence = Path(tempfile.mkdtemp(prefix='nomo-tui-channel-', dir=args.evidence_dir)).resolve()
    package = evidence / 'package'
    copy_sources(ROOT, package, FIXTURE / 'main.es')
    (package / 'etas.toml').write_bytes((FIXTURE / 'etas.toml').read_bytes())
    trace = evidence / 'trace.json'
    command = [str(args.cli), '--no-config', '--cache', 'off', 'run', str(package),
               '--flow', 'main', '--allow-effects', '--trace-out', str(trace)]
    print('EVIDENCE ' + str(evidence), flush=True)
    result = subprocess.run(command, capture_output=True, text=True, timeout=60)
    (evidence / 'stdout.txt').write_text(result.stdout)
    (evidence / 'stderr.txt').write_text(result.stderr)
    assert result.returncode == 0, result.stdout + result.stderr
    for marker in (
        'PASS background commands preserve order with coalesced channel wakeups',
        'PASS a waiting reply wakes after its answer is committed',
        'PASS terminal handoff and return wake on acknowledgements without a timer',
    ):
        assert marker in result.stdout, result.stdout
    report = json.loads(trace.read_text())
    assert report['outcome']['kind'] == 'completed'
    actions = {event['qualified_action'] for event in report['events']
               if event['kind'] == 'host_request_started'}
    assert actions <= {'Policy.evaluate', 'Console.stdout_write'}, actions
    print('PASS channel delivery and acknowledgements; no sleep or business Host operations')


if __name__ == '__main__':
    main()
