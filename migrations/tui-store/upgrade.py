"""Migrate nominal TUI records with the official typed reader and writer."""
from pathlib import Path
import fcntl
import os
import shutil
import sqlite3
import subprocess
import tempfile

STATE = Path('/native-state/conversations.sqlite3')
HERE = Path(__file__).resolve().parent
REGIONS = {
    'nomo-tui-drafts-v1': 'Drafts',
    'nomo-tui-model-transfer-v2': 'Routes',
    'nomo-model-submission-v1': 'Sends',
}


def pending():
    if not STATE.is_file():
        return False
    with sqlite3.connect(STATE.as_uri() + '?mode=ro', uri=True) as db:
        if not db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='memory_entries'").fetchone():
            return False
        import json
        for region, store in REGIONS.items():
            path = json.dumps([store], separators=(',', ':'))
            if db.execute("""
                SELECT 1 FROM memory_entries old WHERE old.region=? AND NOT EXISTS (
                    SELECT 1 FROM memory_entries done
                    WHERE done.region='nomo-tui-store-upgrade-v1' AND done.path=? AND done.key_json=old.key_json
                ) LIMIT 1""", (region, path)).fetchone():
                return True
    return False


def main():
    if not pending():
        return
    with (STATE.parent / '.tui-upgrade.lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        if not pending():
            return
        with tempfile.TemporaryDirectory(prefix='nomo-tui-upgrade-') as name:
            package = Path(name)
            shutil.copytree(HERE.parents[1] / 'src', package / 'src')
            shutil.copy(HERE / 'etas.toml', package)
            for filename, destination in {
                'controller.es': 'nomo/adapters/tui/controller.es',
                'workspace.es': 'nomo/adapters/tui/workspace.es',
                'reader.es': 'nomo/adapters/storage/tui.es',
            }.items():
                shutil.copy(HERE / filename, package / 'src' / destination)
            subprocess.run(['/home/nomo/.cargo/etas-0430-abc0191-release/install/bin/etas', '--no-config', 'run', package,
                            '--flow', 'migrate', '--profile', 'upgrade', '--allow-effects'],
                           cwd=package, env={'HOME': name, 'PATH': os.defpath}, check=True)
        if pending():
            raise RuntimeError('TUI upgrade did not complete. Original records are retained.')


if __name__ == '__main__':
    os.umask(0o077)
    main()
