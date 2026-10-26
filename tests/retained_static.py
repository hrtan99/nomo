#!/usr/bin/env python3
"""Test-only transport of genuine, input-bound check/effects observations.

This never dispatches an application run. Callers retain their original oracles;
consumers must still run those assertions and the actual runtime at 4 GiB.
"""
import argparse
import base64
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import time

GIB = 1024 ** 3
VERSION = 1
CGROUP = Path('/sys/fs/cgroup')
PIN_FILES = ['etas.lock', 'tests/normal_graph_identity.py',
             'scripts/etas-0013-cli-bootstrap.py',
             *(f'patches/etas-0013/{name}.Cargo.lock' for name in
               ('core', 'frontend', 'interpreter', 'cli'))]


def digest(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def fingerprint(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(',', ':')).encode()).hexdigest()


def require(condition, message):
    if not condition:
        raise RuntimeError('retained static report: ' + message)


def memory():
    return {name: (CGROUP / name).read_text() for name in
            ('memory.max', 'memory.events', 'memory.peak')}


def static_limit(observation):
    require(set(observation) == {'memory.max', 'memory.events', 'memory.peak'}, 'missing cgroup observation')
    require(all(isinstance(value, str) for value in observation.values()), 'invalid cgroup observation')
    limit = observation['memory.max'].strip()
    require(limit.isdigit() and 0 < int(limit) <= 8 * GIB, 'static helper must be bounded at most 8 GiB')
    require(observation['memory.peak'].strip().isdigit(), 'missing measured memory peak')
    events = dict(line.split() for line in observation['memory.events'].splitlines())
    require({'max', 'oom', 'oom_kill'} <= events.keys() and all(value.isdigit() for value in events.values()),
            'missing measured memory events')


