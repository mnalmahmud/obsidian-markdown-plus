import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** Put the release files and their checksums into build/releases/<version>/. */
process.chdir(join(import.meta.dirname, '..'));
const read = (name) => JSON.parse(readFileSync(name, 'utf8'));
const { version, minAppVersion } = read('manifest.json');
if (!/^\d+\.\d+\.\d+$/.test(version) || read('package.json').version !== version)
  throw Error('package.json and manifest.json must use the same x.y.z version');
if (read('versions.json')[version] !== minAppVersion)
  throw Error('versions.json must map this release to manifest.minAppVersion');

const destination = join('build/releases', version);
rmSync(destination, { recursive: true, force: true });
mkdirSync(destination, { recursive: true });
const checksums = ['main.js', 'manifest.json', 'styles.css'].map((name) => {
  if (!statSync(name).size) throw Error(`Empty release file: ${name}`);
  copyFileSync(name, join(destination, name));
  return `${createHash('sha256').update(readFileSync(name)).digest('hex')}  ${name}\n`;
});
writeFileSync(join(destination, 'SHA256SUMS'), checksums.join(''));
console.log(`Release ${version}: ${destination}`);
