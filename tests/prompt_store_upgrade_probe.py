"""Exercise the original prompt codec and the Docker entry's upgrade on synthetic data."""
from pathlib import Path
import os
import shutil
import subprocess
import tempfile

VERSIONS = Path('/home/nomo/.cargo')
MIGRATION = Path('/workspace/migrations/prompt-store')


def check():
    with tempfile.TemporaryDirectory() as folder:
        package = Path(folder)
        modules = package / 'src/nomo/adapters/storage'
        modules.mkdir(parents=True)
        shutil.copy('/workspace/src/nomo/adapters/storage/prompts.es', modules)
        reader = (MIGRATION / 'reader.es').read_text()
        reader += """
flow seed(args: Array<string>) -> i32 {
    Legacy.Prompts.insert("a", SavedPrompt { text = "鹈鹕", sent_at = Some(0) });
    Legacy.Prompts.insert("b", SavedPrompt { text = "line 1\\nline 2", sent_at = None() });
    return 0;
}
flow verify(args: Array<string>) -> i32 {
    let a = Inputs.Prompts.get("a").unwrap();
    let b = Inputs.Prompts.get("b").unwrap();
    if a.text != "鹈鹕" || a.sent_at() != Some(0) || b.text != "line 1\\nline 2" || b.sent_at() != None() {
        abort("prompt text or timestamp changed");
    }
    return 0;
}
"""
        (modules / 'conversations.es').write_text(reader)
        manifest = (MIGRATION / 'etas.toml').read_text()
        for flow in ('seed', 'verify'):
            manifest += f'\n[[bin]]\nname="{flow}"\nmodule="nomo.adapters.storage.conversations"\nflow="{flow}"\n'
        (package / 'etas.toml').write_text(manifest)

        def run(version, flow):
            cli = VERSIONS / f'etas-{version}-release/install/bin/etas'
            subprocess.run([cli, '--no-config', 'run', package, '--flow', flow,
                            '--profile', 'upgrade', '--allow-effects'], cwd=package, check=True)

        run('0279', 'seed')
        # The live profile supplies these. The one-time reader has a Memory-only profile.
        env = dict(os.environ, ETAS_HOST_MODEL_NAME='synthetic', ETAS_HOST_MODEL_API_KEY='unused')
        for _ in range(2):
            subprocess.run(['python3', str(MIGRATION / 'upgrade.py')], env=env, check=True)
        run('02813', 'verify')
