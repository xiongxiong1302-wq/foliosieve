import { test } from 'node:test';
import assert from 'node:assert/strict';
import { zipSync } from 'fflate';
import { inspect } from '../src/inspect.js';
import { LIMITS } from '../src/archive.js';
import { editSample, word } from './fixture.js';

const failure = (bytes, error = 'invalid') => assert.deepEqual(inspect(bytes), { status: 'error', error });

test('reject empty, unrelated, legacy and encrypted input', () => {
  failure(new Uint8Array(0), 'unsupported');
  failure(zipSync({ unrelated: new Uint8Array(0) }), 'unsupported');
  failure(Uint8Array.of(0xd0, 0xcf, 0x11, 0xe0), 'legacy');
  const encrypted = Buffer.from(word());
  const central = encrypted.readUInt32LE(encrypted.length - 6);
  encrypted[6] |= 1;
  encrypted[central + 8] |= 1;
  failure(encrypted, 'legacy');
});

test('incomplete package and missing sheet relationships fail explicitly', () => {
  failure(word().slice(0, -9));
  for (const key of ['xl/worksheets/sheet2.xml', 'xl/_rels/workbook.xml.rels']) {
    failure(editSample('Workshop-plan.xlsx', { [key]: null }), 'missing');
  }
  failure(editSample('Open-day.pptx', { 'ppt/notesSlides/notesSlide1.xml': null }), 'missing');
});

test('reject duplicate, ambiguous and non-package paths', () => {
  for (const path of ['Word/Document.xml', '../extra', 'folder/../extra', 'sub\\extra', 'sub//extra', '/extra']) {
    failure(word('', { [path]: 'test' }));
  }
});

test('checksum and central directory checks detect altered XML and sizes', () => {
  const bytes = Buffer.from(word('', {}, 0));
  const at = bytes.indexOf('w:body');
  assert.ok(at > 0);
  bytes[at] ^= 1;
  failure(bytes);
  const bad = Buffer.from(word());
  bad[22] ^= 1;
  failure(bad);
});

test('reject unsupported XML roots, malformed text, DTD and excessive nesting', () => {
  failure(word('<w:r>'));
  failure(word('', { 'word/document.xml': '<document/>' }));
  failure(word('', { 'extra.xml': '<!DOCTYPE tag><tag/>' }));
  failure(word('', { 'extra.xml': Uint8Array.of(0xff, 0xff) }));
  failure(word('<a>'.repeat(129) + '</a>'.repeat(129)), 'limit');
});

test('enforce file and entry limits before parsing XML', () => {
  failure(new Uint8Array(LIMITS.bytes + 1), 'limit');
  const bytes = Buffer.from(word());
  bytes.writeUInt16LE(LIMITS.entries + 1, bytes.length - 14);
  bytes.writeUInt16LE(LIMITS.entries + 1, bytes.length - 12);
  failure(bytes, 'limit');
});

test('declared XML part and aggregate limits stop processing before expansion', () => {
  for (const total of [false, true]) {
    const b = Buffer.from(word('', { 'one.xml': '<a/>', 'two.xml': '<b/>' }));
    let cursor = b.readUInt32LE(b.length - 6);
    for (let i = 0; i < (total ? 5 : 1); i++) {
      const size = LIMITS.part + (total ? 0 : 1);
      b.writeUInt32LE(size, b.readUInt32LE(cursor + 42) + 22);
      b.writeUInt32LE(size, cursor + 24);
      cursor += 46 + b.readUInt16LE(cursor + 28) + b.readUInt16LE(cursor + 30) + b.readUInt16LE(cursor + 32);
    }
    failure(b, 'limit');
  }
});
