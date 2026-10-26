#!/usr/bin/env python3
"""One normal-CLI invocation per container; local HTTP/SQLite observations only."""
import argparse
import hashlib
from http.server import ThreadingHTTPServer
import importlib.util
import json
import os
from pathlib import Path
import shutil
import subprocess
import threading

from normal_graph_identity import verify_cli
from model_tool_probe import Handler, TOKEN, snapshot

ROOT = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location('demo_observer', ROOT / 'scripts/session-demo-001b-verify.py')
demo = importlib.util.module_from_spec(spec)
spec.loader.exec_module(demo)


class ObservedHandler(Handler):
    def do_POST(self):
        values, _ = demo.metadata(Path('/state'))
        self.server.admissions.append(values)
        super().do_POST()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--label', required=True)
    parser.add_argument('--plans', required=True)
    parser.add_argument('--expected-exit', type=int, default=0)
    parser.add_argument('arguments', nargs=argparse.REMAINDER)
    args = parser.parse_args()
    arguments = args.arguments[1:] if args.arguments[:1] == ['--'] else args.arguments
    cli = verify_cli()
    evidence = Path('/validation') / args.label
    evidence.mkdir()
    project = evidence / 'project'
    shutil.copytree(ROOT / 'src', project / 'src')
    shutil.copyfile(ROOT / 'etas.lock', project / 'etas.lock')
    manifest = (ROOT / 'etas.toml').read_text().replace('http://model-gateway:8080/v1', 'http://127.0.0.1:18848/v1').replace(
        'NOMO_GATEWAY_CLIENT_TOKEN', 'MODEL_TOOL_TEST_API_KEY').replace('request_deadline_ms = 120000', 'request_deadline_ms = 500').replace(
        'connect_timeout_ms = 2000', 'connect_timeout_ms = 200')
    (project / 'etas.toml').write_text(manifest)
    before = {str(p.relative_to(project)): demo.digest(p) for p in project.rglob('*') if p.is_file()}
    fixture_before = snapshot(Path('/model-tool-fixture'))
    server = ThreadingHTTPServer(('127.0.0.1', 18848), ObservedHandler)
    server.daemon_threads = True
    server.requests, server.admissions, server.plans = [], [], json.loads(args.plans)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    profile = 'session-demo-create' if arguments[0] == 'init' else 'session-demo-existing' if arguments[0] == 'show' else 'model-session'
    flow = 'model_session_admin' if arguments[0] in ('init', 'show') else 'model_session'
    command = [str(cli), 'run', str(project), '--flow', flow, '--profile', profile,
               '--allow-effects', '--trace-out', str(evidence / 'trace.json'), '--args', *arguments]
    result = {'status': 'running', 'command': command, 'plans': server.plans, 'sources_before': before,
              'fixture_before': fixture_before, 'memory_max': Path('/sys/fs/cgroup/memory.max').read_text(),
              'mountinfo': Path('/proc/self/mountinfo').read_text(),
              'scope': 'normal installed CLI, deterministic HTTP Model Host, real read-only File and SQLite; generated endpoint/deadline/token test profile only'}
    def save():
        (evidence / 'results.json').write_text(json.dumps(result, indent=2))
    save()
    try:
        run = subprocess.run(command, cwd='/state', capture_output=True, text=True, timeout=120,
                             env=dict(os.environ, MODEL_TOOL_TEST_API_KEY=TOKEN))
        result.update(exit=run.returncode, stdout=run.stdout, stderr=run.stderr,
                      requests=list(server.requests), admissions=list(server.admissions))
        save()
        assert run.returncode == args.expected_exit, (run.returncode, run.stderr[:3000], run.stdout[:2000])
        trace = json.loads((evidence / 'trace.json').read_text())
        started = [e for e in trace.get('events', []) if e['kind'] == 'host_request_started']
        result['host_started'] = started
        result['file_actions'] = [e for e in started if e.get('qualified_action', '').startswith('Fs.')]
        result['database'], raw = demo.inspect_store(Path('/state'))
        (evidence / 'sqlite-dumps.json').write_text(json.dumps(raw, indent=2))
        assert trace['schema'] == 'etas.cli.interpreter-report.v1' and not trace.get('incomplete'), trace
        assert trace['termination']['local_work_settled'], trace
        assert TOKEN not in run.stdout + run.stderr
        for request, admission in zip(server.requests, server.admissions):
            assert len(request['messages'][1]['content']) <= 2048, request
            assert request['max_tokens'] == 2048 and request['chat_template_kwargs'] == {'enable_thinking': False}
            assert len(admission) == 1 and admission[0]['row']['phase'] == 'admitted', admission
            assert admission[0]['row']['snapshot']['lifecycle'] == 'recovery-required' and admission[0]['row']['snapshot']['history']['stopped'], admission
        result['sources_after'] = {name: demo.digest(project / name) for name in before}
        result['fixture_after'] = snapshot(Path('/model-tool-fixture'))
        assert before == result['sources_after'] and fixture_before == result['fixture_after']
        assert result['memory_max'].strip() == '4294967296', result['memory_max']
        result['status'] = 'passed'; save()
        print('PASS ' + args.label, flush=True)
    except BaseException as error:
        result['status'] = 'failed'; result['error'] = repr(error); save(); raise
    finally:
        server.shutdown(); thread.join(timeout=5); server.server_close()


if __name__ == '__main__':
    main()
