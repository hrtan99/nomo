"""Fingerprint Nomo build inputs on the host for both Etas backends."""

import hashlib
from pathlib import Path
import sys

root = Path(__file__).resolve().parents[2]
files = sorted((root / 'src').rglob('*.es'))
files.extend((root / 'etas.toml', root / 'etas.lock', root / f'config/etas-{sys.argv[1]}-abc-official.json'))
digest = hashlib.sha256()
for path in files:
    digest.update(str(path.relative_to(root)).encode() + b'\0' + path.read_bytes() + b'\0')
print(digest.hexdigest())