class StaticReports:
    def __init__(self, root, cli, observer, label, inventory, produce=None, consume=None,
                 profiles=(), drivers=(), host_consumer=False, verified_cli_sha256=None):
        require(not (produce and consume), 'producer and consumer are mutually exclusive')
        self.root, self.cli = Path(root).resolve(), Path(cli)
        self.observer = Path(observer)
        self.label, self.inventory = label, list(inventory)
        self.producing, self.consuming = produce is not None, consume is not None
        self.host_consumer = host_consumer
        self.profiles, self.drivers = list(profiles), list(drivers)
        self.directory = Path(produce or consume) if self.producing or self.consuming else None
        if self.directory is None:
            return
        require(self.inventory and len(set(self.inventory)) == len(self.inventory) and
                all(isinstance(case, str) and case for case in self.inventory), 'invalid original case inventory')
        require(os.environ.get('NOMO_NORMAL_GRAPH', 'etas0013') == 'etas0013', 'wrong normal graph')
        require(not host_consumer or self.consuming, 'host exemption is data-only consumption')
        if host_consumer:
            require(isinstance(verified_cli_sha256, str) and re.fullmatch('[0-9a-f]{64}', verified_cli_sha256),
                    'host consumer needs independently verified normal CLI hash')
            self.cli_hash = verified_cli_sha256
        else:
            self.cli_hash = digest(self.cli)
        if self.producing:
            self.directory.mkdir(parents=True, exist_ok=True)
        self.path = self.directory / 'results.json'
        if self.path.exists():
            self.package = json.loads(self.path.read_text())
            require(set(self.package) == {'version', 'label', 'inventory', 'reports'} and
                    self.package['version'] == VERSION and self.package['label'] == label and
                    self.package['inventory'] == self.inventory and isinstance(self.package['reports'], dict),
                    'unknown package or changed original inventory')
        else:
            require(self.producing, 'missing producer package')
            require(not any(self.directory.iterdir()), 'refuse foreign output directory')
            self.package = dict(version=VERSION, label=label, inventory=self.inventory, reports={})

    def require_runtime_limit(self):
        require(not self.producing, 'static producer cannot dispatch application runtime')
        if self.consuming and not self.host_consumer:
            require((CGROUP / 'memory.max').read_text().strip() == str(4 * GIB),
                    'actual runtime consumer must use exactly 4 GiB')

    def _inputs(self, project):
        product = sorted((self.root / 'src').rglob('*.es'))
        require(product, 'empty product root')
        for source in product:
            target = project / source.relative_to(self.root)
            require(target.is_file() and digest(target) == digest(source), 'incomplete or changed product closure')
        paths = {'root/' + str(path.relative_to(self.root)): path for path in product}
        names = ['etas.toml', *PIN_FILES, *self.profiles, *self.drivers]
        observer = self.observer if self.observer.is_absolute() else self.root / self.observer
        names.append(str(observer.relative_to(self.root)))
        names.append(str(Path(__file__).resolve().relative_to(self.root)))
        for name in names:
            path = self.root / name
            require(path.is_file() and path.resolve().is_relative_to(self.root), 'missing or external input: ' + name)
            paths['root/' + name] = path
        for path in [*sorted((project / 'src').rglob('*.es')), project / 'etas.toml', project / 'etas.lock']:
            require(path.is_file() and path.resolve().is_relative_to(project), 'missing or external project input')
            paths['project/' + str(path.relative_to(project))] = path
        return paths

    @staticmethod
    def _arguments(args, project):
        aliases = [str(project)]
        # The ordinary demo's fixed in-container argument has a host-side alias.
        if project.name == 'workspace' or (project / 'compose.yaml').is_file():
            aliases.append('/workspace')
        return [next(('$PROJECT' + value[len(alias):] for alias in aliases
                      if value == alias or value.startswith(alias + '/')), value) for value in args]

    def _binding(self, args, project, case_ids, paths):
        require(case_ids and len(set(case_ids)) == len(case_ids) and set(case_ids) <= set(self.inventory),
                'unknown, missing or duplicate case identity')
        if not self.host_consumer:
            require(digest(self.cli) == self.cli_hash, 'normal CLI changed after verification')
        return dict(label=self.label, inventory=self.inventory, case_ids=list(case_ids),
                    command=['$CLI', *self._arguments(args, project)], cli_sha256=self.cli_hash,
                    normal_graph='etas0013', profiles=self.profiles, drivers=self.drivers,
                    inputs={name: digest(path) for name, path in sorted(paths.items())})

    def _retain(self, paths, binding):
        for name, path in paths.items():
            sha = binding['inputs'][name]
            target = self.directory / 'inputs' / sha
            target.parent.mkdir(exist_ok=True)
            if not target.exists():
                target.write_bytes(path.read_bytes())
            require(digest(target) == sha, 'retained bytes drift')

    def _save(self):
        temporary = self.directory / 'results.json.pending'
        temporary.write_text(json.dumps(self.package, indent=2, sort_keys=True) + '\n')
        temporary.replace(self.path)

    def _verified(self, key, binding):
        require(key in self.package['reports'], 'missing exact command/input observation')
        item = self.package['reports'][key]
        require(set(item) == {'binding', 'observation', 'observation_sha256'} and item['binding'] == binding and
                fingerprint(binding) == key, 'changed command/input association')
        observation = item['observation']
        require(fingerprint(observation) == item['observation_sha256'], 'changed actual result bytes')
        for sha in binding['inputs'].values():
            path = self.directory / 'inputs' / sha
            require(path.is_file() and digest(path) == sha, 'missing or changed retained input bytes')
        require(set(observation) == {'command', 'project', 'exit', 'stdout_base64', 'stderr_base64', 'elapsed_seconds',
                                     'memory_before', 'memory_after', 'inputs_after', 'error'}, 'unknown result fields')
        require(observation['error'] is None and type(observation['exit']) is int and observation['exit'] >= 0 and
                observation['inputs_after'] == binding['inputs'], 'failed or changed producer observation')
        command = observation['command']
        require(isinstance(command, list) and command[0] == str(self.cli) and
                command[1] in ('check', 'effects'), 'producer dispatched an unknown command')
        # Original absolute producer paths are retained; their semantic arguments
        # must equal the current binding after normalizing its one project root.
        producer_project = observation['project']
        require(isinstance(producer_project, str) and Path(producer_project).is_absolute() and
                ['$CLI', *self._arguments(command[1:], Path(producer_project))] ==
                binding['command'], 'producer arguments do not match consumed arguments')
        for name in ('memory_before', 'memory_after'):
            static_limit(observation[name])
        require(observation['memory_before']['memory.max'] == observation['memory_after']['memory.max'],
                'producer memory ceiling changed')
        events = [dict(line.split() for line in observation[name]['memory.events'].splitlines())
                  for name in ('memory_before', 'memory_after')]
        require(all(int(events[1][name]) == int(events[0][name]) for name in ('oom', 'oom_kill')),
                'producer observation incurred an OOM event')
        require(type(observation['elapsed_seconds']) in (int, float) and observation['elapsed_seconds'] >= 0,
                'invalid elapsed observation')
        return observation

    def run(self, args, project, case_ids, timeout=60, text=True, check=False):
        command = [str(self.cli), *map(str, args)]
        if self.directory is None:
            return subprocess.run(command, capture_output=True, text=text, timeout=timeout, check=check)
        require(args and args[0] in ('check', 'effects'), 'transport accepts only check/effects, never run')
        project = Path(project).resolve()
        paths = self._inputs(project)
        binding = self._binding(list(map(str, args)), project, case_ids, paths)
        key = fingerprint(binding)
        if self.producing:
            before = memory()
            static_limit(before)
            if key not in self.package['reports']:
                self._retain(paths, binding)
                started = time.monotonic()
                observation = dict(command=command, project=str(project), exit=None, stdout_base64='', stderr_base64='',
                                   elapsed_seconds=0, memory_before=before, memory_after=before,
                                   inputs_after={}, error=None)
                try:
                    completed = subprocess.run(command, capture_output=True, timeout=timeout)
                    observation.update(exit=completed.returncode,
                                       stdout_base64=base64.b64encode(completed.stdout).decode(),
                                       stderr_base64=base64.b64encode(completed.stderr).decode())
                except BaseException as error:
                    observation['error'] = repr(error)
                    if isinstance(error, subprocess.TimeoutExpired):
                        observation.update(stdout_base64=base64.b64encode(error.stdout or b'').decode(),
                                           stderr_base64=base64.b64encode(error.stderr or b'').decode())
                    raise
                finally:
                    observation.update(elapsed_seconds=time.monotonic() - started, memory_after=memory())
                    try:
                        observation['inputs_after'] = {name: digest(path) for name, path in self._inputs(project).items()}
                        require(digest(self.cli) == self.cli_hash, 'producer CLI changed during observation')
                    except BaseException as error:
                        observation['error'] = observation['error'] or repr(error)
                    self.package['reports'][key] = dict(binding=binding, observation=observation,
                                                       observation_sha256=fingerprint(observation))
                    self._save()
        else:
            self.require_runtime_limit()
        observation = self._verified(key, binding)
        streams = [base64.b64decode(observation[name], validate=True) for name in ('stdout_base64', 'stderr_base64')]
        if text:
            streams = [value.decode().replace('\r\n', '\n').replace('\r', '\n') for value in streams]
        completed = subprocess.CompletedProcess(command, observation['exit'], *streams)
        if check:
            completed.check_returncode()
        return completed


