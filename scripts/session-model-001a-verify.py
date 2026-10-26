#!/usr/bin/env python3
"""Separate normal Docker containers prove durable Model/File context and no replay."""
import argparse
from copy import deepcopy
import importlib.util
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location('demo_observer', ROOT / 'scripts/session-demo-001b-verify.py')
demo = importlib.util.module_from_spec(spec)
spec.loader.exec_module(demo)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--evidence-parent', type=Path, default=Path(tempfile.gettempdir()))
    args = parser.parse_args()
    evidence = Path(tempfile.mkdtemp(prefix='ordinary-model-', dir=args.evidence_parent))
    print('EVIDENCE ' + str(evidence), flush=True)
    paths = list((ROOT / 'src').rglob('*.es')) + [ROOT / name for name in ('etas.toml', 'etas.lock', 'compose.yaml',
        'config/model-session-compose.yaml', 'scripts/model-session.sh', 'tests/session_model_probe.py',
        'tests/model_tool_probe.py', 'tests/normal_graph_identity.py', 'scripts/session-demo-001b-verify.py',
        'scripts/etas-0013-cli-bootstrap.py', 'scripts/session-model-001a-verify.py')]
    before = {str(p.relative_to(ROOT)): demo.digest(p) for p in paths}
    for p in paths:
        retained = evidence / 'source-closure' / p.relative_to(ROOT)
        retained.parent.mkdir(parents=True, exist_ok=True); shutil.copyfile(p, retained)
    result = {'status': 'running', 'sources_before': before, 'commands': [], 'passed': [],
              'scope': 'one normal installed CLI subprocess in each separate ordinary 4-GiB Docker invocation; test-only loopback HTTP profile'}
    def save():
        (evidence / 'results.json').write_text(json.dumps(result, indent=2))
    def passed(label):
        result['passed'].append(label); save(); print('PASS ' + label, flush=True)
    def invoke(label, database, verb, plans=(), code=0, save_id='a', allow='docs/a.txt,docs/b.txt', input=None, options=()):
        arguments = [verb, '--session', 's', '--save', save_id, '--binding', 'binding', '--allow', allow, *options]
        if input is not None:
            arguments += ['--input', input]
        if verb == 'continue':
            arguments += ['--generation', '0', '--next-save', 'b']
        command = ['docker', 'compose', '--project-directory', str(ROOT), '-f', str(ROOT / 'compose.yaml'),
            '-f', str(ROOT / 'config/model-session-compose.yaml'), 'run', '--rm', '--no-deps', '--tty=false',
            '-v', str(evidence) + ':/validation', '-e', 'PYTHONDONTWRITEBYTECODE=1', 'dev',
            'python3', '/workspace/tests/session_model_probe.py', '--label', label, '--plans', json.dumps(list(plans)),
            '--expected-exit', str(code), '--', *arguments]
        item = {'command': command}; result['commands'].append(item); save()
        run = subprocess.run(command, cwd=ROOT, env=dict(os.environ, NOMO_MODEL_SESSION_DIR=str(database)),
                             capture_output=True, text=True, timeout=180)
        item.update(exit=run.returncode, stdout=run.stdout, stderr=run.stderr); save()
        assert run.returncode == 0, (label, run.returncode, run.stderr[:4000], str(evidence))
        observed = json.loads((evidence / label / 'results.json').read_text())
        item['observed_record'] = label + '/results.json'; item['observed_sha256'] = demo.digest(evidence / item['observed_record']); save()
        return observed
    def projection(observed, marker):
        lines = [line for line in observed['stdout'].splitlines() if line.startswith(marker)]
        assert len(lines) == 1, observed['stdout']
        return json.loads(lines[0][len(marker):])
    def no_actions(observed, before=None):
        assert not observed['requests'] and not observed['file_actions'], observed
        assert not any(line.startswith(('user: ', 'SAVED ', 'SHOW ')) for line in observed['stdout'].splitlines()), observed
        if before is not None:
            assert observed['database'] == before, observed
    try:
        for case, second_read in [('recall', False), ('new_read', True)]:
            database = evidence / ('store-' + case); database.mkdir()
            initial = invoke(case + '-init', database, 'init')
            assert initial['stdout'].startswith('INITIALIZED model session;'), initial
            first = invoke(case + '-save', database, 'save', plans=[{'text': '["read","docs/a.txt"]'}, {'mode': 'observed_tool'}], input='Read a')
            old = projection(first, 'SAVED turn_status=0 ')
            assert len(first['requests']) == 2 and len(first['file_actions']) == 1
            assert old['projection']['generation'] == 0 and old['projection']['history']['spent'] == 3
            assert old['projection']['ledger']['attempts'] == 2 and old['projection']['ledger']['tokens'] == old['projection']['ledger']['scan_bytes'] == 4096
            for suffix, options, allowed in [('step_budget', ['--budget', '3'], 'docs/a.txt,docs/b.txt'),
                    ('calls', ['--calls', '2'], 'docs/a.txt,docs/b.txt'), ('tokens', ['--tokens', '6143'], 'docs/a.txt,docs/b.txt'),
                    ('scan_below_spent', ['--scan', '4095'], 'docs/a.txt,docs/b.txt'), ('expand_allowlist', [], 'missing.txt')]:
                refused = invoke(case + '-refused-' + suffix, database, 'continue', code=3, input='Remember a', options=options, allow=allowed)
                no_actions(refused, first['database'])
            plans = [{'text': '["read","docs/b.txt"]'}, {'text': '["final","Read b"]'}] if second_read else [{'mode': 'observed_tool'}]
            options = [] if second_read else ['--steps', '1', '--budget', '5', '--calls', '3', '--tokens', '6144', '--scan', '4096', '--turn-calls', '1', '--turn-tokens', '2048', '--turn-scan', '0']
            second = invoke(case + '-continue', database, 'continue', plans=plans, input='Remember a', options=options)
            new = projection(second, 'SAVED turn_status=0 ')
            old_state, new_state = old['projection'], new['projection']
            assert len(second['requests']) == (2 if second_read else 1) and len(second['file_actions']) == (1 if second_read else 0)
            request = json.loads(second['requests'][0]['messages'][1]['content'])
            assert request['history'][:-1] == old_state['history']['events'] and request['history'][-1]['text'] == 'Remember a'
            assert new_state['generation'] == 1 and new_state['history']['spent'] == (6 if second_read else 4)
            assert new_state['ledger']['attempts'] == (4 if second_read else 3) and new_state['ledger']['scan_bytes'] == (8192 if second_read else 4096)
            prefix = len(old_state['history']['events'])
            assert new_state['history']['events'][:prefix] == old_state['history']['events'] and new_state['references'][:prefix] == old_state['references']
            assert new_state['operations'][:len(old_state['operations'])] == old_state['operations'] and new_state['original_caps'] == old_state['original_caps']
            shown = invoke(case + '-show', database, 'show', save_id='b')
            assert not shown['requests'] and not shown['file_actions'] and shown['database'] == second['database']
            assert projection(shown, 'SHOW ') == new, (projection(shown, 'SHOW '), new)
            stale = invoke(case + '-stale', database, 'continue', code=3, input='Remember a')
            no_actions(stale, second['database'])
            passed(case + '_separate_containers_actual_admission_context_prefix_ledgers_and_no_replay')
        for size, quotes in [(2048, 504), (2049, 505)]:
            database = evidence / ('store-context-' + str(size)); database.mkdir()
            invoke('context-' + str(size) + '-init', database, 'init')
            answer = '"' * quotes + 'x' * (512 - quotes)
            first = invoke('context-' + str(size) + '-save', database, 'save',
                plans=[{'text': '["read","docs/a.txt"]'}, {'text': json.dumps(['final', answer], separators=(',', ':'))}], input='"' * 128)
            old = projection(first, 'SAVED turn_status=0 ')['projection']
            history = old['history']['events'] + [{'role': 'user', 'kind': 'input', 'name': '', 'text': '"' * 128}]
            expected = {'history': history, 'allowed': ['docs/a.txt', 'docs/b.txt'], 'final_only': False}
            assert len(json.dumps(expected, separators=(',', ':'))) == size, expected
            second = invoke('context-' + str(size) + '-continue', database, 'continue',
                plans=[{'text': '["final","OK"]'}] if size == 2048 else [], code=0 if size == 2048 else 3, input='"' * 128)
            if size == 2048:
                assert len(second['requests']) == 1 and not second['file_actions']
                assert len(second['requests'][0]['messages'][1]['content']) == size
                assert json.loads(second['requests'][0]['messages'][1]['content']) == expected
            else:
                no_actions(second, first['database'])
                assert 'exceeds 2048 serialized characters' in second['stdout']
            passed('actual_restored_serialized_context_' + str(size))
        database = evidence / 'store-second-context'; database.mkdir()
        invoke('second-context-init', database, 'init')
        answer = '"' * 504 + 'x' * 8
        first = invoke('second-context-save', database, 'save', input='"' * 128,
            plans=[{'text': '["read","docs/a.txt"]'}, {'text': json.dumps(['final', answer], separators=(',', ':'))}])
        old = projection(first, 'SAVED turn_status=0 ')['projection']
        second = invoke('second-context-continue', database, 'continue', input='"' * 128,
            plans=[{'text': '["read","docs/b.txt"]'}])
        new = projection(second, 'SAVED turn_status=4 ')['projection']
        assert len(second['requests']) == len(second['file_actions']) == 1
        assert len(second['requests'][0]['messages'][1]['content']) == 2048
        prefix = len(old['history']['events'])
        assert new['history']['events'][:prefix] == old['history']['events'] and new['references'][:prefix] == old['references']
        assert new['operations'][:len(old['operations'])] == old['operations']
        assert new['generation'] == 1 and new['history']['spent'] == 5 and new['history']['stopped']
        assert new['ledger']['attempts'] == 3 and new['ledger']['tokens'] == 6144 and new['ledger']['scan_bytes'] == 8192
        assert new['history']['events'][-1]['role'] == 'error' and '2048 serialized' in new['history']['events'][-1]['text']
        shown = invoke('second-context-show', database, 'show', save_id='b')
        assert not shown['requests'] and not shown['file_actions'] and shown['database'] == second['database']
        assert projection(shown, 'SHOW ')['projection'] == new
        passed('actual_second_context_over_limit_no_second_model_and_published_charged_stop')
        result['sources_after'] = {name: demo.digest(ROOT / name) for name in before}
        assert result['sources_after'] == before
        result['status'] = 'passed'; save()
    except BaseException as error:
        result['status'] = 'failed'; result['error'] = repr(error); save(); raise


if __name__ == '__main__':
    main()
