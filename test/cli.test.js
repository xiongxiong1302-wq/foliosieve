import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { link, word, rels, sample } from './fixture.js';
import { inspect, report } from '../src/inspect.js';

const cli = resolve(existsSync('dist/foliosieve.cjs') ? 'dist/foliosieve.cjs' : 'src/cli.js');
const run = (cwd, ...args) => {
  const result = spawnSync(process.execPath, [cli, ...args], { cwd, encoding: 'utf8', timeout: 10000 });
  assert.ifError(result.error);
  return result;
};
const filename = 'samples/Workshop-plan.xlsx';

test('default and JSON output match the inspector and exclude paths and contents', () => {
  const plain = run('.', filename);
  assert.equal(plain.status, 1);
  assert.equal(plain.stdout.trim(), '#1 xlsx review veryHidden=1 rows=1 columns=1 identity=1');
  const json = run('.', '--json', '--fail-on', 'never', filename);
  assert.equal(json.status, 0);
  assert.deepEqual(JSON.parse(json.stdout), report([inspect(sample('Workshop-plan.xlsx'))]));
  assert.doesNotMatch(json.stdout, /Workshop|samples|locations|reviewer/);
});

test('an unreadable file takes precedence, even with --fail-on never', () => {
  for (const flag of ['never', 'review', 'any']) {
    const result = run('.', '--fail-on', flag, filename, 'private-missing.xlsx', 'samples');
    assert.equal(result.status, 2);
    assert.match(result.stdout, /#2 - error read\n#3 - error read/);
    assert.doesNotMatch(result.stdout + result.stderr, /private|samples|Workshop/);
  }
});

test('handle dash-prefixed paths, info and clear thresholds without modifying input', t => {
  const dir = mkdtempSync(join(tmpdir(), 'foliosieve-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const info = word('', { 'word/_rels/document.xml.rels': rels(link('a', 'https://example.org')) });
  writeFileSync(join(dir, '-draft.docx'), info);
  writeFileSync(join(dir, 'clear.docx'), word());
  assert.equal(run(dir, '--', '-draft.docx').status, 0);
  assert.equal(run(dir, '--fail-on', 'any', '--', '-draft.docx').status, 1);
  assert.equal(run(dir, '--fail-on', 'any', 'clear.docx').status, 0);
  assert.deepEqual(readFileSync(join(dir, '-draft.docx')), Buffer.from(info));
});

test('usage, help and invalid arguments have distinct exits', () => {
  assert.equal(run('.', '--help').status, 0);
  for (const args of [[], ['--bad'], ['--fail-on', 'low', filename]]) {
    const result = run('.', ...args);
    assert.equal(result.status, 2);
    assert.match(result.stderr, /Usage/);
  }
});
