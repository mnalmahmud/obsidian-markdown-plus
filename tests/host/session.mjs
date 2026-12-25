import assert from 'node:assert/strict';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statfsSync,
  writeFileSync,
} from 'node:fs';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { basename, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { copyTestDocuments } from './documents.mjs';
import { installFonts } from './fonts.mjs';

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** One temporary vault, profile, process and guarded CDP connection per run. */
export function createSession(args, outputDirectory = 'build/host') {
  const outputOption = args.find((arg) => arg.startsWith('--output='));
  if (outputOption) outputDirectory = outputOption.slice('--output='.length);
  const executable = args.find((arg) => !arg.startsWith('--'));
  if (!executable)
    throw Error('Usage: node tests/host/run.mjs /path/to/obsidian [--pdf] [--fonts] [--window]');
  const noteOption = args.find((arg) => arg.startsWith('--note='));
  const archiveOption = args.find((arg) => arg.startsWith('--asar='));
  const pluginOption = args.find((arg) => arg.startsWith('--plugin-dir='));
  const pluginDirectory = pluginOption ? resolve(pluginOption.slice('--plugin-dir='.length)) : '.';
  const archive = archiveOption ? resolve(archiveOption.slice('--asar='.length)) : undefined;
  const archiveVersion = archive && /^obsidian-(\d+\.\d+\.\d+)\.asar$/.exec(basename(archive))?.[1];
  if (archive && !archiveVersion)
    throw Error('--asar requires a versioned obsidian-X.Y.Z.asar archive');
  const suppliedNote = noteOption
    ? readFileSync(resolve(noteOption.slice('--note='.length)))
    : undefined;
  const root = mkdtempSync(join(tmpdir(), 'extended-markdown-host-'));
  const session = { root, vault: join(root, 'vault'), profile: join(root, 'config/obsidian') };
  const output = resolve(outputDirectory);
  let child,
    exited,
    client,
    launchError,
    runtimeFailure,
    appVersion,
    runtimeVersions,
    checkSources,
    bundleSha256;
  let log = '',
    lastEvaluation = '';
  const runtimeErrors = [];
  async function start() {
    if (outputDirectory === 'build/host') rmSync(output, { recursive: true, force: true });
    mkdirSync(output, { recursive: true });
    bundleSha256 = createHash('sha256')
      .update(readFileSync(join(pluginDirectory, 'main.js')))
      .digest('hex');
    const manifest = JSON.parse(readFileSync(join(pluginDirectory, 'manifest.json'), 'utf8'));
    const plugin = join(session.vault, '.obsidian/plugins', manifest.id);
    mkdirSync(plugin, { recursive: true });
    mkdirSync(session.profile, { recursive: true });
    mkdirSync(join(root, 'exports'));
    for (const file of ['main.js', 'manifest.json', 'styles.css'])
      copyFileSync(join(pluginDirectory, file), join(plugin, file));
    // Expose the host's public APIs only in the temporary plugin copy.
    writeFileSync(
      join(plugin, 'main.js'),
      readFileSync(join(plugin, 'main.js'), 'utf8') +
        '\nwindow.__EXTENDED_MARKDOWN_TEST_ID__ = ' +
        JSON.stringify(manifest.id) +
        ';' +
        '\nwindow.__EXTENDED_MARKDOWN_TEST_API__ = require("obsidian");\n',
    );
    checkSources = copyTestDocuments(session.vault, {
      fonts: args.includes('--fonts'),
      suppliedNote,
    });
    writeFileSync(
      join(session.vault, '.obsidian/community-plugins.json'),
      JSON.stringify([manifest.id]),
    );
    writeFileSync(
      join(session.vault, '.obsidian/app.json'),
      JSON.stringify({ legacyEditor: false, livePreview: true, defaultViewMode: 'preview' }),
    );
    if (args.includes('--fonts')) await installFonts(session.vault, plugin);
    const vaultId = createHash('sha256').update(session.vault).digest('hex').slice(0, 16);
    writeFileSync(
      join(session.profile, 'obsidian.json'),
      JSON.stringify({
        updateDisabled: true,
        vaults: { [vaultId]: { path: session.vault, ts: Date.now(), open: true } },
      }),
    );
    writeFileSync(join(session.profile, vaultId + '.json'), '{}');
    if (archive) copyFileSync(archive, join(session.profile, basename(archive)));

    const flags = [
      ...(args.includes('--no-sandbox') ? ['--no-sandbox'] : []),
      ...(process.platform === 'linux' && !args.includes('--window')
        ? ['--ozone-platform=headless', '--headless', '--window-size=1600,1000']
        : []),
      `--user-data-dir=${session.profile}`,
      '--remote-debugging-address=127.0.0.1',
      '--remote-debugging-port=0',
      '--disable-backgrounding-occluded-windows',
      '--disable-renderer-backgrounding',
      '--disable-background-timer-throttling',
      `obsidian://open?vault=${vaultId}&file=numbering`,
    ];
    const env = {
      ...process.env,
      XDG_CONFIG_HOME: join(root, 'config'),
      XDG_DATA_HOME: join(root, 'data'),
      XDG_CACHE_HOME: join(root, 'cache'),
    };
    child = spawn(resolve(executable), flags, {
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: process.platform !== 'win32',
    });
    child.on('error', (error) => {
      launchError = error;
    });
    for (const stream of [child.stdout, child.stderr])
      stream.on('data', (data) => {
        log = (log + data).slice(-16000);
      });
    exited = new Promise((resolve) => child.once('close', resolve));
    await until(() => existsSync(join(session.profile, 'DevToolsActivePort')));
    client = await until(() => connect());
    await client.send('Runtime.enable');
    await until(() => client.evaluate('!!app.plugins'));
    await client.send('Page.bringToFront');
    await client.send('Emulation.setFocusEmulationEnabled', { enabled: true });
    // A hidden window can be too narrow to give the note pane any width.
    await client.send('Emulation.setDeviceMetricsOverride', {
      width: 1600,
      height: 1000,
      deviceScaleFactor: 1,
      mobile: false,
    });
    assert.ok(
      await client.evaluate(
        'Promise.race([new Promise(resolve=>requestAnimationFrame(()=>resolve(true))),new Promise(resolve=>setTimeout(()=>resolve(false),2000))])',
      ),
      'The temporary window is not producing animation frames',
    );
    await client.run(async (id) => {
      await app.plugins.setEnable(true);
      await app.plugins.enablePlugin(id);
    }, manifest.id);
    await client.evaluate('new Promise(resolve=>app.workspace.onLayoutReady(resolve))');
    // Programmatic plugin enablement can race the first-vault trust dialog.
    // Closing that specific dialog completes its native CSS-enable lifecycle.
    await until(() =>
      client.evaluate(
        '(()=>{const dialog=document.querySelector(".mod-trust-folder");if(dialog){dialog.querySelector("button.mod-cancel, .modal-close-button")?.click();return false;}return true;})()',
      ),
    );
    await until(() => client.run((id) => !!app.plugins.plugins[id], manifest.id));
    appVersion = await client.evaluate('window.__EXTENDED_MARKDOWN_TEST_API__.apiVersion');
    runtimeVersions = await client.evaluate('JSON.parse(JSON.stringify(process.versions))');
    if (archiveVersion)
      assert.equal(appVersion, archiveVersion, 'Requested app archive was not loaded');
  }
  async function until(check) {
    let lastError;
    const deadline = Date.now() + 30000;
    while (Date.now() < deadline) {
      if (launchError) throw launchError;
      if (runtimeFailure) throw runtimeFailure;
      if (child.exitCode !== null) throw Error(`Obsidian exited: ${log}`);
      try {
        const result = await check();
        if (result) return result;
      } catch (error) {
        lastError = error;
      }
      await pause(100);
    }
    throw Error(`Temporary Obsidian startup timed out: ${String(lastError instanceof Error ? (lastError.cause ?? lastError) : (lastError ?? 'check not ready'))}
${log}`);
  }
  async function connect() {
    const port = Number(
      readFileSync(session.profile + '/DevToolsActivePort', 'utf8').split('\n')[0],
    );
    if (!Number.isInteger(port) || port < 1 || port > 65535)
      throw new Error('Invalid temporary browser port');
    const pages = await fetch(`http://127.0.0.1:${port}/json/list`).then((response) =>
      response.json(),
    );
    const page = pages.find(
      (page) => page.type === 'page' && page.url === 'app://obsidian.md/index.html',
    );
    if (!page)
      throw new Error(
        'No Obsidian renderer in the temporary instance: ' +
          JSON.stringify(pages.map(({ type, url }) => ({ type, url }))),
      );
    const socket = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      socket.addEventListener('open', resolve, { once: true });
      socket.addEventListener('error', reject, { once: true });
    });
    let id = 0;
    const pending = new Map();
    const recordError = (message) => {
      runtimeErrors.push(message);
      if (runtimeErrors.length > 30) runtimeErrors.shift();
      if (!/(?:EMFILE|ENFILE|ENOSPC):.*\bwatch\b/.test(message)) return;
      runtimeFailure = new Error(`Obsidian could not create its vault watcher: ${message}`);
      for (const entry of pending.values()) {
        clearTimeout(entry.timeout);
        entry.reject(runtimeFailure);
      }
      pending.clear();
    };
    socket.addEventListener('message', (event) => {
      const message = JSON.parse(event.data);
      if (message.method === 'Runtime.exceptionThrown')
        recordError(
          message.params.exceptionDetails.exception?.description ??
            message.params.exceptionDetails.text,
        );
      if (
        message.method === 'Runtime.consoleAPICalled' &&
        ['error', 'warning'].includes(message.params.type)
      )
        recordError(
          message.params.args.map((arg) => arg.description ?? String(arg.value)).join(' '),
        );
      const entry = pending.get(message.id);
      if (!entry) return;
      pending.delete(message.id);
      clearTimeout(entry.timeout);
      if (message.error) entry.reject(Error(JSON.stringify(message.error)));
      else entry.resolve(message.result);
    });
    socket.addEventListener('close', () => {
      for (const entry of pending.values()) {
        clearTimeout(entry.timeout);
        entry.reject(Error('Temporary Obsidian connection closed'));
      }
      pending.clear();
    });
    const send = (method, params = {}, timeoutMs = 30000) =>
      new Promise((resolve, reject) => {
        if (runtimeFailure && method !== 'Browser.close') {
          reject(runtimeFailure);
          return;
        }
        if (socket.readyState !== WebSocket.OPEN) {
          reject(Error('Test connection closed'));
          return;
        }
        const request = ++id,
          timeout = setTimeout(() => {
            pending.delete(request);
            reject(Error(`CDP timeout: ${method}`));
          }, timeoutMs);
        pending.set(request, { resolve, reject, timeout });
        socket.send(JSON.stringify({ id: request, method, params }));
      });
    const evaluate = async (expression, timeoutMs = 30000) => {
      lastEvaluation = expression.slice(0, 160);
      // Unless the page keeps the promise, Chromium can drop it and lose the result.
      const guarded = `window.__evaluation=(async()=>{const expected=${JSON.stringify(session.vault)};if(!window.app||app.vault.adapter.getBasePath()!==expected)throw Error('Not the isolated test vault');return (${expression});})()`;
      const response = await send(
        'Runtime.evaluate',
        {
          expression: guarded,
          awaitPromise: true,
          returnByValue: true,
        },
        timeoutMs,
      );
      if (response.exceptionDetails)
        throw Error(
          response.exceptionDetails.exception?.description ?? response.exceptionDetails.text,
        );
      return response.result?.value;
    };

    return {
      run: (fn, ...args) =>
        evaluate(`(${fn.toString()})(${args.map((arg) => JSON.stringify(arg)).join(',')})`),
      send,
      evaluate,
      close: () => socket.close(),
    };
  }

  async function close() {
    if (client) {
      await client.send('Browser.close').catch(() => {});
      client.close();
    }
    if (child) {
      await Promise.race([exited, pause(2000)]);
      if (child.exitCode === null && child.signalCode === null) {
        if (process.platform === 'win32') child.kill();
        else
          try {
            process.kill(-child.pid, 'SIGTERM');
          } catch {}
        await Promise.race([exited, pause(1000)]);
      }
    }
    rmSync(root, { recursive: true, force: true });
  }
  return {
    root,
    output,
    pluginDirectory,
    suppliedNote,
    fonts: args.includes('--fonts'),
    pdf: args.includes('--pdf'),
    start,
    close,
    checkSources: () => checkSources(),
    get client() {
      return client;
    },
    get details() {
      const memory =
        process.platform === 'linux' && existsSync('/dev/shm') ? statfsSync('/dev/shm') : undefined;
      return {
        appVersion,
        runtimeVersions,
        bundleSha256,
        launchLog: log,
        runtimeErrors,
        lastEvaluation,
        sharedMemory: memory && {
          capacityBytes: memory.blocks * memory.bsize,
          availableBytes: memory.bavail * memory.bsize,
        },
      };
    },
  };
}
