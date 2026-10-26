#!/usr/bin/env python3
"""Retain full-root static reports and affected original regressions; not runtime policy."""
import argparse
from collections import Counter
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import time

ROOT = Path(__file__).resolve().parent.parent


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--inventory-only', action='store_true')
    parser.add_argument('--storage-only', action='store_true')
    parser.add_argument('--pure-state-only', action='store_true')
    parser.add_argument('--validator-batch-size', type=int, choices=(4, 12), default=12)
    static = parser.add_mutually_exclusive_group()
    static.add_argument('--static-report-out', type=Path)
    static.add_argument('--static-report-in', type=Path)
    args = parser.parse_args()
    selected_transport = args.static_report_out or args.static_report_in
    inherited_out, inherited_in = os.environ.get('NOMO_STATIC_REPORT_OUT'), os.environ.get('NOMO_STATIC_REPORT_IN')
    if not selected_transport and (inherited_out or inherited_in):
        parser.error('outer driver requires an explicit static transport option; inherited mode is not a pass')
    if (args.static_report_out and inherited_in) or (args.static_report_in and inherited_out):
        parser.error('conflicting inherited static transport mode')
    inherited_selected = inherited_out if args.static_report_out else inherited_in
    if selected_transport and inherited_selected and Path(inherited_selected).resolve() != selected_transport.resolve():
        parser.error('changed inherited static report directory')
    if (args.static_report_out or args.static_report_in) and (args.inventory_only or args.storage_only or args.pure_state_only):
        parser.error('static transport is the complete original regression route only')
    import sys
    sys.path.insert(0, str(ROOT / 'tests'))
    from normal_graph_identity import digest, verify_cli
    from retained_static import StaticReports
    cli = verify_cli()
    report_base = args.static_report_out or args.static_report_in
    static_ids = ['root-check-all', 'effects-main', 'effects-model-tools',
                  'effects-model-session', 'effects-model-session-admin']
    reports = StaticReports(ROOT, cli, Path(__file__), 'model-root', static_ids,
        produce=args.static_report_out / 'model-root' if args.static_report_out else None,
        consume=args.static_report_in / 'model-root' if args.static_report_in else None,
        profiles=['compose.yaml', 'tests/fixtures/etas013/compose.yaml',
                  'config/etas-runtime-cache-compose.yaml', 'config/model-session-compose.yaml'],
        drivers=['scripts/session-continue-regressions.py', 'scripts/tool-001a-verify.py'])
    evidence = Path(tempfile.mkdtemp(prefix='model-regressions-', dir=os.environ['NOMO_TEST_EVIDENCE']))
    print('EVIDENCE ' + str(evidence), flush=True)
    inputs = list((ROOT / 'src').rglob('*.es')) + list((ROOT / 'tests').rglob('*.py'))
    inputs += list((ROOT / 'scripts').glob('*')) + list((ROOT / 'config').glob('*.yaml'))
    inputs += [ROOT / name for name in ('etas.toml', 'etas.lock', 'compose.yaml',
        'tests/fixtures/etas013/compose.yaml', 'tests/fixtures/session_continue/static-check-compose.yaml',
        'patches/etas-003/Cargo.lock', *(f'patches/etas-0013/{name}.Cargo.lock' for name in ('core', 'frontend', 'interpreter', 'cli')))]
    inputs = sorted(set(p for p in inputs if p.is_file()))
    before = {str(p.relative_to(ROOT)): digest(p) for p in inputs}
    for path in inputs:
        retained = evidence / 'inputs' / path.relative_to(ROOT)
        retained.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(path, retained)
    def memory():
        return {name: Path('/sys/fs/cgroup/' + name).read_text() for name in
            ('memory.max', 'memory.events', 'memory.peak') if Path('/sys/fs/cgroup/' + name).exists()}
    result = {'status': 'running', 'scope': 'retained original storage/codec/mapping regressions' if args.storage_only else
              'explicit static-reporting helper; actual cgroup limit retained, ordinary model/stub runtime evidence is separately 4 GiB',
              'sources_before': before, 'commands': [], 'memory_before': memory()}
    result['static_report_mode'] = 'producer' if reports.producing else 'consumer' if reports.consuming else 'unsplit'
    result['runtime_status'] = 'not_run_static_producer' if reports.producing else 'running'
    def save():
        (evidence / 'results.json').write_text(json.dumps(result, indent=2))
    environment = dict(os.environ, PYTHONDONTWRITEBYTECODE='1', NOMO_TEST_EVIDENCE=str(evidence),
        SESSION_STORE_GRAPH='/home/nomo/.cargo/etas0013', ETAS=str(cli))
    if report_base:
        environment['NOMO_STATIC_REPORT_OUT' if reports.producing else 'NOMO_STATIC_REPORT_IN'] = str(report_base)
    commands = [(['python3', '-B', str(ROOT / 'tests' / name)], 0) for name in
        ('session_cli_mapping_probe.py', 'session_store_codec_probe.py', 'session_store_probe.py',
         'session_store_bounds_probe.py', 'session_store_fault_probe.py')]
    if args.pure_state_only:
        commands = [(['python3', '-B', str(ROOT / 'tests/session_state_probe.py'), '--domain-closure'], 0)]
    elif not args.storage_only:
        commands = [([str(cli), 'check', '--phase1', str(ROOT)], 1)] if args.inventory_only else [
        ([str(cli), 'check', '--all', str(ROOT)], 0),
        ([str(cli), 'effects', str(ROOT), '--flow', 'main'], 0),
        ([str(cli), 'effects', str(ROOT), '--flow', 'model_tools'], 0),
        ([str(cli), 'effects', str(ROOT), '--flow', 'model_session'], 0),
        ([str(cli), 'effects', str(ROOT), '--flow', 'model_session_admin'], 0),
        (['python3', '-B', str(ROOT / 'scripts/session-continue-regressions.py'), '--validator-batch-size', str(args.validator_batch_size)], 0),
        (['python3', '-B', str(ROOT / 'tests/session_store_codec_probe.py')], 0),
        (['python3', '-B', str(ROOT / 'tests/session_store_probe.py')], 0),
        (['python3', '-B', str(ROOT / 'tests/session_store_probe.py'), '--negative-only'], 0)]
    try:
        for index, (command, expected) in enumerate(commands):
            if reports.producing and index > 5:
                result['commands'].append({'command': command, 'execution': 'not_run_static_producer'})
                save()
                continue
            if report_base and index == 5:
                command = command + ['--static-report-out' if reports.producing else '--static-report-in', str(report_base)]
            item = {'command': command, 'expected_exit': expected, 'memory_before': memory()}
            item['execution'] = 'verified_retained_static' if reports.consuming and index < 5 else 'actual'
            result['commands'].append(item); save()
            start = time.monotonic()
            if report_base and index < 5:
                run = reports.run(command[1:], project=ROOT, case_ids=[static_ids[index]], timeout=900)
            else:
                if not reports.producing:
                    reports.require_runtime_limit()
                run = subprocess.run(command, env=environment, capture_output=True, text=True, timeout=900)
            item.update(exit=run.returncode, stdout=run.stdout, stderr=run.stderr,
                        elapsed_seconds=time.monotonic() - start, memory_after=memory()); save()
            assert run.returncode == expected, (command, run.returncode, run.stderr[:4000], str(evidence))
            if 'effects' in command and command[-1] in ('main', 'model_tools'):
                actions = [line.strip() for line in run.stdout.splitlines() if line.strip().startswith('requested actions:')]
                expected_actions = ('requested actions: [Console.stdin_read_line, Console.stdout_write]' if command[-1] == 'main' else
                    'requested actions: [Console.stdout_write, Agentic.infer[nomo.model_tool.ToolModel, string], Fs.read[nomo.workspace.ReadOnlyRoot]]')
                assert actions == [expected_actions], (command, actions)
            if args.inventory_only:
                supports = re.findall(r'warning\[effect::RuntimeRequiredInPhase1\]: checked HIR execution requires host support: \{([^}]+)\}', run.stderr)
                result['phase1_supports'] = dict(Counter(supports)); result['phase1_stdout'] = run.stdout; save()
                print(json.dumps({'checked': run.stdout, 'supports': result['phase1_supports']}), flush=True)
            else:
                print(run.stdout, end='', flush=True)
        result['sources_after'] = {name: digest(ROOT / name) for name in before}
        assert before == result['sources_after']
        result['status'] = 'static_reports_produced_runtime_not_run' if reports.producing else 'passed'
        result['runtime_status'] = 'not_run_static_producer' if reports.producing else 'passed'
        save()
    except BaseException as error:
        result.update(status='failed', error=repr(error), memory_after=memory()); save(); raise


if __name__ == '__main__':
    main()