def reports_from_env(root, observer, label, inventory, profiles=(), drivers=()):
    produce, consume = os.environ.get('NOMO_STATIC_REPORT_OUT'), os.environ.get('NOMO_STATIC_REPORT_IN')
    if produce or consume:
        from normal_graph_identity import verify_cli
        cli = verify_cli()
    else:
        cli = Path('etas')
    return StaticReports(root, cli, observer, label, inventory,
                         produce=Path(produce) / label if produce else None,
                         consume=Path(consume) / label if consume else None,
                         profiles=profiles, drivers=drivers)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('mode', choices=('produce', 'env'))
    parser.add_argument('--root', required=True, type=Path)
    parser.add_argument('--project', type=Path)
    parser.add_argument('--observer', required=True, type=Path)
    parser.add_argument('--label', required=True)
    parser.add_argument('--output', type=Path)
    parser.add_argument('--inventory', action='append', default=[])
    parser.add_argument('--case', action='append', required=True)
    parser.add_argument('--profile', action='append', default=[])
    parser.add_argument('--driver', action='append', default=[])
    parser.add_argument('--timeout', type=int, default=60)
    # Parse the original Etas argument vector separately at its separator.
    import sys
    if '--help' in sys.argv or '-h' in sys.argv:
        parser.parse_args(sys.argv[1:])
    require('--' in sys.argv, 'CLI requires -- before original Etas arguments')
    split = sys.argv.index('--')
    options = parser.parse_args(sys.argv[1:split])
    args = sys.argv[split + 1:]
    if options.mode == 'env':
        require(options.label == 'foundation-shell', 'unknown shell observer inventory')
        reports = reports_from_env(options.root, options.observer, options.label,
                                   ['shell-check', 'shell-check-all', 'shell-effects'],
                                   profiles=options.profile, drivers=options.driver)
    else:
        require(options.output is not None and options.inventory, 'producer needs output and original inventory')
        from normal_graph_identity import verify_cli
        reports = StaticReports(options.root, verify_cli(), options.observer, options.label, options.inventory,
                                produce=options.output, profiles=options.profile, drivers=options.driver)
    result = reports.run(args, project=options.project or options.root, case_ids=options.case,
                         timeout=options.timeout, text=False)
    sys.stdout.buffer.write(result.stdout)
    sys.stderr.buffer.write(result.stderr)
    raise SystemExit(result.returncode)


if __name__ == '__main__':
    main()
