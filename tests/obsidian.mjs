import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Official Obsidian releases for the tests, kept in node_modules/.cache/obsidian.
 * Usage: node tests/obsidian.mjs minimum|latest|X.Y.Z
 * It prints the version and paths, and downloads the release (about 120 MB) only once.
 */
const cache = resolve(import.meta.dirname, '../node_modules/.cache/obsidian');
const paths = (version) => ({
  version,
  executable: join(cache, version, 'obsidian'),
  asar: join(cache, version, 'resources/obsidian.asar'),
});

/** The releases that are already here, newest first. */
export const downloaded = () =>
  (existsSync(cache) ? readdirSync(cache) : [])
    .filter((name) => /^\d+\.\d+\.\d+$/.test(name))
    .sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))
    .map(paths);

/** The parser archive for tests that run without the app. */
export function findAsar() {
  const path = [
    process.env.OBSIDIAN_ASAR,
    ...downloaded().map(({ asar }) => asar),
    '/opt/Obsidian/resources/obsidian.asar',
    '/Applications/Obsidian.app/Contents/Resources/obsidian.asar',
  ].find((path) => path && existsSync(path));
  if (!path)
    throw Error(
      'These tests need Obsidian. Run `node tests/obsidian.mjs latest`, or set OBSIDIAN_ASAR to an obsidian.asar file.',
    );
  return path;
}

export async function obsidian(version) {
  if (version === 'minimum')
    version = JSON.parse(
      readFileSync(new URL('../manifest.json', import.meta.url), 'utf8'),
    ).minAppVersion;
  if (version !== 'latest' && !/^\d+\.\d+\.\d+$/.test(version))
    throw Error('Usage: node tests/obsidian.mjs minimum|latest|X.Y.Z');
  if (existsSync(join(cache, version))) return paths(version);
  if (process.platform !== 'linux')
    throw Error('Only the Linux release can run from a folder. Pass the path of your Obsidian.');

  const token = process.env.GH_TOKEN;
  const response = await fetch(
    'https://api.github.com/repos/obsidianmd/obsidian-releases/releases/' +
      (version === 'latest' ? 'latest' : `tags/v${version}`),
    { headers: token ? { Authorization: `Bearer ${token}` } : {} },
  );
  if (!response.ok) {
    // GitHub limits how often it answers without a token.
    const [newest] = version === 'latest' ? downloaded() : [];
    if (newest) return newest;
    throw Error(`Obsidian ${version}: GitHub answered ${response.status}`);
  }
  const release = await response.json();
  version = release.tag_name.replace(/^v/, '');
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw Error(`Unexpected release: ${release.tag_name}`);
  if (existsSync(join(cache, version))) return paths(version);

  const name = `obsidian-${version}${process.arch === 'arm64' ? '-arm64' : ''}.tar.gz`;
  const asset = release.assets.find((asset) => asset.name === name);
  if (!asset?.digest?.startsWith('sha256:')) throw Error(`${name} has no published checksum`);
  console.error(`Downloading ${name} (${Math.round(asset.size / 1e6)} MB)`);
  const archive = Buffer.from(await (await fetch(asset.browser_download_url)).arrayBuffer());
  if ('sha256:' + createHash('sha256').update(archive).digest('hex') !== asset.digest)
    throw Error(`${name} does not match its published checksum`);
  // Unpack beside the final folder, so that an interrupted run never looks complete.
  const partial = join(cache, `.${version}-${process.pid}`);
  mkdirSync(partial, { recursive: true });
  try {
    await writeFile(join(partial, name), archive);
    execFileSync('tar', ['-xzf', name, '--strip-components=1'], { cwd: partial });
    rmSync(join(partial, name));
    if (!existsSync(join(partial, 'resources/obsidian.asar')))
      throw Error(`${name} has an unexpected layout`);
    renameSync(partial, join(cache, version));
  } finally {
    rmSync(partial, { recursive: true, force: true });
  }
  return paths(version);
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  for (const [key, value] of Object.entries(await obsidian(process.argv[2] ?? '')))
    console.log(`${key}=${value}`);
