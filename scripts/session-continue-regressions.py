#!/usr/bin/env python3
"""Retain unchanged full-root affected checks, using the explicit static helper."""
import importlib.util
import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import hashlib

ROOT = Path(__file__).resolve().parent.parent


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--validator-batch-size', type=int, choices=(4, 12), default=12)
    static = parser.add_mutually_exclusive_group()
    static.add_argument('--static-report-out', type=Path)
    static.add_argument('--static-report-in', type=Path)
    options = parser.parse_args()
    selected_transport = options.static_report_out or options.static_report_in
    inherited_out, inherited_in = os.environ.get('NOMO_STATIC_REPORT_OUT'), os.environ.get('NOMO_STATIC_REPORT_IN')
    if not selected_transport and (inherited_out or inherited_in):
        parser.error('outer driver requires an explicit static transport option; inherited mode is not a pass')
    if (options.static_report_out and inherited_in) or (options.static_report_in and inherited_out):
        parser.error('conflicting inherited static transport mode')
    inherited_selected = inherited_out if options.static_report_out else inherited_in
    if selected_transport and inherited_selected and Path(inherited_selected).resolve() != selected_transport.resolve():
        parser.error('changed inherited static report directory')
    evidence = Path(tempfile.mkdtemp(prefix='continue-regressions-', dir=os.environ['NOMO_TEST_EVIDENCE']))
    print('EVIDENCE ' + str(evidence), flush=True)
    selected = list((ROOT / 'src').rglob('*.es')) + list((ROOT / 'tests').rglob('*.py')) + list((ROOT / 'scripts').glob('*'))
    selected += [ROOT / name for name in ('etas.toml', 'etas.lock', 'compose.yaml', 'patches/etas-003/Cargo.lock',
                  'config/etas-runtime-cache-compose.yaml', 'tests/fixtures/etas013/compose.yaml',
                  'tests/fixtures/session_continue/static-check-compose.yaml',
                  *(f'patches/etas-0013/{name}.Cargo.lock' for name in ('core', 'frontend', 'interpreter', 'cli')))]
    selected = [p for p in selected if p.is_file()]
    before = {str(p.relative_to(ROOT)): digest(p) for p in selected}
    for p in selected:
        target = evidence / 'inputs' / p.relative_to(ROOT)
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(p, target)
    spec = importlib.util.spec_from_file_location('state_probe', ROOT / 'tests/session_state_probe.py')
    state = importlib.util.module_from_spec(spec)
    # Import-only use below retains the exact generated batch inputs independently.
    import sys
    sys.path.insert(0, str(ROOT / 'tests'))
    if options.static_report_in:
        assert Path('/sys/fs/cgroup/memory.max').read_text().strip() == str(4 * 1024 ** 3), 'actual runtime consumer must use exactly 4 GiB'
    spec.loader.exec_module(state)
    fixtures = evidence / 'validator-fixtures'
    fixtures.mkdir()
    cases = state.cases()
    for offset in range(0, len(cases), options.validator_batch_size):
        (fixtures / (str(offset) + '.es')).write_text(state.fixture(cases[offset:offset + options.validator_batch_size]))
    result = {'status': 'running', 'sources_before': before, 'commands': [],
              'helper_memory_max': Path('/sys/fs/cgroup/memory.max').read_text(),
              'validator_batch_size': options.validator_batch_size,
              'validator_scope': 'same original 152 cases/expected outcomes and 5 typed-field refusals on the complete root; explicit recorded partition only',
              'validator_inputs': {str(p.relative_to(evidence)): digest(p) for p in fixtures.iterdir()}}
    result['static_report_mode'] = 'producer' if options.static_report_out else 'consumer' if options.static_report_in else 'unsplit'
    result['runtime_status'] = 'not_run_static_producer' if options.static_report_out else 'running'
    environment = dict(os.environ, PYTHONDONTWRITEBYTECODE='1', SESSION_STORE_GRAPH='/home/nomo/.cargo/etas0013',
                       ETAS='/home/nomo/.cargo/bin/etas', NOMO_TEST_EVIDENCE=str(evidence))
    report_base = options.static_report_out or options.static_report_in
    if report_base:
        environment['NOMO_STATIC_REPORT_OUT' if options.static_report_out else 'NOMO_STATIC_REPORT_IN'] = str(report_base)
    commands = [['python3', '-B', str(ROOT / 'tests/session_cli_mapping_probe.py')],
                ['python3', '-B', str(ROOT / 'tests/session_state_probe.py'), '--batch-size', str(options.validator_batch_size)],
                ['python3', '-B', str(ROOT / 'scripts/tool-001a-verify.py')]]

    def record():
        (evidence / 'results.json').write_text(json.dumps(result, indent=2))

    try:
        for index, command in enumerate(commands):
            if options.static_report_out and index == 0:
                result['commands'].append({'command': command, 'execution': 'not_run_static_producer'})
                record()
                continue
            if report_base and index == 1:
                command = command + ['--static-report-out' if options.static_report_out else '--static-report-in',
                                     str(report_base / 'session-state')]
            item = {'command': command}
            result['commands'].append(item)
            record()
            process = subprocess.run(command, env=environment, capture_output=True, text=True, timeout=600)
            item.update(exit=process.returncode, stdout=process.stdout, stderr=process.stderr)
            record()
            print(process.stdout, end='', flush=True)
            assert process.returncode == 0, (command, process.returncode, process.stderr[:4000], str(evidence))
        result['sources_after'] = {name: digest(ROOT / name) for name in before}
        assert result['sources_after'] == before
        result['status'] = 'static_reports_produced_runtime_not_run' if options.static_report_out else 'passed'
        result['runtime_status'] = 'not_run_static_producer' if options.static_report_out else 'passed'
        record()
        print('PASS retained static reports; runtime not run' if options.static_report_out else 'PASS retained affected regressions', flush=True)
    except BaseException:
        result['status'] = 'failed'
        record()
        raise


if __name__ == '__main__':
    main()
