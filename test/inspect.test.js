import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inspect, report, policies } from '../src/inspect.js';
import { rules } from '../src/labels.js';
import { word, link, rels, sample, editSample, wordNS } from './fixture.js';

const counts = bytes => Object.fromEntries(inspect(bytes).findings.map(f => [f.id, f.count]));
const locations = (r, id) => r.findings.find(f => f.id === id)?.locations;
const book = 'Workshop-plan.xlsx', deck = 'Open-day.pptx', doc = 'Garden-guide.docx';
const rel = 'word/_rels/document.xml.rels';

test('both languages cover each rule and include guidance', () => {
  assert.equal(Object.keys(policies).length, 17);
  assert.deepEqual(Object.keys(rules).sort(), Object.keys(policies).sort());
  for (const labels of Object.values(rules)) {
    assert.equal(labels.length, 4);
    assert.ok(labels.every(v => v.trim()));
  }
});

test('visible text, lookalike tags, styles and disabled hidden flags stay clear', () => {
  const body = '<w:p><w:r><w:rPr><w:vanish w:val="off"/></w:rPr><w:t>comment</w:t></w:r></w:p>' +
    '<comment xmlns="urn:other"/><w:vanish w:val="0"/><w:vanish w:val="false"/>';
  const extra = {
    'word/styles.xml': `<w:styles xmlns:w="${wordNS}"><w:vanish/></w:styles>`,
    'docProps/core.xml': '<root><creator>   </creator><lastModifiedBy/></root>'
  };
  for (const level of [0, 6]) {
    assert.deepEqual(inspect(word(body, extra, level)), { type: 'docx', status: 'clear', findings: [] });
  }
});

test('Word example includes a comment, hidden text and populated author fields', () => {
  assert.deepEqual(counts(sample(doc)), { comments: 1, hiddenText: 1, identity: 2, customXml: 1 });
});

test('strict Word namespace, arbitrary prefix and UTF-16 input', () => {
  const xml = '<v:document xmlns:v="http://purl.oclc.org/ooxml/wordprocessingml/main">' +
    '<v:body><v:ins/><v:del/><v:rPrChange/><v:vanish/></v:body></v:document>';
  const utf16 = Buffer.from('\ufeff' + xml, 'utf16le');
  for (const bytes of [utf16, Buffer.from(utf16).swap16()]) {
    assert.deepEqual(counts(word('', { 'word/document.xml': bytes })), { changes: 3, hiddenText: 1 });
  }
});

test('Company, Manager and custom property counts do not expose values', () => {
  const bytes = word('', {
    'docProps/app.xml': '<Properties><Company>Private<![CDATA[ Company]]></Company><Manager>Manager One</Manager></Properties>',
    'docProps/custom.xml': '<Properties><property name="Class">Private note</property></Properties>'
  });
  assert.deepEqual(counts(bytes), { identity: 2, properties: 1 });
  assert.doesNotMatch(JSON.stringify(inspect(bytes)), /Private|Manager One|Class/);
});

test('links to web and email addresses alone are informational', () => {
  const bytes = word('', { [rel]: rels(link('a', 'https://example.org') + link('b', 'mailto:a@example.org')) });
  assert.equal(inspect(bytes).status, 'info');
  assert.deepEqual(counts(bytes), { hyperlink: 2 });
});

test('linked images, file links and embedded objects need review', () => {
  const bytes = word('', { [rel]: rels(link('a', 'file:///example.docx') + link('b', 'https://example.org/pic', 'image')),
    'word/embeddings/object.bin': new Uint8Array([1, 2, 3]) });
  assert.equal(inspect(bytes).status, 'review');
  assert.deepEqual(counts(bytes), { embedded: 1, external: 2 });
  assert.doesNotMatch(JSON.stringify(inspect(bytes)), /example/);
});

for (const [name, family, path, expected] of [
  [doc, 'word.document', 'word', 'docm'], [book, 'excel.sheet', 'xl', 'xlsm'],
  [deck, 'powerpoint.presentation', 'ppt', 'pptm']
]) {
  test(expected + ' is inferred from the manifest and the VBA project is counted by path', () => {
    const bytes = editSample(name, {
      '[Content_Types].xml': xml => xml.replace(
        /application\/vnd\.openxmlformats-officedocument\.(wordprocessingml\.document|presentationml\.presentation|spreadsheetml\.sheet)\.main\+xml/,
        'application/vnd.ms-' + family + '.macroEnabled.main+xml'),
      [path + '/vbaProject.bin']: () => 'invented placeholder'
    });
    assert.equal(inspect(bytes).type, expected);
    assert.equal(counts(bytes).macro, 1);
  });
}

