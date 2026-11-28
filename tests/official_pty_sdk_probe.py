"""Run the unchanged official PTY example and check Nomo on the selected SDK."""
from pathlib import Path
import json
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]


def verify_trace(evidence):
    trace = json.loads((evidence / 'pty.trace.json').read_text())
    started = {event['id']: event for event in trace['events']
               if event['kind'] == 'host_request_started'}
    finished = {event['id']: event for event in trace['events']
                if event['kind'] == 'host_request_finished'}
    assert started.keys() == finished.keys()
    assert all(event['outcome']['kind'] == 'succeeded' for event in finished.values())
    actions = [event['qualified_action'] for event in started.values()]
    for action in ['start_pty', 'resize_pty', 'write_pty', 'stop_pty']:
        assert actions.count('Command.' + action) == 1
    resize = next(event for event in started.values()
                  if event['qualified_action'] == 'Command.resize_pty')
    dimensions = {item['name']: item['value']['value'] for item in resize['payload']
                  if item['name'] in ('rows', 'cols')}
    assert dimensions == {'rows': '40', 'cols': '120'}
    assert any(event.get('pty', {}).get('code') == 7 for event in finished.values())
    assert trace['outcome']['kind'] == 'completed'
    assert trace['termination']['local_work_settled'] is True
    assert all(not operation['cleanup_errors'] for operation in trace['termination']['operations'])
    return {'paired_successful_requests': len(started),
            'reads': actions.count('Command.read_pty'), 'resize': dimensions,
            'observed_exit_code': 7, 'local_work_settled': True}


def run():
    evidence = Path(tempfile.mkdtemp(prefix='nomo-pty-sdk-0250-')).resolve()
    evidence.chmod(0o777)
    overlay = evidence / 'compose.json'
    overlay.write_text(json.dumps({'services': {'dev': {'volumes': [
        {'type': 'bind', 'source': str(evidence), 'target': '/sdk-proof'}]}},
        'volumes': {'cargo-cache': {'external': True}}}))
    command = ['docker', 'compose', '--project-name', 'nomo-pty-sdk-proof', '--env-file', '/dev/null']
    for name in ['compose.yaml', 'config/etas-0250-official-compose.yaml',
                 'config/etas-runtime-cache-compose.yaml', str(overlay)]:
        command += ['--file', str(ROOT / name)]
    program = r'''from pathlib import Path
import hashlib,json,shutil,subprocess,time
out=Path('/sdk-proof');cli='/home/nomo/.cargo/etas-0250-release/install/bin/etas'
source=Path('/home/nomo/.cargo/etas-0250-release/src/cli/examples/managed_pty')
example=out/'managed_pty';shutil.copytree(source,example)
original={str(p.relative_to(source)):hashlib.sha256(p.read_bytes()).hexdigest() for p in source.rglob('*') if p.is_file()}
results={}
for label,args in [('example_lock',['pkg','lock',str(example)]),('official_example',['run',str(example),'--allow-effects','--trace-out',str(out/'pty.trace.json')]),('nomo_check',['check','--format','json','/workspace'])]:
 t=time.monotonic()
 with (out/(label+'.stdout')).open('w') as stdout,(out/(label+'.stderr')).open('w') as stderr:
  result=subprocess.run([cli,'--no-config','--cache','off',*args],stdout=stdout,stderr=stderr)
 results[label]={'exit':result.returncode,'seconds':time.monotonic()-t}
 (out/'stages.json').write_text(json.dumps(results,indent=2))
 print(label+' '+json.dumps(results[label]),flush=True)
 if result.returncode:raise SystemExit(result.returncode)
assert all(hashlib.sha256((example/p).read_bytes()).hexdigest()==digest for p,digest in original.items())
(out/'official_source_sha256.json').write_text(json.dumps(original,indent=2))
'''
    command += ['run', '--rm', '--no-deps', '--pull', 'never', '--tty=false', 'dev',
                'python3', '-c', program]
    print('EVIDENCE ' + str(evidence), flush=True)
    result = subprocess.run(command, cwd=ROOT, capture_output=True, text=True)
    (evidence / 'container.stdout').write_text(result.stdout)
    (evidence / 'container.stderr').write_text(result.stderr)
    print(result.stdout, end='', flush=True)
    assert result.returncode == 0, result.stderr + '\n' + str(evidence)
    checked = json.loads((evidence / 'nomo_check.stdout').read_text())
    assert len(checked['files']) == 112
    assert all(not item['diagnostics'] for item in checked['files'])
    receipt = {'status': 'passed', 'evidence': str(evidence), 'sdk': '0.25.0 / std 0.11.0',
               'official_example_source_unchanged': True, 'nomo_source_files': 112,
               'diagnostics': 0, 'stages': json.loads((evidence / 'stages.json').read_text()),
               'trace': verify_trace(evidence),
               'real_model_calls': 0}
    (evidence / 'result.json').write_text(json.dumps(receipt, indent=2) + '\n')
    print('PASS ' + json.dumps(receipt), flush=True)
    return receipt


if __name__ == '__main__':
    run()
