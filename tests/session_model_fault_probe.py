#!/usr/bin/env python3
"""Owned synthetic SQLite clones; real CAS/ack loss/SIGKILL, controlled Model replies, real File."""
import importlib.util
import json
import os
from pathlib import Path
import shutil
import signal
import sqlite3
import subprocess
import tempfile
import time

from normal_graph_identity import digest, verify_cli

ROOT = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location('demo_observer', ROOT / 'scripts/session-demo-001b-verify.py')
demo = importlib.util.module_from_spec(spec)
spec.loader.exec_module(demo)


def main():
    verify_cli()
    identity_path = Path(os.environ['NOMO_MODEL_HOST_IDENTITY'])
    identity = json.loads(identity_path.read_text())
    host = Path(identity['binary'])
    assert digest(host) == identity['binary_sha256']
    for name, expected in identity['sources'].items():
        assert digest(identity_path.parent / name) == expected, name
    evidence = Path(tempfile.mkdtemp(prefix='model-faults-', dir=os.environ['NOMO_TEST_EVIDENCE']))
    print('EVIDENCE ' + str(evidence), flush=True)
    project = evidence / 'project'
    # Exact transitive closure of both embedded entries; normal CLI checks and
    # ordinary execution still use the complete, unchanged product source tree.
    closure = ['model_session.es', 'model_session_admin.es', 'model_session_view.es',
        'model_session_state.es', 'model_session_mapping.es', 'model_session_args.es',
        'model_session_store.es', 'conversation.es', 'text.es', 'session_state.es',
        'store_record.es', 'bundle_codec.es', 'model_tool_contract.es', 'path_policy.es',
        'model_tool.es', 'workspace.es', 'history_store.es', 'loop.es', 'stub.es']
    target = project / 'src/nomo'
    target.mkdir(parents=True)
    for name in closure:
        shutil.copyfile(ROOT / 'src/nomo' / name, target / name)
    seed = project / 'src/probe/namespace.es'
    seed.parent.mkdir()
    seed.write_text('''module probe.namespace;
import std.io.println;
import std.agent.message.Message;
import std.agent.session.{Conversation, SessionConfig};
import nomo.store_record.session_key;
public flow run(args: Array<string>) -> i32 {
    let config = SessionConfig.continue_or_new(session_key(args[0], args[1]));
    let namespace = Conversation.load(config);
    let message = Message.with_session(Message.new(["occupied synthetic namespace"]), config);
    println("SEEDED_NAMESPACE"); return 0;
}
''')
    inputs = list((ROOT / 'src').rglob('*.es')) + [Path(__file__), ROOT / 'scripts/session-demo-001b-verify.py',
        ROOT / 'tests/fixtures/session_model/build_host.py', ROOT / 'tests/fixtures/session_continue/build_host.py',
        ROOT / 'tests/normal_graph_identity.py', ROOT / 'config/model-session-compose.yaml', ROOT / 'scripts/model-session.sh',
        ROOT / 'etas.toml', ROOT / 'etas.lock']
    before = {str(p.relative_to(ROOT)): digest(p) for p in inputs}
    for p in inputs:
        retained = evidence / 'repository-inputs' / p.relative_to(ROOT)
        retained.parent.mkdir(parents=True, exist_ok=True); shutil.copyfile(p, retained)
    result = {'status': 'running', 'identity': identity, 'identity_sha256': digest(identity_path),
              'sources_before': before, 'commands': [], 'passed': [],
              'embedded_source_closure': closure, 'namespace_fixture_sha256': digest(seed),
              'scope': 'supplemental test embedding, exact 19-module entry closure, cloned real owned seed; full-root normal CLI/HTTP proof is separate',
              'memory_max': Path('/sys/fs/cgroup/memory.max').read_text()}
    def save():
        (evidence / 'results.json').write_text(json.dumps(result, indent=2))
    def passed(name):
        result['passed'].append(name); save(); print('PASS ' + name, flush=True)
    def args(verb, options=(), allowed='docs/a.txt,docs/b.txt', save_id='a'):
        arguments = [verb, '--session', 'model-demo', '--save', save_id, '--binding', 'model-binding', '--allow', allowed, *options]
        if verb in ('save', 'continue'):
            arguments += ['--input', 'Q']
        if verb == 'continue':
            arguments += ['--generation', '0', '--next-save', 'b']
        return arguments
    def command(database, arguments, plans=(), fault='none', pause=None, reject=None, loss=None, host_error=None, readback=None, entry=None):
        module, flow = ('nomo.model_session_admin', 'run_admin') if arguments[0] in ('init', 'show') else ('nomo.model_session', 'run')
        if entry:
            module, flow = entry
        cmd = [str(host), str(project / 'src'), module, flow, str(database), fault, *arguments]
        environment = dict(os.environ, NOMO_MODEL_RESPONSES=json.dumps(list(plans)), PYTHONDONTWRITEBYTECODE='1')
        marker = database / ('pause-' + str(len(result['commands'])) + '.json')
        for name, value in [('NOMO_CONTINUE_PAUSE', pause), ('NOMO_CONTINUE_REJECT', reject),
                            ('NOMO_CONTINUE_LOSS', loss), ('NOMO_MODEL_HOST_ERROR', host_error),
                            ('NOMO_CONTINUE_READBACK', readback)]:
            if value is not None:
                environment[name] = str(value)
        if pause:
            environment['NOMO_CONTINUE_MARKER'] = str(marker)
        def memory():
            return {name: Path('/sys/fs/cgroup/' + name).read_text()
                    for name in ('memory.events', 'memory.peak') if Path('/sys/fs/cgroup/' + name).exists()}
        item = {'command': cmd, 'plans': list(plans), 'pause': pause, 'reject': reject, 'loss': loss, 'host_error': host_error,
                'readback': readback, 'memory_before': memory()}
        result['commands'].append(item); save()
        process = subprocess.Popen(cmd, env=environment, text=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        start = time.monotonic()
        try:
            if pause:
                deadline = time.monotonic() + 120
                while not marker.exists() and process.poll() is None and time.monotonic() < deadline:
                    time.sleep(0.05)
                if not marker.exists() or process.poll() is not None:
                    stdout, stderr = process.communicate(timeout=5)
                    item.update(exit=process.returncode, stdout=stdout, stderr=stderr, memory_after=memory(),
                                elapsed_seconds=time.monotonic() - start)
                    save()
                    raise AssertionError((pause, process.returncode, stderr[:4000]))
                observed = json.loads(marker.read_text())
                process.send_signal(signal.SIGKILL)
                stdout, stderr = process.communicate(timeout=10)
                item.update(exit=process.returncode, stdout=stdout, stderr=stderr, memory_after=memory(),
                            elapsed_seconds=time.monotonic() - start); save()
                assert process.returncode == -signal.SIGKILL
                item.update(actual_signal='SIGKILL', marker_sha256=digest(marker))
            else:
                stdout, stderr = process.communicate(timeout=120)
                item.update(exit=process.returncode, stdout=stdout, stderr=stderr, memory_after=memory(),
                            elapsed_seconds=time.monotonic() - start); save()
                assert process.returncode == 0, (cmd, process.returncode, stderr[:4000])
                observed = json.loads(stdout)
                assert observed['denied_services'] == observed['denied_writes'] == observed['writes_after_fault'] == 0, observed
            item.update(exit=process.returncode, stdout=stdout, stderr=stderr, observer=observed, elapsed_seconds=time.monotonic() - start)
            item['database'], raw = demo.inspect_store(database)
            (evidence / ('dump-' + str(len(result['commands'])) + '.json')).write_text(json.dumps(raw, indent=2))
            save()
            return observed
        finally:
            if process.poll() is None:
                process.kill(); process.communicate(timeout=10)
    def no_work(observed):
        assert observed['model_calls'] == observed['file_reads'] == observed['memory_mutations'] == observed['session_resolves'] == observed['session_appends'] == 0, observed
        assert observed['stdout'].startswith('REFUSED ') and 'SAVED ' not in observed['stdout'] and 'user: ' not in observed['stdout'], observed
    def clone(source, name):
        database = evidence / name; database.mkdir()
        for filename in ('memory.sqlite3', 'session.sqlite3'):
            with sqlite3.connect('file:' + str(source / filename) + '?mode=ro', uri=True) as incoming, sqlite3.connect(database / filename) as outgoing:
                incoming.backup(outgoing)
        assert demo.inspect_store(source)[0] == demo.inspect_store(database)[0]
        return database
    read_plans = ['["read","docs/a.txt"]', '["final","actual result recorded"]']
    def row(database):
        values, messages = demo.metadata(database)
        assert len(values) == 1
        return values[0], messages
    try:
        ready_seed = evidence / 'ready-seed'; ready_seed.mkdir()
        ready = command(ready_seed, args('init'))
        assert ready['memory_mutations'] == 1 and ready['model_calls'] == ready['file_reads'] == ready['session_resolves'] == 0
        published_seed = clone(ready_seed, 'published-seed')
        completed = command(published_seed, args('save'), read_plans)
        assert completed['model_calls'] == 2 and completed['file_reads'] == 1 and completed['memory_mutations'] == 3 and completed['session_appends'] == 1 and completed['session_resolves'] == 2, completed
        value, messages = row(published_seed)
        assert value['row']['phase'] == 'published' and messages == 1 and value['reserved'] == {'steps': 3, 'calls': 2, 'tokens': 4096, 'scan': 4096}
        passed('real_owned_ready_and_published_seeds_no_initial_dispatch_before_admission')
        for label, stage, flag, invalid in [('initial_wrong_binding', 'initial', '--binding', 'wrong'),
                ('initial_wrong_save', 'initial', '--save', 'wrong'),
                ('restored_wrong_binding', 'restored', '--binding', 'wrong'),
                ('restored_wrong_save', 'restored', '--save', 'wrong'),
                ('restored_stale_generation', 'restored', '--generation', '1'),
                ('restored_reused_successor', 'restored', '--next-save', 'a'),
                ('restored_expanded_allowlist', 'restored', '--allow', 'missing.txt')]:
            database = clone(ready_seed if stage == 'initial' else published_seed, label)
            arguments = args('save' if stage == 'initial' else 'continue')
            arguments[arguments.index(flag) + 1] = invalid
            unchanged = demo.inspect_store(database)[0]
            no_work(command(database, arguments))
            assert demo.inspect_store(database)[0] == unchanged
            passed(label + '_all_required_handlers_available_zero_dispatch')
        for stage, original, save_id in [('initial', ready_seed, 'a'), ('restored', published_seed, 'b')]:
            database = clone(original, stage + '-occupied-namespace')
            seeded = command(database, ['model-demo', save_id], entry=('probe.namespace', 'run'))
            assert seeded['stdout'] == 'SEEDED_NAMESPACE\n' and seeded['model_calls'] == seeded['file_reads'] == seeded['memory_mutations'] == 0
            observed = command(database, args('save' if stage == 'initial' else 'continue'), read_plans)
            assert observed['stdout'].startswith('REFUSED model successor namespace is not empty')
            assert observed['model_calls'] == observed['file_reads'] == observed['session_appends'] == 0 and observed['memory_mutations'] == 2
            value, _ = row(database)
            assert value['row']['phase'] == 'admitted'
            unchanged = demo.inspect_store(database)[0]
            no_work(command(database, args('save' if stage == 'initial' else 'continue')))
            assert demo.inspect_store(database)[0] == unchanged
            passed(stage + '_populated_namespace_refusal_retains_admission_no_replay')
        faults = [('fence_ack_loss', {'fault': 'pending'}), ('admission_ack_loss', {'fault': 'publish'}),
                  ('admission_uncommitted', {'reject': 'admission'}), ('real_admission_cas_conflict', {'fault': 'conflict'}),
                  ('fence_readback_competing_writer', {'readback': 1}), ('admission_readback_competing_writer', {'readback': 2}),
                  ('initialize_ack_loss', {'loss': 'initialize'}), ('append_binding_ack_loss', {'loss': 'append-binding'}),
                  ('append_ack_loss', {'fault': 'append'}), ('publication_uncommitted', {'reject': 'publication'}),
                  ('publication_ack_loss', {'loss': 'publication'}), ('publication_readback_competing_writer', {'readback': 3}),
                  ('model_first_transport_error', {'host_error': 'model-1'}), ('model_second_transport_error', {'host_error': 'model-2'}),
                  ('actual_file_response_lost', {'host_error': 'file-ack'})]
        pauses = ['after-fence-commit', 'before-admission-dispatch', 'after-admission-commit',
                  'after-admission-before-initialize', 'after-initialize', 'during-model-1', 'before-file-read',
                  'after-file-read', 'during-model-2', 'before-append', 'after-append', 'before-publication', 'after-publication-commit']
        for stage, seed in [('initial', ready_seed), ('restored', published_seed)]:
            verb = 'save' if stage == 'initial' else 'continue'
            for label, controls in faults + [('kill_' + pause, {'pause': pause}) for pause in pauses]:
                database = clone(seed, stage + '-' + label)
                observed = command(database, args(verb), read_plans, **controls)
                assert 'SAVED ' not in observed['stdout'], observed
                assert observed['model_calls'] <= 2 and observed['file_reads'] <= 1 and observed['session_appends'] <= 1 and observed['memory_mutations'] <= 3, observed
                value, _ = row(database)
                assert value['row']['phase'] in ('fenced', 'admitted', 'published')
                if value['row']['phase'] == 'admitted':
                    assert value['reserved'] == {'steps': 3 if stage == 'initial' else 6, 'calls': 2 if stage == 'initial' else 4,
                        'tokens': 4096 if stage == 'initial' else 8192, 'scan': 4096 if stage == 'initial' else 8192}, value
                before_reload = demo.inspect_store(database)[0]
                fresh = command(database, args(verb))
                no_work(fresh)
                assert demo.inspect_store(database)[0] == before_reload
                target = 'b' if stage == 'restored' and value['row']['phase'] == 'published' else 'a'
                shown = command(database, args('show', save_id=target), fault='read-only')
                assert shown['model_calls'] == shown['file_reads'] == shown['memory_mutations'] == shown['session_resolves'] == shown['session_appends'] == 0
                if value['row']['phase'] == 'published' and label != 'publication_readback_competing_writer':
                    assert shown['stdout'].startswith('SHOW '), shown
                else:
                    assert shown['stdout'].startswith('REFUSED '), shown
                assert demo.inspect_store(database)[0] == before_reload
                passed(stage + '_' + label + '_fresh_no_replay_and_exact_phase')
            for controls in [{'reject': 'fence'}, {'pause': 'before-fence-dispatch'}]:
                database = clone(seed, stage + '-pre-fence-' + str(len(result['commands'])))
                before_write = demo.inspect_store(database)[0]
                observed = command(database, args(verb), read_plans, **controls)
                assert observed['model_calls'] == observed['file_reads'] == observed['session_resolves'] == observed['session_appends'] == 0
                assert demo.inspect_store(database)[0] == before_write
                passed(stage + '_uncommitted_first_fence_zero_effect_no_durable_barrier_' + str(controls))
        for label, responses, options, status, steps, calls, reads in [
                ('invalid_first_reply', ['not-json'], (), 3, 1, 1, 0),
                ('unsupported_action', ['["write","docs/a.txt"]'], (), 3, 1, 1, 0),
                ('second_action_forbidden', ['["read","docs/a.txt"]', '["read","docs/a.txt"]'], (), 3, 3, 2, 1),
                ('one_step_before_tool', ['["read","docs/a.txt"]'], ('--steps', '1'), 4, 1, 1, 0),
                ('scan_before_tool', ['["read","docs/a.txt"]'], ('--turn-scan', '4095'), 4, 1, 1, 0)]:
            database = clone(ready_seed, 'source-' + label)
            observed = command(database, args('save', options=options), responses)
            assert observed['model_calls'] == calls and observed['file_reads'] == reads
            assert 'SAVED turn_status=' + str(status) + ' ' in observed['stdout'], observed
            value, _ = row(database)
            assert value['row']['snapshot']['history']['spent'] == steps and value['row']['snapshot']['ledger']['attempts'] == calls
            assert value['row']['snapshot']['ledger']['tokens'] == calls * 2048 and value['row']['snapshot']['ledger']['scan_bytes'] == reads * 4096
            passed('source_returned_' + label + '_actual_charges_and_outcome')
        result['sources_after'] = {name: digest(ROOT / name) for name in before}
        assert result['sources_after'] == before and digest(host) == identity['binary_sha256']
        result['status'] = 'passed'; save()
    except BaseException as error:
        result['status'] = 'failed'; result['error'] = repr(error); save(); raise


if __name__ == '__main__':
    main()
