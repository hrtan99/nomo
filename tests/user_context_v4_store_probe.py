#!/usr/bin/env python3
"""Exercise candidate v4 storage in separate synthetic CLI processes."""
import argparse
import hashlib
import json
import shutil
import sqlite3
import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--etas', type=Path, required=True)
    parser.add_argument('--expected-cli-sha256', required=True)
    parser.add_argument('--evidence-dir', type=Path, required=True)
    args = parser.parse_args()
    assert args.etas.is_absolute() and args.etas.is_file() and not args.etas.is_symlink()
    assert digest(args.etas) == args.expected_cli_sha256
    out = Path(tempfile.mkdtemp(prefix='v4-store-', dir=args.evidence_dir))
    project = out / 'project'
    project.mkdir()
    shutil.copytree(ROOT / 'src', project / 'src')
    (project / 'src/app').mkdir()
    shutil.copyfile(ROOT / 'tests/fixtures/user_context_v4/store_probe.es', project / 'src/app/store_probe.es')
    sources = {str(p.relative_to(project)): digest(p) for p in (project / 'src').rglob('*.es')}
    result = {'status': 'failed', 'scope': 'separate synthetic CLI processes and SQLite; synthetic edit journal only; no production root identity', 'cases': []}
    try:
        for scenario, actions in [('complete', [('first', 'FIRST_CONFIRMED'), ('continue', 'SECOND_CONFIRMED_WRONG_ROOT_REFUSED'), ('repeat', 'CONSUMED_SLOTS_REFUSED')]),
                                  ('child-interrupted', [('first', 'FIRST_CONFIRMED'), ('continue-interrupted', 'CHILD_ADMISSION_ONLY'), ('child-interrupted-restart', 'INCOMPLETE_CHILD_REFUSED')]),
                                  ('child-intent', [('first', 'FIRST_CONFIRMED'), ('continue-intent', 'CHILD_INTENT_ONLY'), ('child-interrupted-restart', 'INCOMPLETE_CHILD_REFUSED')]),
                                  ('legacy', [('legacy-first', 'LEGACY_CONFIRMED'), ('legacy-restart', 'LEGACY_SHOW_AND_REFUSAL')]),
                                  ('v2', [('v2-first', 'V2_CONFIRMED'), ('v2-restart', 'V2_SHOW_AND_CONTINUE')]),
                                  ('admitted', [('admitted-only', 'ADMISSION_ONLY'), ('interrupted-restart', 'INCOMPLETE_REFUSED')]),
                                  ('interrupted', [('interrupted', 'INTENT_ONLY'), ('interrupted-restart', 'INCOMPLETE_REFUSED')])]:
            db = out / (scenario + '.sqlite3')
            (project / 'etas.toml').write_text('''[package]
name = "v4-store-probe"
version = "0.0.0"
edition = "2026"
[source]
root = "src"
[runtime]
default_profile = "fixture"
[runtime.profiles.fixture]
boundary_policy = "v4-store-probe"
[runtime.profiles.fixture.memory]
backend = "sqlite"
path = %s
[runtime.profiles.fixture.policy]
mode = "local-static"
rules = ["console=allow", "memory=allow"]
[runtime.profiles.fixture.approval]
mode = "deny"
[[bin]]
name = "probe"
module = "app.store_probe"
flow = "user_context_v4_store_probe"
profile = "fixture"
''' % json.dumps(str(db)))
            for action, expected in actions:
                read_only = action in ('repeat', 'interrupted-restart', 'child-interrupted-restart', 'legacy-restart')
                if read_only:
                    with sqlite3.connect(db) as connection:
                        before = list(connection.iterdump())
                command = [str(args.etas), 'run', str(project), '--flow', 'user_context_v4_store_probe', '--allow-effects', '--args', action]
                process = subprocess.run(command, capture_output=True, timeout=240)
                (out / (scenario + '-' + action + '.stdout')).write_bytes(process.stdout)
                (out / (scenario + '-' + action + '.stderr')).write_bytes(process.stderr)
                result['cases'].append({'scenario': scenario, 'action': action, 'exit': process.returncode})
                assert process.returncode == 0 and process.stdout == (expected + '\n').encode() and not process.stderr
                if read_only:
                    with sqlite3.connect(db) as connection:
                        assert list(connection.iterdump()) == before
            assert db.is_file()
        # Copy only the owned synthetic database; independently corrupt one
        # fact per copy, then verify show refuses and performs no DB mutation.
        for action in ('bad-proof', 'bad-version', 'bad-journal'):
            db = out / (action + '.sqlite3')
            with sqlite3.connect((out / 'complete.sqlite3').as_uri() + '?mode=ro', uri=True) as original, sqlite3.connect(db) as clone:
                original.backup(clone)
            with sqlite3.connect(db) as connection:
                region = 'nomo-user-context-edit-v4' if action == 'bad-journal' else 'nomo-user-context-chain-v4'
                turn = 'turn:2' if action == 'bad-proof' else 'turn:1'
                key = json.dumps({'kind': 'string', 'value': turn}, separators=(',', ':'))
                row = connection.execute('SELECT value_json, version FROM memory_entries WHERE region=? AND key_json=?', (region, key)).fetchone()
                assert row is not None
                value, version = json.loads(row[0]), row[1]
                def field(record, name):
                    matches = [item['value'] for item in record['fields'] if item['name'] == name]
                    assert len(matches) == 1
                    return matches[0]
                if action == 'bad-proof':
                    field(value, 'parent_proof')['value'] = 'b' * 64
                elif action == 'bad-journal':
                    field(field(value, 'root'), 'token')['value'] = 'other-root'
                else:
                    assert version > 1
                    version -= 1
                connection.execute('UPDATE memory_entries SET value_json=?, version=? WHERE region=? AND key_json=?',
                                   (json.dumps(value, separators=(',', ':')), version, region, key))
            manifest = (project / 'etas.toml').read_text()
            assert str(out / 'interrupted.sqlite3') in manifest
            (project / 'etas.toml').write_text(manifest.replace(str(out / 'interrupted.sqlite3'), str(db)))
            with sqlite3.connect(db) as connection:
                before = list(connection.iterdump())
            command = [str(args.etas), 'run', str(project), '--flow', 'user_context_v4_store_probe', '--allow-effects', '--args', action]
            process = subprocess.run(command, capture_output=True, timeout=240)
            (out / (action + '.stdout')).write_bytes(process.stdout)
            (out / (action + '.stderr')).write_bytes(process.stderr)
            result['cases'].append({'scenario': 'corrupt-copy', 'action': action, 'exit': process.returncode})
            assert process.returncode == 0 and process.stdout == b'CORRUPT_CHAIN_REFUSED\n' and not process.stderr
            with sqlite3.connect(db) as connection:
                assert list(connection.iterdump()) == before
            (project / 'etas.toml').write_text(manifest)
        assert all(digest(project / name) == value for name, value in sources.items())
        assert digest(args.etas) == args.expected_cli_sha256
        result['status'] = 'passed'
    except BaseException as error:
        result['failure_type'] = type(error).__name__
    finally:
        try:
            names = ('memory.max', 'memory.peak', 'memory.events', 'cpu.max', 'pids.max')
            resources = {name: (Path('/sys/fs/cgroup') / name).read_text().strip() for name in names}
            events = dict(line.split() for line in resources['memory.events'].splitlines())
            result['resources'] = resources
            if resources['memory.max'] != '4294967296' or resources['cpu.max'] != '400000 100000' or resources['pids.max'] != '256' or any(events.get(key) != '0' for key in ('max', 'oom', 'oom_kill', 'oom_group_kill')):
                result['status'] = 'failed'
        except Exception:
            result['status'] = 'failed'
            result['resource_failure'] = True
        (out / 'result.json').write_text(json.dumps(result, sort_keys=True, indent=2) + '\n')
    print(json.dumps({'status': result['status'], 'evidence': str(out)}))
    return 0 if result['status'] == 'passed' else 1


if __name__ == '__main__':
    raise SystemExit(main())
