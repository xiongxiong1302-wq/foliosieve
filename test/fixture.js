import { readFileSync } from 'node:fs';
import { strToU8, strFromU8, zipSync, unzipSync } from 'fflate';

export const sample = name => readFileSync(new URL('../samples/' + name, import.meta.url));
export function editSample(name, changes) {
  const parts = unzipSync(sample(name));
  for (const [key, fn] of Object.entries(changes)) {
    if (fn === null) delete parts[key];
    else parts[key] = strToU8(fn(parts[key] ? strFromU8(parts[key]) : ''));
  }
  return zipSync(parts);
}
const base = 'http://schemas.openxmlformats.org/';
export const wordNS = base + 'wordprocessingml/2006/main';
export const rels = items => `<Relationships xmlns="${base}package/2006/relationships">${items}</Relationships>`;
export const link = (id, url, type = 'hyperlink') =>
  `<Relationship Id="${id}" Type="${base}officeDocument/2006/relationships/${type}" TargetMode="External" Target="${url}"/>`;

export function word(body = '', additional = {}, level = 6) {
  const parts = {
    '[Content_Types].xml': `<Types xmlns="${base}package/2006/content-types">
      <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
    </Types>`,
    '_rels/.rels': rels(`<Relationship Id="rId1" Target="word/document.xml" Type="${base}officeDocument/2006/relationships/officeDocument"/>`),
    'word/document.xml': `<w:document xmlns:w="${wordNS}"><w:body>${body}</w:body></w:document>`,
    ...additional
  };
  return zipSync(Object.fromEntries(Object.entries(parts).map(([k, v]) =>
    [k, typeof v === 'string' ? strToU8(v) : v])), { level });
}
