import assert from 'node:assert/strict';
import { existsSync, mkdirSync, copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

export async function installFonts(vault, plugin) {
  await prepareFontAcceptance();
  const fontDirectory = join(vault, 'acceptance-fonts');
  mkdirSync(fontDirectory);
  copyFileSync(
    'node_modules/.cache/extended-markdown/fonts/NotoSansSC-test-subset.ttf',
    join(fontDirectory, 'NotoSansSC-test-subset.ttf'),
  );
  copyFileSync(
    'node_modules/.cache/extended-markdown/fonts/LICENSE',
    join(fontDirectory, 'LICENSE'),
  );
  // Native export copies plugin styles. Embed the pinned font bytes so the print
  // document has self-contained font data without an app:// resource request.
  const fontData = readFileSync(
    'node_modules/.cache/extended-markdown/fonts/NotoSansSC-test-subset.ttf',
  ).toString('base64');
  writeFileSync(
    join(plugin, 'styles.css'),
    readFileSync(join(plugin, 'styles.css'), 'utf8') +
      '\n@font-face {font-family:"ExtendedMarkdown CJK Acceptance";src:url(data:font/ttf;base64,' +
      fontData +
      ')}\n' +
      '.extended-markdown-font-acceptance,.extended-markdown-font-acceptance *,.extended-markdown-font-acceptance ::marker {font-family:"ExtendedMarkdown CJK Acceptance",Arial,sans-serif!important}\n' +
      '@media print {[data-extended-markdown-system="hans"]::marker,[data-extended-markdown-system="hanidec"]::marker {font-family:"ExtendedMarkdown CJK Acceptance",Arial,sans-serif!important}}',
  );
}

async function prepareFontAcceptance() {
  const files = [
    [
      'NotoSansSC-test-subset.ttf',
      'https://fonts.gstatic.com/l/font?kit=k3kCo84MPvpLmixcA63oeAL7Iqp5IZJF9bmaG9_FnYxVehBrfJTxedPWo69n1SHeo4meBA&skey=cf0bb10b5602fdc3&v=v41',
      '50b1855eeb0539ba09c2a295684dc751f5a38e6eedba360378f5619a3dab57b0',
    ],
    [
      'LICENSE',
      'https://raw.githubusercontent.com/google/fonts/main/ofl/notosanssc/OFL.txt',
      '1c05c68c34f9708415aada51f17e1b0092d2cea709bf4a94cd38114f9e73d7d9',
    ],
  ];
  mkdirSync('node_modules/.cache/extended-markdown/fonts', { recursive: true });
  for (const [name, url, expected] of files) {
    const path = 'node_modules/.cache/extended-markdown/fonts/' + name;
    if (!existsSync(path)) {
      const response = await fetch(url);
      if (!response.ok) throw Error('Test font download failed: ' + response.status);
      const bytes = Buffer.from(await response.arrayBuffer());
      assert.equal(
        createHash('sha256').update(bytes).digest('hex'),
        expected,
        'Test font changed; review before updating its pin',
      );
      writeFileSync(path, bytes);
    }
    assert.equal(
      createHash('sha256').update(readFileSync(path)).digest('hex'),
      expected,
      'Test font cache changed',
    );
  }
}
