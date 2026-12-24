"""Stage the Obsidian release files and their verification checksums."""
import hashlib
import json
from pathlib import Path
import re
import shutil

ROOT = Path(__file__).resolve().parent.parent
manifest = json.loads((ROOT / 'manifest.json').read_text())
package = json.loads((ROOT / 'package.json').read_text())
versions = json.loads((ROOT / 'versions.json').read_text())
version = manifest['version']
if not re.fullmatch(r'\d+\.\d+\.\d+', version) or package['version'] != version:
    raise SystemExit('package.json and manifest.json must use the same x.y.z version')
if versions.get(version) != manifest['minAppVersion']:
    raise SystemExit('versions.json must map this release to manifest.minAppVersion')

files = ['main.js', 'manifest.json', 'styles.css']
for name in files:
    if not (ROOT / name).is_file() or not (ROOT / name).stat().st_size:
        raise SystemExit(f'Missing release asset: {name}')
destination = ROOT / 'build/releases' / version
shutil.rmtree(destination, ignore_errors=True)
destination.mkdir(parents=True)
for name in files:
    shutil.copyfile(ROOT / name, destination / name)
checksums = [f'{hashlib.sha256((destination / name).read_bytes()).hexdigest()}  {name}'
             for name in files]
(destination / 'SHA256SUMS').write_text('\n'.join(checksums) + '\n')
print(f'Release {version}: {destination}')
