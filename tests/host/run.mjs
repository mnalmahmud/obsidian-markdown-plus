import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createSession } from './session.mjs';
import { installPageHelpers } from './page.mjs';
import { viewCases } from './views.mjs';
import { exportPdf, pdfCases, verifyPagination } from './pdf.mjs';

const session = createSession(process.argv.slice(2));
const checks = [];
const outputs = [];
let phase = 'Start isolated Obsidian';
let failure;
let failedPhase;

async function check(name, run) {
  phase = name;
  const start = performance.now();
  try {
    const details = await run();
    const ms = Math.round(performance.now() - start);
    checks.push({ name, passed: true, ms, ...(details === undefined ? {} : { details }) });
    console.log(`✓ ${name} (${ms} ms)`);
  } catch (error) {
    if (!failure) {
      failure = error;
      failedPhase = name;
    }
    checks.push({ name, passed: false, error: error.message });
    console.error(`✗ ${name}: ${error.message}`);
  }
}

try {
  await session.start();
  await session.client.run(installPageHelpers);
  // Set EXTENDED_MARKDOWN_TEST_ONLY to a pattern to run only the view tests whose name matches.
  const only = new RegExp(process.env.EXTENDED_MARKDOWN_TEST_ONLY ?? '');
  for (const { name, run } of viewCases)
    if (only.test(name))
      await check(name, async () => {
        try {
          return await run(session.client);
        } finally {
          await session.client.run(() => nativeTest.closePopups());
        }
      });

  if (session.pdf) {
    for (const [note, verify, options] of pdfCases(session))
      await check(`PDF export of ${note}`, async () => {
        const artifact = await exportPdf(session, note, options);
        outputs.push(artifact);
        verify?.(artifact.path);
      });
    await check('PDF pagination preserves every spanning-table cell', () =>
      verifyPagination(session, outputs),
    );
  }

  await check('Test documents retain their original bytes', () => session.checkSources());
} catch (error) {
  failure = error;
  failedPhase = phase;
  checks.push({ name: phase, passed: false, error: error.message });
} finally {
  try {
    const { appVersion, runtimeVersions, bundleSha256, sharedMemory, ...diagnostics } =
      session.details;
    writeFileSync(
      join(session.output, 'report.json'),
      JSON.stringify(
        {
          passed: !failure,
          appVersion,
          runtimeVersions,
          bundleSha256,
          sharedMemory,
          checks,
          outputs,
          ...(failure && { phase: failedPhase, error: failure.stack, ...diagnostics }),
        },
        null,
        2,
      ) + '\n',
    );
  } finally {
    await session.close();
  }
}
if (failure) throw failure;
console.log(
  `Obsidian ${session.details.appVersion} passed ${checks.length} checks (${outputs.length} PDFs).`,
);