test('Excel example locates a very hidden sheet, a hidden row and column C', () => {
  const result = inspect(sample(book));
  assert.deepEqual(counts(sample(book)), { veryHidden: 1, rows: 1, columns: 1, identity: 1 });
  assert.deepEqual(locations(result, 'veryHidden'), [{ kind: 'sheet', index: 2 }]);
  assert.deepEqual(locations(result, 'rows'), [{ kind: 'sheet', index: 1, row: 3 }]);
  assert.deepEqual(locations(result, 'columns'), [{ kind: 'sheet', index: 1, first: 3, last: 3 }]);
});

test('positions follow sheet order, including hidden sheets and hidden names', () => {
  const bytes = editSample(book, { 'xl/workbook.xml': s => s
    .replace(/(<sheet [^>]+\/>)(<sheet [^>]+\/>)/, '$2$1').replace('veryHidden', 'hidden')
    .replace('<definedNames/>', '<definedNames><definedName hidden="true" name="Test">1</definedName></definedNames>') });
  const result = inspect(bytes);
  assert.deepEqual(counts(bytes), { hidden: 1, rows: 1, columns: 1, hiddenNames: 1, identity: 1 });
  assert.equal(locations(result, 'hidden')[0].index, 1);
  assert.equal(locations(result, 'rows')[0].index, 2);
});

test('locations are capped independently of counts and omitted from serialized reports', () => {
  const bytes = editSample(book, { 'xl/worksheets/sheet1.xml': s => s.replace('</sheetData>',
    Array.from({ length: 10 }, (_, i) => `<row r="${i + 5}" hidden="true"/>`).join('') + '</sheetData>') });
  const result = inspect(bytes);
  assert.equal(counts(bytes).rows, 11);
  assert.equal(locations(result, 'rows').length, 6);
  const safe = report([{ ...result, name: 'private.xlsx' }, { status: 'error', error: 'read', path: 'private' }]);
  assert.equal(safe.schema, 'foliosieve/1');
  assert.deepEqual(safe.files[1], { file: 2, status: 'error', error: 'read' });
  assert.doesNotMatch(JSON.stringify(safe), /locations|private|Workshop|costs|reviewer|sheet1/);
});

test('legacy Excel comments and threaded comments are counted', () => {
  const bytes = editSample(book, {
    'xl/comments/comment1.xml': () => '<comments xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><commentList><comment/></commentList></comments>',
    'xl/threadedComments/threadedComment1.xml': () => '<ThreadedComments xmlns="http://schemas.microsoft.com/office/spreadsheetml/2018/threadedcomments"><ThreadedComment/></ThreadedComments>'
  });
  assert.equal(counts(bytes).comments, 2);
});

test('PowerPoint examples identify slide numbers and classic and modern comments', () => {
  const bytes = editSample(deck, {
    'ppt/comments/comment1.xml': () => '<cmLst xmlns="http://schemas.openxmlformats.org/presentationml/2006/main"><cm/></cmLst>',
    'ppt/comments/modern.xml': () => '<cmLst xmlns="http://schemas.microsoft.com/office/powerpoint/2018/8/main"><cm/></cmLst>'
  });
  assert.deepEqual(counts(bytes), { comments: 2, notes: 1, slides: 1, identity: 2 });
  assert.deepEqual(locations(inspect(bytes), 'notes'), [{ kind: 'slide', index: 1 }]);
  assert.deepEqual(locations(inspect(bytes), 'slides'), [{ kind: 'slide', index: 2 }]);
});

test('a slide number placeholder or whitespace alone does not count as speaker notes', () => {
  for (const fn of [s => s.replace('type="body"', 'type="sldNum"'), s => s.replace(/<a:t>[^<]+/, '<a:t>  ')]) {
    const bytes = editSample(deck, { 'ppt/notesSlides/notesSlide1.xml': fn });
    assert.equal(counts(bytes).notes, undefined);
  }
});
