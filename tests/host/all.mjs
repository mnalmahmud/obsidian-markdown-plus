import { spawn } from 'node:child_process';
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { obsidian } from '../obsidian.mjs';

/**
 * Run the in-app checks on the minimum and the latest Obsidian at the same time.
 * Usage: node tests/host/all.mjs [--repeat=N] [options of run.mjs]
 * Each run writes to build/host/<version>, with a number after it when the run is a repeat.
 */
const args = process.argv.slice(2);
const repeat = Number(args.find((arg) => arg.startsWith('--repeat='))?.slice(9) ?? 1);
if (!Number.isInteger(repeat) || repeat < 1) throw Error('--repeat needs a positive number');
const options = args.filter((arg) => !arg.startsWith('--repeat='));
const versions = [await obsidian('minimum'), await obsidian('latest')];
rmSync('build/host', { recursive: true, force: true });

const run = ({ version, executable }, round) =>
  new Promise((resolve) => {
    const name = round ? `${version}-${round + 1}` : version;
    const child = spawn(
      process.execPath,
      [
        'tests/host/run.mjs',
        executable,
        '--no-sandbox',
        `--output=${join('build/host', name)}`,
        ...options,
      ],
      { stdio: ['ignore', 'pipe', 'pipe'] },
    );
    for (const stream of [child.stdout, child.stderr])
      createInterface({ input: stream }).on('line', (line) => console.log(`${name}  ${line}`));
    child.on('close', (code) => resolve({ name, passed: code === 0 }));
  });

const failed = [];
for (let round = 0; round < repeat; round++)
  for (const { name, passed } of await Promise.all(versions.map((each) => run(each, round))))
    if (!passed) failed.push(name);
if (failed.length) throw Error(`Failed: ${failed.join(', ')}`);
