import { build } from 'esbuild';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const read = path => readFile(path, 'utf8');
const pkg = JSON.parse(await read('package.json'));
const license = await read('LICENSE') + '\n' + await read('THIRD_PARTY_NOTICES.txt');
const bundle = async (entry, options = {}) => (await build({
  entryPoints: [entry], platform: 'browser', format: 'iife', target: 'es2022',
  bundle: true, write: false, minify: true, legalComments: 'none',
  ...options
})).outputFiles[0];
const samples = await Promise.all(['Workshop-plan.xlsx', 'Garden-guide.docx', 'Open-day.pptx']
  .map(async name => [name, (await readFile('samples/' + name)).toString('base64')]));
const worker = await bundle('web/worker.js');
const script = (await bundle('web/app.js', { define: {
  __SAMPLES__: JSON.stringify(samples),
  __WORKER__: JSON.stringify(Buffer.from(worker.contents).toString('base64')),
  __LICENSES__: JSON.stringify(license)
}})).text;
const hash = createHash('sha256').update(script).digest('base64');
const css = await read('web/style.css');
const html = (await read('web/index.html'))
  .replace('__VERSION__', () => pkg.version)
  .replace('__CSS__', () => css)
  .replace('__HASH__', () => hash)
  .replace('__SCRIPT__', () => script);
const cli = (await bundle('src/cli.js', {
  platform: 'node', format: 'cjs', target: 'node20',
  banner: { js: '#!/usr/bin/env node\n/*\n' + license.replaceAll('*/','* /') + '*/' }
})).text;
await mkdir('dist', { recursive: true });
await writeFile('dist/FolioSieve.html', html);
await writeFile('dist/foliosieve.cjs', cli, { mode: 0o755 });
console.log('Built FolioSieve ' + pkg.version + ' for local browsers and Node.js.');
