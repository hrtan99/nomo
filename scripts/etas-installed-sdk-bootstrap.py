#!/usr/bin/env python3
"""Build and verify an installed official SDK selected by its pinned configuration."""
from pathlib import Path
import hashlib
import importlib.util
import json
import shutil
import subprocess
import sys
import time
REPO = Path(__file__).resolve().parent.parent
LABEL, mode = sys.argv[1:]
CONFIG = json.loads((REPO / ('config/etas-' + LABEL + '-official.json')).read_text())
ROOT = Path('/home/nomo/.cargo') / CONFIG['cache_root']
SOURCE = ROOT / 'src/cli'
TARGET = Path('/home/nomo/.cargo') / CONFIG['build_target']
PREFIX = ROOT / 'install'
PINS = {key: {field: value[field] for field in ('repository', 'revision', 'tree')} for key, value in CONFIG['repositories'].items()}

def digest(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()

def read(argv, cwd=None):
    return subprocess.check_output(argv, cwd=cwd, text=True).strip()

def run(argv, cwd=None):
    print('RUN ' + ' '.join(map(str, argv)), flush=True)
    subprocess.run(argv, cwd=cwd, check=True)

def graph():
    assert digest(SOURCE / 'Cargo.lock') == CONFIG['cargo_lock_sha256']
    assert read(['git', 'rev-parse', 'HEAD'], SOURCE) == PINS['cli']['revision']
    assert read(['git', 'rev-parse', 'HEAD^{tree}'], SOURCE) == PINS['cli']['tree']
    assert not read(['git', 'status', '--porcelain', '--untracked-files=no'], SOURCE)
    metadata = json.loads(read(['cargo', 'metadata', '--offline', '--locked', '--format-version', '1'], SOURCE))
    observed = {}
    for p in metadata['packages']:
        if not p['name'].startswith('etas_'):
            continue
        if p['source'] is None:
            assert Path(p['manifest_path']).is_relative_to(SOURCE), p['name']
        else:
            matches = [(k, v) for k, v in PINS.items() if p['source'] == f"git+https://github.com/etas-project/{v['repository']}.git?rev={v['revision']}#{v['revision']}"]
            assert len(matches) == 1, (p['name'], p['source'])
            key, pin = matches[0]
            checkout = Path(p['manifest_path']).parents[2]
            assert read(['git', 'rev-parse', 'HEAD^{tree}'], checkout) == pin['tree']
            observed[key] = pin['revision']
    assert set(observed) == {'core', 'frontend', 'interpreter'}, observed
    return metadata

def verify():
    receipt = json.loads((ROOT / 'binary.json').read_text())
    assert receipt['source']['pins'] == PINS
    assert digest(PREFIX / 'bin/etas') == receipt['sha256']
    if CONFIG.get('verified_seed_binary_sha256'):
        assert receipt['sha256'] == CONFIG['verified_seed_binary_sha256']
    assert read([PREFIX / 'bin/etas', '--version']) == 'etas ' + CONFIG['version']
    manifest, = PREFIX.glob('lib/etas/*/std/manifest.json')
    assert digest(manifest) == receipt['manifest_sha256']
    graph()
    print('PASS official Etas ' + CONFIG['version'] + ' / std ' + receipt['sdk_manifest']['version'], flush=True)
assert mode in ('prepare', 'build', 'verify'), 'use prepare, build or verify'
if mode == 'verify' or (ROOT / 'binary.json').exists():
    verify()
    sys.exit(0)
ROOT.mkdir(parents=True, exist_ok=True)
if mode == 'prepare':
    if (ROOT / 'source.json').exists():
        graph()
        print('PASS prepared official graph')
        sys.exit(0)
    assert not SOURCE.exists(), 'isolated source already exists'
    SOURCE.mkdir(parents=True)
    run(['git', 'init', '-q'], SOURCE)
    run(['git', 'remote', 'add', 'origin', 'https://github.com/etas-project/etas.git'], SOURCE)
    run(['git', 'fetch', '--depth', '1', 'origin', PINS['cli']['revision']], SOURCE)
    run(['git', 'checkout', '--detach', 'FETCH_HEAD'], SOURCE)
    with (ROOT / 'metadata-download.json').open('w') as out:
        subprocess.run(['cargo', 'metadata', '--locked', '--format-version', '1'], cwd=SOURCE, stdout=out, check=True)
    meta = graph()
    (ROOT / 'metadata.json').write_text(json.dumps(meta))
    spec = importlib.util.spec_from_file_location('common', '/workspace/scripts/etas-official-cli-common.py')
    common = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(common)
    common.LOCK = SOURCE / 'Cargo.lock'
    common.registry_guard()
    receipt = {'pins': PINS, 'lock_sha256': digest(SOURCE / 'Cargo.lock'), 'rustc': read(['rustc', '-vV']), 'cargo': read(['cargo', '-V']), 'source_overrides': [], 'profile': 'release'}
    (ROOT / 'source.json').write_text(json.dumps(receipt, indent=2) + '\n')
    print('PREPARED ' + json.dumps(receipt), flush=True)
elif mode == 'build':
    graph()
    assert not PREFIX.exists(), 'refuse installed SDK replacement'
    t = time.monotonic()
    run(['cargo', 'build', '--offline', '--locked', '--release', '--package', 'etas_cli', '--bin', 'etas'], SOURCE)
    seconds = time.monotonic() - t
    graph()
    binary = TARGET / 'release/etas'
    if CONFIG.get('verified_seed_binary_sha256'):
        assert digest(binary) == CONFIG['verified_seed_binary_sha256'], 'built binary differs from qualified SDK'
    assert read([binary, '--version']) == 'etas ' + CONFIG['version']
    (PREFIX / 'bin').mkdir(parents=True)
    shutil.copy2(binary, PREFIX / 'bin/etas')
    run([str(PREFIX / 'bin/etas'), 'std', 'install', '--prefix', str(PREFIX)], SOURCE)
    manifest, = PREFIX.glob('lib/etas/*/std/manifest.json')
    receipt = {'path': str(PREFIX / 'bin/etas'), 'sha256': digest(PREFIX / 'bin/etas'), 'version': read([PREFIX / 'bin/etas', '--version']), 'seconds': seconds, 'sdk_manifest': json.loads(manifest.read_text()), 'manifest_sha256': digest(manifest), 'source': json.loads((ROOT / 'source.json').read_text()), 'resources': {name: (Path('/sys/fs/cgroup') / name).read_text() for name in ['memory.max', 'memory.peak', 'memory.events', 'cpu.max', 'pids.max']}}
    (ROOT / 'binary.json').write_text(json.dumps(receipt, indent=2) + '\n')
    print('INSTALLED ' + json.dumps({k: v for k, v in receipt.items() if k not in ['sdk_manifest', 'source']}), flush=True)
