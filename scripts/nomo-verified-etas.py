#!/usr/bin/env python3
"""Start the selected official CLI only after checking its locked identity."""
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys

CLI = Path('/home/nomo/.cargo/bin/etas')
SPEC = Path('/workspace/config/etas-022-official.json')
LOCK = Path('/workspace/config/etas-022-official.Cargo.lock')
VERSIONS = {'latest022': '0.2.2', 'latest023': '0.2.3', 'latest024': '0.2.4', 'latest025': '0.2.5', 'latest026': '0.2.6', 'latest026v68': '0.2.6', 'latest030': '0.3.0', 'latest041': '0.4.1', 'latest0120': '0.12.0', 'latest0121': '0.12.1', 'latest0130': '0.13.0', 'latest0131': '0.13.1', 'latest0132': '0.13.2', 'latest0133': '0.13.3', 'latest0134': '0.13.4', 'latest0135': '0.13.5', 'latest0224': '0.22.4', 'latest0227': '0.22.7', 'latest0230': '0.23.0', 'latest0231': '0.23.1', 'latest0232': '0.23.2', 'latest0240': '0.24.0', 'latest0242': '0.24.2', 'latest0243': '0.24.3', 'latest0244': '0.24.4', 'latest0245': '0.24.5', 'latest0246': '0.24.6', 'latest0247': '0.24.7', 'latest0249': '0.24.9', 'latest02412': '0.24.12', 'latest02413': '0.24.13', 'latest0250': '0.25.0', 'latest0262': '0.26.2', 'latest0264': '0.26.4', 'latest0271': '0.27.1', 'latest0273': '0.27.3', 'latest0275': '0.27.5', 'latest0276': '0.27.6', 'latest0279': '0.27.9', 'latest0284': '0.28.4', 'latest0286': '0.28.6', 'latest0287': '0.28.7', 'latest02811': '0.28.11', 'latest02813': '0.28.13', 'latest02819': '0.28.19', 'latest0300': '0.30.0', 'latest0301': '0.30.1', 'latest0303': '0.30.3', 'latest0330abc': '0.33.0', 'latest0331abc': '0.33.1', 'latest0340abc': '0.34.0', 'latest0351abc': '0.35.1', 'latest0352abc': '0.35.2', 'latest0360abc': '0.36.0', 'latest0361abc': '0.36.1', 'latest0362abc': '0.36.2', 'latest0363abc': '0.36.3', 'latest0366abc': '0.36.6', 'latest0370abc': '0.37.0', 'latest0381abc': '0.38.1', 'latest0414abc': '0.41.4', 'latest0421abc': '0.42.1', 'latest0423abc': '0.42.3', 'latest0430abc': '0.43.0', 'latest0361abc080': '0.36.1', 'latest0363abc0100': '0.36.3'}


