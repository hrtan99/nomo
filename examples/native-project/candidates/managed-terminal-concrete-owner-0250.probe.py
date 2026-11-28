"""Positive native PTY workflow through the normal Nomo entry; no model calls."""
from pathlib import Path
import json
import os
import re
import subprocess
import tempfile

from native_worker_probe import Client

ROOT = Path(__file__).resolve().parents[1]
LINE = '鹈鹕 café\n'
SCRIPT = 'test -t 0 && test -t 1 && test -t 2 || exit 99; printf "pid:%s\\n" "$$"; stty size; printf "tty-ready\\n"; IFS= read -r line; stty size; printf "尾:%s" "$line" >&2; exit 7'


def tagged(text, tag):
    return [json.loads(line.split(tag, 1)[1]) for line in text.splitlines() if tag in line]


def last_terminal(text):
    return tagged(text, '[PTY    ] ')[-1]


def approve(fresh):
    # Only the test's explicit terminal commands are authorized here. No model
    # text, project command or filesystem mutation is accepted as approval.
    text = fresh.decode()
    lines = [line.split('[TERMINAL] ', 1)[1] for line in text.splitlines() if '[TERMINAL] ' in line]
    assert lines, text
    request = json.loads(lines[-1])
    if isinstance(request, dict) and 'program' in request:
        assert request['program'] == '/bin/sh' and request['arguments'] == ['-c', SCRIPT]
    elif isinstance(request, dict) and 'rows' in request:
        assert request['rows'] == 40 and request['cols'] == 120
    elif isinstance(request, dict) and 'bytes' in request:
        assert request['bytes'] == len(LINE.encode())
    else:
        raise AssertionError('unexpected terminal approval: ' + repr(request))


def main():
    evidence = Path(tempfile.mkdtemp(prefix='nomo-native-pty-')).resolve()
    project, state, traces = (evidence / name for name in ('project', 'state', 'traces'))
    for folder in (project, state, traces):
        folder.mkdir()
    environment = dict(os.environ, MINIMAX_API_KEY='synthetic-no-model-request',
                       NOMO_NATIVE_STATE=str(state), NOMO_NATIVE_TRACE_ROOT=str(traces))
    command = [str(ROOT / 'scripts/nomo'), str(project)]
    print('EVIDENCE ' + str(evidence), flush=True)
    client = Client(command, environment, evidence, 'interactive', approver=approve)
    started = last_terminal(client.send('/terminal start ' + json.dumps(['/bin/sh', '-c', SCRIPT])))
    terminal = started['terminal']['id']
    assert started['availability'] == 'live'
    first = tagged(client.send('/terminal read ' + terminal), '[PTY OUT] ')[-1]
    assert '24 80\r\n' in first['text'] and 'tty-ready\r\n' in first['text']
    child = re.search(r'pid:(\d+)', first['text']).group(1)
    resized = last_terminal(client.send('/terminal resize ' + terminal + ' 120 40'))
    assert resized['size'] == {'cols': 120, 'rows': 40}
    client.send('/terminal write ' + terminal + ' ' + json.dumps(LINE, ensure_ascii=False))
    output = first['text']
    cursor = first['next_offset']
    final = first
    while final['terminal']['head']['state'] == 'running':
        final = tagged(client.send('/terminal read ' + terminal + ' ' + str(cursor)), '[PTY OUT] ')[-1]
        output += final['text']
        cursor = final['next_offset']
    assert output == 'pid:' + child + '\r\n24 80\r\ntty-ready\r\n' + LINE.replace('\n', '\r\n') + '40 120\r\n尾:' + LINE.rstrip('\n'), repr(output)
    assert final['terminal']['head']['state'] == 'exited'
    exit_value = final['terminal']['head']['exit']
    assert exit_value == {'name': 'Some', 'fields': [{'name': 'Code', 'fields': [7.0]}]}, exit_value
    assert final['terminal']['availability'] == 'unavailable'
    client.leave()
    assert client.process.returncode == 0
    # A fresh native Host reads the same archive without regaining a capability.
    restored = Client(command, environment, evidence, 'restored', approver=approve)
    old = tagged(restored.send('/terminal output ' + terminal), '[PTY OUT] ')[-1]
    assert old['text'] == output and old['terminal']['availability'] == 'unavailable'
    restored.leave()
    assert restored.process.returncode == 0
    report = {'status': 'passed', 'evidence': str(evidence), 'terminal': terminal,
              'real_model_calls': 0, 'same_child': child, 'merged_text': output,
              'resize': {'cols': 120, 'rows': 40}, 'exit_code': 7,
              'fresh_host_archive_only': True, 'approvals': client.approvals}
    (evidence / 'result.json').write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
    print('PASS ' + json.dumps(report, ensure_ascii=False), flush=True)


if __name__ == '__main__':
    main()
