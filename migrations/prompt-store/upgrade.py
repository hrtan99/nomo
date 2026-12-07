"""Select the Etas reader that wrote v1. Only the typed Etas reader writes rows."""
from pathlib import Path
import fcntl
import os
import shutil
import sqlite3
import subprocess
import tempfile

STATE = Path('/native-state/conversations.sqlite3')
HERE = Path(__file__).resolve().parent
READERS = {
    '9372ef50805c03e8b2bd6a39b3ef863134afb42a5e1245f084db4d12feec7339': '0279',
    '42bd19078e93dd8dba8e2d4f72ffcca99906e9cf9eeb7a5111c9a1c9f3677e23': '0284',
}


def pending_reader():
    if not STATE.is_file():
        return None
    with sqlite3.connect(STATE.as_uri() + '?mode=ro', uri=True) as db:
        if not db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='memory_stores'").fetchone():
            return None
        source = db.execute("""
            SELECT schema_fingerprint FROM memory_stores
            WHERE region='nomo-user-prompts-v1' AND path='["Prompts"]'
            AND EXISTS (
                SELECT 1 FROM memory_entries old
                WHERE old.region='nomo-user-prompts-v1' AND old.path='["Prompts"]'
                AND NOT EXISTS (
                    SELECT 1 FROM memory_entries new
                    WHERE new.region='nomo-user-prompts-v2' AND new.path=old.path AND new.key_json=old.key_json
                )
            )""").fetchone()
    if source is None:
        return None
    if source[0] not in READERS:
        raise RuntimeError('Unknown saved prompt schema. The original conversation store is intact.')
    return Path('/home/nomo/.cargo') / ('etas-' + READERS[source[0]] + '-release/install/bin/etas')


def main():
    if pending_reader() is None:
        return
    with (STATE.parent / '.prompt-upgrade.lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        cli = pending_reader()
        if cli is None:
            return
        if not cli.is_file():
            raise RuntimeError('Saved prompts require the official reader at ' + str(cli))
        with tempfile.TemporaryDirectory(prefix='nomo-prompt-upgrade-') as name:
            package = Path(name)
            modules = package / 'src/nomo/adapters/storage'
            modules.mkdir(parents=True)
            shutil.copy(HERE / 'etas.toml', package)
            shutil.copy(HERE / 'reader.es', modules / 'conversations.es')
            shutil.copy(HERE.parents[1] / 'src/nomo/adapters/storage/prompts.es', modules)
            # The historical process only opens Memory. Its profile must not
            # inherit the live Host's provider URL, model, or credentials.
            environment = {'HOME': name, 'PATH': os.defpath}
            subprocess.run([cli, '--no-config', 'run', package, '--flow', 'migrate', '--profile', 'upgrade',
                            '--allow-effects'], cwd=package, env=environment, check=True)
        if pending_reader() is not None:
            raise RuntimeError('Saved prompt upgrade did not complete. Original records are intact.')


if __name__ == '__main__':
    os.umask(0o077)
    main()