def digest(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def verify(cli, spec_path, lock_path, selected):
    try:
        spec = json.loads(spec_path.read_text())
        if selected not in VERSIONS or spec['selector'] != selected:
            return False
        if cli.is_symlink() or not cli.is_file() or digest(cli) != spec['verified_seed_binary_sha256']:
            return False
        if digest(lock_path) != spec['cargo_lock_sha256']:
            return False
        version = subprocess.run([str(cli), '--version'], stdin=subprocess.DEVNULL,
                                 stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=10)
        return version.returncode == 0 and version.stdout == ('etas ' + VERSIONS[selected] + '\n').encode() and not version.stderr
    except (OSError, ValueError, KeyError, TypeError, subprocess.TimeoutExpired):
        return False


def main():
    selected = {'026-20261103-a': 'latest026', '026-v68': 'latest026v68', '030-pr67': 'latest030', '041-20261105-a': 'latest041', '0120-20261110-a': 'latest0120', '0121-20261111-a': 'latest0121', '0130-20261111-a': 'latest0130', '0131-20261111-a': 'latest0131', '0132-20261112-a': 'latest0132', '0133-20261112-a': 'latest0133', '0134-20261112-a': 'latest0134', '0135-20261112-a': 'latest0135', '0224-20261125-a': 'latest0224', '0227-20261126-a': 'latest0227', '0230-20261126-a': 'latest0230', '0231-20261126-a': 'latest0231', '0232-20261126-a': 'latest0232', '0240-20261126-a': 'latest0240', '0242-20261127-a': 'latest0242', '0243-20261127-a': 'latest0243', '0244-20261127-a': 'latest0244', '0245-20261127-a': 'latest0245', '0246-20261127-a': 'latest0246', '0247-20261127-a': 'latest0247', '0249-20261127-a': 'latest0249', '02412-20261127-a': 'latest02412', '02413-20261127-a': 'latest02413'}.get(os.environ.get('NOMO_NORMAL_GRAPH'), os.environ.get('NOMO_NORMAL_GRAPH'))
    suffix = {'latest022': '022', 'latest023': '023', 'latest024': '024', 'latest025': '025', 'latest026': '026', 'latest026v68': '026-v68', 'latest030': '030', 'latest041': '041', 'latest0120': '0120', 'latest0121': '0121', 'latest0130': '0130', 'latest0131': '0131', 'latest0132': '0132', 'latest0133': '0133', 'latest0134': '0134', 'latest0224': '0224', 'latest0227': '0227', 'latest0230': '0230', 'latest0231': '0231', 'latest0232': '0232', 'latest0240': '0240', 'latest0242': '0242', 'latest0243': '0243', 'latest0244': '0244', 'latest0245': '0245', 'latest0246': '0246', 'latest0247': '0247', 'latest0249': '0249', 'latest02412': '02412', 'latest02413': '02413', 'latest0250': '0250', 'latest0262': '0262', 'latest0264': '0264', 'latest0271': '0271', 'latest0273': '0273', 'latest0275': '0275', 'latest0276': '0276', 'latest0279': '0279', 'latest0284': '0284', 'latest0286': '0286', 'latest0287': '0287', 'latest02811': '02811', 'latest02813': '02813', 'latest02819': '02819', 'latest0300': '0300', 'latest0301': '0301', 'latest0303': '0303', 'latest0330abc': '0330-abc', 'latest0331abc': '0331-abc', 'latest0340abc': '0340-abc', 'latest0351abc': '0351-abc', 'latest0352abc': '0352-abc', 'latest0360abc': '0360-abc', 'latest0361abc': '0361-abc', 'latest0362abc': '0362-abc', 'latest0363abc': '0363-abc', 'latest0366abc': '0366-abc', 'latest0370abc': '0370-abc', 'latest0381abc': '0381-abc', 'latest0414abc': '0414-abc', 'latest0421abc': '0421-abc', 'latest0423abc': '0423-abc', 'latest0430abc': '0430-abc'}.get(selected)
    spec = Path('/workspace/config/etas-latest-main.json') if selected == 'latest0135' else Path('/workspace/config/etas-' + suffix + '-official.json') if suffix else SPEC
    lock = Path('/workspace/config/etas-latest.Cargo.lock') if selected == 'latest0135' else Path('/workspace/config/etas-' + suffix + '-official.Cargo.lock') if suffix else LOCK
    runtime_build = {'latest0361abc080': '0361-abc080', 'latest0363abc0100': '0363-abc0100'}.get(selected)
    if runtime_build:
        spec = Path(f'/workspace/config/etas-{runtime_build}.json')
        lock = spec.with_suffix('.Cargo.lock')
    configured = json.loads(spec.read_text())
    cli = Path('/home/nomo/.cargo') / configured.get('installed_binary', 'bin/etas')
    if selected == 'latest030':
        cli = Path('/home/nomo/.cargo/etas-030-pr67/bin/etas')
    if not verify(cli, spec, lock, selected):
        print('The ETAS installation does not match the selected configuration; verify the installation.', file=sys.stderr)
        return 1
    os.execv(str(cli), [str(cli), *sys.argv[1:]])


if __name__ == '__main__':
    raise SystemExit(main())
