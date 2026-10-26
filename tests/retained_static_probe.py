#!/usr/bin/env python3
"""LOCAL synthetic transport-unit observations; never Etas/product verification.

The CLI subprocess and cgroup observations are explicit synthetic test inputs.
Real repository product bytes are copied to an owned temporary project solely
to exercise the report protocol's input associations and rejection paths.
"""
import base64
from contextlib import redirect_stdout
from copy import deepcopy
import hashlib
import io
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

import retained_static as transport

ROOT = Path(__file__).resolve().parent.parent
SYNTHETIC_STDOUT = b'SYNTHETIC PROTOCOL UNIT OUTPUT; no product verification\r\nline\rtail\n'
SYNTHETIC_STDERR = b'SYNTHETIC PROTOCOL UNIT STDERR\r\n'


class RetainedStaticProtocolTests(unittest.TestCase):
    """Every result in this suite is a local synthetic protocol observation."""

    def setUp(self):
        temporary = tempfile.TemporaryDirectory(prefix='nomo-synthetic-static-unit-')
        self.addCleanup(temporary.cleanup)
        self.directory = Path(temporary.name).resolve()
        self.project = self.directory / 'workspace'
        self.project.mkdir()
        sources = list((ROOT / 'src').rglob('*.es'))
        self.assertEqual(len(sources), 36, 'the approved complete product root must be copied')
        shutil.copytree(ROOT / 'src', self.project / 'src')
        for name in ('etas.toml', 'etas.lock'):
            shutil.copyfile(ROOT / name, self.project / name)
        self.fixture = self.project / 'src/protocol_unit_fixture.es'
        self.fixture.write_text('// SYNTHETIC protocol-unit fixture; never compiled or run\n')
        self.product_copy = self.project / sources[0].relative_to(ROOT)
        self.cli = self.directory / 'synthetic-cli-not-executed'
        self.cli.write_bytes(b'SYNTHETIC protocol-unit CLI identity; not executable\n')
        self.output = self.directory / 'synthetic-report'
        self.cgroup = self.directory / 'synthetic-cgroup'
        self.cgroup.mkdir()
        for name, value in {
                'memory.max': str(8 * transport.GIB) + '\n',
                'memory.events': 'low 0\nhigh 0\nmax 0\noom 0\noom_kill 0\n',
                'memory.peak': '123456\n'}.items():
            (self.cgroup / name).write_text(value)
        self.profiles = ['config/session-demo-static-compose.yaml']
        self.drivers = ['scripts/session-demo-001b-verify.py']
        self.inventory = ['synthetic-case-one', 'synthetic-case-two']
        self.arguments = ['effects', str(self.project), '--flow', 'synthetic-protocol-only']
        cgroup_patch = patch.object(transport, 'CGROUP', self.cgroup)
        cgroup_patch.start()
        self.addCleanup(cgroup_patch.stop)
        environment_patch = patch.dict('os.environ', {'NOMO_NORMAL_GRAPH': 'etas0013'})
        environment_patch.start()
        self.addCleanup(environment_patch.stop)

    def reports(self, *, producing=False, host=False, **changes):
        options = dict(root=ROOT, cli=self.cli, observer=Path(__file__),
                       label='synthetic-protocol-unit', inventory=self.inventory,
                       profiles=self.profiles, drivers=self.drivers)
        options['produce' if producing else 'consume'] = self.output
        if host:
            options.update(host_consumer=True, verified_cli_sha256=transport.digest(self.cli))
        options.update(changes)
        return transport.StaticReports(**options)

    def synthetic_completed(self, command, **unused):
        return subprocess.CompletedProcess(command, 0, SYNTHETIC_STDOUT, SYNTHETIC_STDERR)

    def produce(self, side_effect=None, *, code=0):
        reports = self.reports(producing=True)
        result = subprocess.CompletedProcess([str(self.cli), *self.arguments], code,
                                             SYNTHETIC_STDOUT, SYNTHETIC_STDERR)
        with patch.object(transport.subprocess, 'run', side_effect=side_effect,
                          return_value=result) as invocation:
            completed = reports.run(self.arguments, project=self.project,
                                    case_ids=[self.inventory[0]], timeout=7, text=False)
            invocation.assert_called_once_with([str(self.cli), *self.arguments],
                                               capture_output=True, timeout=7)
        self.limit(4)
        return reports, completed

    def consume(self, reports=None, *, arguments=None, case_ids=None, text=False, check=False):
        reports = reports or self.reports()
        with patch.object(transport.subprocess, 'run',
                          side_effect=AssertionError('consumer must never execute a CLI')) as invocation:
            completed = reports.run(arguments or self.arguments, project=self.project,
                                    case_ids=case_ids or [self.inventory[0]], timeout=7,
                                    text=text, check=check)
            invocation.assert_not_called()
        return completed

    def limit(self, gib):
        (self.cgroup / 'memory.max').write_text(str(gib * transport.GIB) + '\n')

    def package(self):
        return json.loads((self.output / 'results.json').read_text())

    def write_package(self, package):
        (self.output / 'results.json').write_text(json.dumps(package))

    def observation(self, package):
        self.assertEqual(len(package['reports']), 1)
        return next(iter(package['reports'].values()))

    def test_successful_raw_and_text_consumption(self):
        _, produced = self.produce()
        self.assertEqual(produced.stdout, SYNTHETIC_STDOUT)
        self.assertEqual(produced.stderr, SYNTHETIC_STDERR)
        raw = self.consume()
        self.assertEqual(raw.returncode, 0)
        self.assertEqual(raw.stdout, SYNTHETIC_STDOUT)
        self.assertEqual(raw.stderr, SYNTHETIC_STDERR)
        text = self.consume(text=True)
        self.assertEqual(text.stdout, SYNTHETIC_STDOUT.decode().replace('\r\n', '\n').replace('\r', '\n'))
        self.assertEqual(text.stderr, SYNTHETIC_STDERR.decode().replace('\r\n', '\n').replace('\r', '\n'))

    def test_host_consumer_alias_and_independent_cli_identity(self):
        self.produce()
        # The hash is taken independently from this explicitly synthetic CLI,
        # never copied from a retained package. No host cgroup exemption is used
        # by ordinary runtime consumers.
        host = self.reports(host=True)
        self.limit(9)
        arguments = ['effects', '/workspace', '--flow', 'synthetic-protocol-only']
        self.assertEqual(self.consume(host, arguments=arguments).stdout, SYNTHETIC_STDOUT)
        wrong = self.reports(host=True, verified_cli_sha256='f' * 64)
        with self.assertRaises(RuntimeError):
            self.consume(wrong, arguments=arguments)

    def test_changed_fixture_manifest_and_project_lock_refuse(self):
        self.produce()
        for path in (self.fixture, self.project / 'etas.toml', self.project / 'etas.lock'):
            with self.subTest(input=path.name):
                original = path.read_bytes()
                try:
                    path.write_bytes(original + b'\nSYNTHETIC changed input\n')
                    with self.assertRaises(RuntimeError):
                        self.consume()
                finally:
                    path.write_bytes(original)

    def test_changed_root_profile_observer_and_pinned_lock_refuse(self):
        self.produce()
        actual_digest = transport.digest
        paths = [ROOT / self.profiles[0], Path(__file__).resolve(),
                 ROOT / 'etas.lock', ROOT / 'patches/etas-0013/cli.Cargo.lock']
        for changed in paths:
            with self.subTest(input=str(changed.relative_to(ROOT))):
                # Shared repository inputs stay untouched. Only the reported
                # digest is explicitly substituted for this protocol-unit case.
                def changed_digest(path):
                    return 'f' * 64 if Path(path).resolve() == changed else actual_digest(path)
                with patch.object(transport, 'digest', side_effect=changed_digest):
                    with self.assertRaises(RuntimeError):
                        self.consume()
        with self.assertRaises(RuntimeError):
            self.consume(self.reports(profiles=['compose.yaml']))

    def test_changed_cli_before_consumer_use_refuses(self):
        self.produce()
        consumer = self.reports()
        self.cli.write_bytes(b'SYNTHETIC changed CLI identity\n')
        with self.assertRaises(RuntimeError):
            self.consume(consumer)
        with self.assertRaises(RuntimeError):
            self.consume()

    def test_changed_arguments_known_case_and_unknown_case_refuse(self):
        self.produce()
        with self.assertRaises(RuntimeError):
            self.consume(arguments=['effects', str(self.project), '--flow', 'different-synthetic-flow'])
        with self.assertRaises(RuntimeError):
            self.consume(case_ids=[self.inventory[1]])
        with self.assertRaises(RuntimeError):
            self.consume(case_ids=['unknown-synthetic-case'])
        with self.assertRaises(RuntimeError):
            self.consume(case_ids=[self.inventory[0], self.inventory[0]])

    def test_missing_package_and_result_refuse(self):
        with self.assertRaises(RuntimeError):
            self.reports()
        self.produce()
        package = self.package()
        package['reports'].clear()
        self.write_package(package)
        with self.assertRaises(RuntimeError):
            self.consume()

    def test_missing_and_changed_retained_input_refuse(self):
        self.produce()
        item = self.observation(self.package())
        sha = item['binding']['inputs']['project/src/protocol_unit_fixture.es']
        retained = self.output / 'inputs' / sha
        retained.write_bytes(b'SYNTHETIC tampered retained bytes\n')
        with self.assertRaises(RuntimeError):
            self.consume()
        retained.unlink()
        with self.assertRaises(RuntimeError):
            self.consume()

    def test_tampered_stdout_exit_and_cgroup_hashes_refuse(self):
        self.produce()
        original = self.package()
        for field in ('stdout_base64', 'exit', 'memory_before'):
            with self.subTest(field=field):
                package = deepcopy(original)
                observation = self.observation(package)['observation']
                if field == 'stdout_base64':
                    observation[field] = base64.b64encode(b'SYNTHETIC tampered output').decode()
                elif field == 'exit':
                    observation[field] = 9
                else:
                    observation[field]['memory.max'] = str(9 * transport.GIB) + '\n'
                self.write_package(package)
                with self.assertRaises(RuntimeError):
                    self.consume()

    def test_invalid_or_changed_reported_cgroup_refuses_even_with_updated_hash(self):
        self.produce()
        original = self.package()
        for kind in ('over-limit', 'changed-limit', 'missing-peak', 'missing-events'):
            with self.subTest(kind=kind):
                package = deepcopy(original)
                item = self.observation(package)
                observation = item['observation']
                if kind == 'over-limit':
                    for phase in ('memory_before', 'memory_after'):
                        observation[phase]['memory.max'] = str(9 * transport.GIB) + '\n'
                elif kind == 'changed-limit':
                    observation['memory_after']['memory.max'] = str(4 * transport.GIB) + '\n'
                elif kind == 'missing-peak':
                    del observation['memory_before']['memory.peak']
                else:
                    observation['memory_after']['memory.events'] = 'max 0\n'
                item['observation_sha256'] = transport.fingerprint(observation)
                self.write_package(package)
                with self.assertRaises(RuntimeError):
                    self.consume()

    def test_producer_and_consumer_memory_boundaries(self):
        self.limit(9)
        producer = self.reports(producing=True)
        with patch.object(transport.subprocess, 'run') as invocation:
            with self.assertRaises(RuntimeError):
                producer.run(self.arguments, project=self.project, case_ids=[self.inventory[0]])
            invocation.assert_not_called()
        self.limit(8)
        self.produce()
        self.limit(8)
        with self.assertRaises(RuntimeError):
            self.consume()
        self.limit(4)
        self.assertEqual(self.consume().stdout, SYNTHETIC_STDOUT)

    def test_producer_cannot_dispatch_runtime(self):
        producer = self.reports(producing=True)
        with patch.object(transport.subprocess, 'run') as invocation:
            with self.assertRaises(RuntimeError):
                producer.run(['run', str(self.project)], project=self.project,
                             case_ids=[self.inventory[0]])
            with self.assertRaises(RuntimeError):
                producer.require_runtime_limit()
            invocation.assert_not_called()

    def test_default_passthrough_preserves_arguments_and_subprocess_options(self):
        reports = transport.StaticReports(ROOT, self.cli, Path(__file__),
                                          'synthetic-default-unit', [])
        arguments = ['run', str(self.project), '--args', 'synthetic-protocol-only']
        expected = subprocess.CompletedProcess([str(self.cli), *arguments], 0,
                                               SYNTHETIC_STDOUT, SYNTHETIC_STDERR)
        with patch.object(transport.subprocess, 'run', return_value=expected) as invocation:
            result = reports.run(arguments, project=self.project, case_ids=[],
                                 timeout=11, text=False, check=True)
            invocation.assert_called_once_with([str(self.cli), *arguments], capture_output=True,
                                               text=False, timeout=11, check=True)
        self.assertIs(result, expected)
        self.assertFalse(self.output.exists())

    def test_source_addition_and_product_mutation_after_report_refuse(self):
        self.produce()
        addition = self.project / 'src/additional_synthetic_unit.es'
        addition.write_text('// SYNTHETIC added source; never compiled\n')
        with self.assertRaises(RuntimeError):
            self.consume()
        addition.unlink()
        self.product_copy.write_bytes(self.product_copy.read_bytes() + b'\n// SYNTHETIC mutation\n')
        with self.assertRaises(RuntimeError):
            self.consume()

    def test_source_addition_during_production_is_retained_and_refused(self):
        def changed_inputs(command, **unused):
            (self.project / 'src/added_during_synthetic_unit.es').write_text('// SYNTHETIC addition\n')
            return self.synthetic_completed(command)
        with self.assertRaises(RuntimeError):
            self.produce(changed_inputs)
        item = self.observation(self.package())
        self.assertNotEqual(item['binding']['inputs'], item['observation']['inputs_after'])
        self.limit(4)
        with self.assertRaises(RuntimeError):
            self.consume()

    def test_product_mutation_during_production_is_retained_and_refused(self):
        def changed_inputs(command, **unused):
            self.product_copy.write_bytes(b'// SYNTHETIC changed product copy\n')
            return self.synthetic_completed(command)
        with self.assertRaises(RuntimeError):
            self.produce(changed_inputs)
        observation = self.observation(self.package())['observation']
        self.assertIn('incomplete or changed product closure', observation['error'])

    def test_cli_mutation_during_production_is_retained_and_refused(self):
        def changed_cli(command, **unused):
            self.cli.write_bytes(b'SYNTHETIC CLI changed during mocked call\n')
            return self.synthetic_completed(command)
        with self.assertRaises(RuntimeError):
            self.produce(changed_cli)
        observation = self.observation(self.package())['observation']
        self.assertIn('CLI changed', observation['error'])

    def test_timeout_retains_partial_streams_and_failed_observation(self):
        producer = self.reports(producing=True)
        error = subprocess.TimeoutExpired([str(self.cli), *self.arguments], 7,
                                          output=SYNTHETIC_STDOUT, stderr=SYNTHETIC_STDERR)
        with patch.object(transport.subprocess, 'run', side_effect=error):
            with self.assertRaises(subprocess.TimeoutExpired):
                producer.run(self.arguments, project=self.project,
                             case_ids=[self.inventory[0]], timeout=7, text=False)
        observation = self.observation(self.package())['observation']
        self.assertIsNone(observation['exit'])
        self.assertIn('TimeoutExpired', observation['error'])
        self.assertEqual(base64.b64decode(observation['stdout_base64']), SYNTHETIC_STDOUT)
        self.assertEqual(base64.b64decode(observation['stderr_base64']), SYNTHETIC_STDERR)
        self.limit(4)
        with self.assertRaises(RuntimeError):
            self.consume()

    def test_nonzero_static_exit_remains_available_to_original_oracle(self):
        self.produce(code=1)
        result = self.consume()
        self.assertEqual(result.returncode, 1)
        self.assertEqual(result.stdout, SYNTHETIC_STDOUT)
        with self.assertRaises(subprocess.CalledProcessError):
            self.consume(check=True)

    def test_outer_drivers_reject_invalid_inherited_transport_before_cli_imports(self):
        selected = str(self.directory / 'synthetic-selected-base')
        changed = str(self.directory / 'synthetic-changed-base')
        out_key, in_key = 'NOMO_STATIC_REPORT_OUT', 'NOMO_STATIC_REPORT_IN'
        explicit = 'outer driver requires an explicit static transport option; inherited mode is not a pass'
        conflict = 'conflicting inherited static transport mode'
        changed_base = 'changed inherited static report directory'
        cases = [
            ('inherited-out-without-flag', [], {out_key: selected}, explicit),
            ('inherited-in-without-flag', [], {in_key: selected}, explicit),
            ('opposite-in-against-out', ['--static-report-out', selected], {in_key: selected}, conflict),
            ('opposite-out-against-in', ['--static-report-in', selected], {out_key: selected}, conflict),
            ('changed-out-base', ['--static-report-out', selected], {out_key: changed}, changed_base),
            ('changed-in-base', ['--static-report-in', selected], {in_key: changed}, changed_base),
            ('both-keys-without-flag', [], {out_key: selected, in_key: selected}, explicit),
            ('both-keys-with-flag', ['--static-report-out', selected],
             {out_key: selected, in_key: selected}, conflict),
        ]
        executable = Path(sys.executable).resolve()
        self.assertTrue(executable.is_absolute())
        environment = dict(os.environ, PATH='')
        for key in (out_key, in_key, 'NOMO_TEST_EVIDENCE'):
            environment.pop(key, None)
        for script in ('session-model-regressions.py', 'session-continue-regressions.py'):
            for name, arguments, inherited, diagnostic in cases:
                with self.subTest(script=script, synthetic_rejection=name):
                    result = subprocess.run([str(executable), '-B', str(ROOT / 'scripts' / script), *arguments],
                                            cwd=ROOT, env=dict(environment, **inherited),
                                            capture_output=True, timeout=10)
                    self.assertEqual(result.returncode, 2, result.stderr)
                    self.assertEqual(result.stdout, b'')
                    self.assertIn(('error: ' + diagnostic).encode(), result.stderr)
                    self.assertNotIn(b'Traceback', result.stderr)

    def test_real_validator_entry_preserves_all_cases_with_distinct_ordinal_transport_ids(self):
        """LOCAL SYNTHETIC observer control flow; no Etas or product pass."""
        import session_state_probe as state

        original_cases = state.cases()
        names = [case[0] for case in original_cases]
        self.assertEqual(len(original_cases), 152)
        self.assertEqual(len(set(names)), 151)
        self.assertEqual(names[101:103], ['event_metadata_name', 'event_metadata_name'])
        expected_ids = [f'case:{ordinal:03d}:{name}' for ordinal, name in enumerate(names)]
        self.assertNotEqual(expected_ids[101], expected_ids[102])
        # Hashes retained from the original TL baseline's real cases()/fixture()
        # bytes. These pin both distinct oracles and their original 4/12 batches.
        for begin, end, expected_sha256 in [
                (101, 102, '1412c92c3335c649aafeef92494f7426ad322ff4100666da6b275f7835c94f94'),
                (102, 103, '62a57941f51206a700ddc8b46a97a6a7b9c8895bba5f9f3e9c16ac8513825dfc'),
                (100, 104, '4c88f004729241ac39d1fe41277d3ef5b3225d0ffb06bd775f13cfac5d61ab9f'),
                (96, 108, 'f3d71fff175bc75f6c0fcd4b650c52750f43844af0fa192d9e5ac9984fe13441')]:
            self.assertEqual(hashlib.sha256(state.fixture(original_cases[begin:end]).encode()).hexdigest(),
                             expected_sha256)
        fields = ['credential', 'approval_handle', 'provider_private_payload',
                  'raw_checkpoint', 'backend_version']
        phases, calls = {}, {'producer': [], 'consumer': []}
        phase = 'producer'

        def synthetic_observer_call(command, **options):
            argv = list(map(str, command))
            self.assertIn(argv[0], (str(self.cli), 'etas'))
            action = argv[1]
            calls[phase].append(action)
            if action in ('check', 'effects'):
                self.assertEqual(phase, 'producer', 'consumer must not execute static CLI commands')
                if action == 'effects':
                    code, stdout, stderr = 0, b'requested actions: []\n', b''
                elif '--all' in argv:
                    code, stdout, stderr = 0, b'', b''
                else:
                    code, stdout, stderr = 1, b'', b'type::Mismatch SYNTHETIC protocol-unit refusal\n'
            else:
                self.assertEqual((phase, action), ('consumer', 'run'),
                                 'static producer must not execute runtime commands')
                source = Path(argv[2]) / 'src/nomo/session_fixture.es'
                indexes = re.findall(r'^flow case_(\d+)\(\) -> bool', source.read_text(), re.MULTILINE)
                self.assertEqual(indexes, ['0', '1', '2', '3'])
                code = 0
                stdout = ''.join('PASS ' + index + '\n' for index in indexes).encode()
                stderr = b''
            if options.get('text'):
                stdout, stderr = stdout.decode(), stderr.decode()
            return subprocess.CompletedProcess(command, code, stdout, stderr)

        def synthetic_memory_path(*parts):
            path = Path(*parts)
            return self.cgroup / path.name if path.parent == Path('/sys/fs/cgroup') else path

        for phase, flag, gib in [('producer', '--static-report-out', 8),
                                 ('consumer', '--static-report-in', 4)]:
            self.limit(gib)
            previous = set(self.directory.glob('session-state-full-root-*'))
            captured = io.StringIO()
            with patch.object(state, 'verify_cli', return_value=self.cli), \
                    patch.object(state, 'Path', side_effect=synthetic_memory_path), \
                    patch.object(state.subprocess, 'run', side_effect=synthetic_observer_call), \
                    patch.dict('os.environ', {'NOMO_TEST_EVIDENCE': str(self.directory)}), \
                    patch.object(sys, 'argv', [str(Path(state.__file__)), '--batch-size', '4', flag,
                                               str(self.output)]), redirect_stdout(captured):
                state.main()
            created = set(self.directory.glob('session-state-full-root-*')) - previous
            self.assertEqual(len(created), 1)
            project = created.pop()
            phases[phase] = json.loads((project / 'results.json').read_text())
            observed = phases[phase]
            self.assertEqual(observed['cases'], names)
            self.assertEqual(observed['checked_cases'], names)
            self.assertEqual(observed['type_refused_fields'], fields)
            self.assertEqual(observed['product_file_count'], 36)
            self.assertEqual(observed['transport_cases'], [
                {'ordinal': ordinal, 'id': identity, 'name': names[ordinal]}
                for ordinal, identity in enumerate(expected_ids)])
            self.assertTrue(all(item['memory_before']['memory.max'].strip() == str(gib * transport.GIB)
                                for item in observed['commands']))
        package = self.package()
        self.assertEqual(package['inventory'], expected_ids + ['excluded_field_' + field for field in fields])
        self.assertEqual(len(package['inventory']), 157)
        self.assertEqual(len(set(package['inventory'])), 157)
        self.assertEqual(len(package['reports']), 44)
        bound_batch = [item for item in package['reports'].values()
                       if expected_ids[101] in item['binding']['case_ids']]
        self.assertEqual(len(bound_batch), 1)
        self.assertEqual(bound_batch[0]['binding']['case_ids'], expected_ids[100:104])
        self.assertEqual(calls['producer'].count('check'), 43)
        self.assertEqual(calls['producer'].count('effects'), 1)
        self.assertNotIn('run', calls['producer'])
        self.assertEqual(calls['consumer'], ['run'] * 38)
        self.assertEqual(phases['producer']['passed_cases'], [])
        self.assertEqual(phases['producer']['passed_excluded_fields'], [])
        self.assertEqual(phases['producer']['runtime_status'], 'not_run_static_producer')
        self.assertEqual(phases['consumer']['passed_cases'], names)
        self.assertEqual(phases['consumer']['passed_excluded_fields'], fields)
        self.assertEqual(phases['consumer']['excluded_field_runtime_non_leak'],
                         {field: 'passed_against_last_actual_runtime' for field in fields})
        self.assertEqual(phases['consumer']['runtime_status'], 'passed')
        # Deliberately change only this synthetic report's effects output and
        # update its protocol hash. The real observer's original oracle must
        # still refuse it before any runtime dispatch.
        effects = [item for item in package['reports'].values()
                   if item['binding']['command'][1] == 'effects']
        self.assertEqual(len(effects), 1)
        wrong_effects = b'requested actions: [Console.stdout_write]\n'
        effects[0]['observation']['stdout_base64'] = base64.b64encode(wrong_effects).decode()
        effects[0]['observation_sha256'] = transport.fingerprint(effects[0]['observation'])
        self.write_package(package)
        phase = 'oracle-recheck'
        calls[phase] = []
        previous = set(self.directory.glob('session-state-full-root-*'))
        with patch.object(state, 'verify_cli', return_value=self.cli), \
                patch.object(state, 'Path', side_effect=synthetic_memory_path), \
                patch.object(state.subprocess, 'run', side_effect=synthetic_observer_call), \
                patch.dict('os.environ', {'NOMO_TEST_EVIDENCE': str(self.directory)}), \
                patch.object(sys, 'argv', [str(Path(state.__file__)), '--batch-size', '4',
                                           '--static-report-in', str(self.output)]), \
                redirect_stdout(io.StringIO()):
            with self.assertRaisesRegex(AssertionError, re.escape(wrong_effects.decode().strip())):
                state.main()
        self.assertEqual(calls[phase], [])
        created = set(self.directory.glob('session-state-full-root-*')) - previous
        self.assertEqual(len(created), 1)
        rejected = json.loads((created.pop() / 'results.json').read_text())
        self.assertEqual(rejected['status'], 'failed')
        self.assertEqual(rejected['passed_cases'], [])
        self.assertEqual([item['command'][1] for item in rejected['commands']], ['check', 'effects'])


if __name__ == '__main__':
    print('LOCAL SYNTHETIC PROTOCOL UNIT OBSERVATIONS; NOT ETAS OR PRODUCT PASSES', flush=True)
    unittest.main(verbosity=2)
