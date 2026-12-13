import { SaxesParser } from 'saxes';
import { InspectionError, LIMITS, openPackage, requireThat } from './archive.js';

const ns = 'http://schemas.openxmlformats.org/';
const strict = 'http://purl.oclc.org/ooxml/';
const families = {
  w: 'wordprocessingml', x: 'spreadsheetml', p: 'presentationml', a: 'drawingml'
};
const xmlNamespaces = new Map();
for (const [key, name] of Object.entries(families)) {
  xmlNamespaces.set(ns + name + '/2006/main', key);
  xmlNamespaces.set(strict + name + '/main', key);
}
const contentType = ns + 'package/2006/content-types';
const relNS = ns + 'package/2006/relationships';
const mainTypes = new Map();
for (const [family, type, macro] of [
  ['wordprocessingml.document', 'docx', 'word.document'],
  ['spreadsheetml.sheet', 'xlsx', 'excel.sheet'],
  ['presentationml.presentation', 'pptx', 'powerpoint.presentation']
]) {
  mainTypes.set('application/vnd.openxmlformats-officedocument.' + family + '.main+xml', type);
  mainTypes.set('application/vnd.ms-' + macro + '.macroenabled.main+xml', type.slice(0, 3) + 'm');
}
const roots = {
  'word/document.xml': ['w', 'document'],
  'xl/workbook.xml': ['x', 'workbook'],
  'ppt/presentation.xml': ['p', 'presentation']
};
const revisions = new Set(['ins', 'del', 'moveFrom', 'moveTo', 'rPrChange', 'pPrChange',
  'tblPrChange', 'trPrChange', 'tcPrChange', 'sectPrChange', 'cellIns', 'cellDel']);
const off = v => /^(0|false|off)$/i.test(v);
const on = v => /^(1|true|on)$/i.test(v);
const attr = (node, local) => node.attributes[local]?.value;
function relId(node) {
  return Object.values(node.attributes).find(a => a.local === 'id' &&
    (a.uri === ns + 'officeDocument/2006/relationships' || a.uri === strict + 'officeDocument/relationships'))?.value;
}

function parse(xml, { open, close, text }) {
  const parser = new SaxesParser({ xmlns: true });
  let depth = 0;
  parser.on('doctype', () => { throw new InspectionError('invalid'); });
  parser.on('opentag', node => {
    requireThat(++depth <= LIMITS.depth, 'limit');
    open(node, xmlNamespaces.get(node.uri), depth);
  });
  parser.on('closetag', node => {
    close?.(node, depth);
    depth--;
  });
  if (text) { parser.on('text', text); parser.on('cdata', text); }
  parser.write(xml).close();
}

// Resolve only package-internal references, never remote content or local files.
function resolve(source, target) {
  const name = target.split('#')[0];
  const segments = name.startsWith('/') ? [] : source.split('/').slice(0, -1);
  for (const s of name.split('/')) {
    if (s === '' || s === '.') continue;
    if (s === '..') requireThat(segments.pop() !== undefined);
    else segments.push(s);
  }
  return segments.join('/').toLowerCase();
}

function relationships(pkg, add) {
  const bySource = new Map();
  for (const path of pkg.paths) {
    if (!path.endsWith('.rels')) continue;
    const source = path === '_rels/.rels' ? '' : path.replace(/(^|\/)_rels\/([^/]+)\.rels$/, '$1$2');
    const links = new Map();
    bySource.set(source, links);
    parse(pkg.xml(path), { open(node, _, depth) {
      if (depth === 1) requireThat(node.uri === relNS && node.local === 'Relationships');
      if (node.uri !== relNS || node.local !== 'Relationship') return;
      const id = attr(node, 'Id');
      const target = attr(node, 'Target');
      const type = attr(node, 'Type')?.split('/').pop();
      requireThat(id && type && target !== undefined && !links.has(id));
      if (attr(node, 'TargetMode')?.toLowerCase() === 'external') {
        const ordinary = type === 'hyperlink' && /^(https?:|mailto:)/i.test(target);
        add(ordinary ? 'hyperlink' : 'external');
        links.set(id, { type, external: true });
        return;
      }
      const dest = resolve(source, target);
      const part = pkg.paths.has(dest) ? dest : decodeURIComponent(dest);
      if (['officeDocument', 'worksheet', 'chartsheet', 'dialogsheet', 'xlMacrosheet',
        'xlIntlMacrosheet', 'slide', 'notesSlide', 'comments', 'threadedComment'].includes(type)) {
        requireThat(pkg.paths.has(part), 'missing');
      }
      links.set(id, { type, part });
    }});
  }
  return bySource;
}

function packageType(pkg, links) {
  const mains = [...(links.get('')?.values() ?? [])].filter(link => link.type === 'officeDocument');
  requireThat(mains.length === 1 && Object.hasOwn(roots, mains[0].part), 'unsupported');
  const main = mains[0].part;
  let type;
  parse(pkg.xml('[content_types].xml'), { open(node, _, depth) {
    if (depth === 1) requireThat(node.uri === contentType && node.local === 'Types');
    if (node.uri === contentType && node.local === 'Override' && attr(node, 'PartName')?.toLowerCase() === '/' + main) {
      type = mainTypes.get(attr(node, 'ContentType')?.toLowerCase());
    }
  }});
  requireThat(type && type[0] === ({ w: 'd', x: 'x', p: 'p' })[roots[main][0]], 'unsupported');
  return { main, type };
}

// Store only numeric positions, never document strings. Follow relationships so
// positions match workbook / deck order even when filenames are out of order.
function locate(links, main, node, positions, kind, index) {
  const link = links.get(main)?.get(relId(node));
  requireThat(link?.part, 'missing');
  if (kind === 'slide') requireThat(link.type === 'slide');
  else requireThat(['worksheet', 'chartsheet', 'dialogsheet', 'xlMacrosheet', 'xlIntlMacrosheet'].includes(link.type));
  const location = { kind, index };
  positions.set(link.part, location);
  for (const child of links.get(link.part)?.values() ?? []) {
    if (child.part && ['notesSlide', 'comments', 'threadedComment'].includes(child.type)) {
      positions.set(child.part, location);
    }
  }
  return location;
}

function scanXml(path, pkg, { main, type, links, add, positions }) {
  let number = 0;
  const position = positions.get(path);
  const core = path === 'docprops/core.xml';
  const app = path === 'docprops/app.xml';
  const notes = path.startsWith('ppt/notesslides/');
  let shape, noteFound = false, insideText = false, field;
  const word = type.startsWith('doc') && path.startsWith('word/');
  const excel = type.startsWith('xls') && path.startsWith('xl/');
  const ppt = type.startsWith('ppt') && path.startsWith('ppt/');
  parse(pkg.xml(path), {
    open(node, family, depth) {
      const tag = node.local;
      if (path === main && depth === 1) {
        requireThat(family === roots[main][0] && tag === roots[main][1]);
      }
      if (depth === 2 && ((core && ['creator', 'lastModifiedBy'].includes(tag)) ||
          (app && ['Manager', 'Company'].includes(tag)))) field = 'identity';
      if (path === 'docprops/custom.xml' && tag === 'property') add('properties');
      if (word && family === 'w') {
        if (tag === 'comment') add('comments');
        if (revisions.has(tag)) add('changes');
        if (tag === 'vanish' && !path.includes('/styles') &&
          !off(Object.values(node.attributes).find(a => a.local === 'val')?.value)) add('hiddenText');
      }
      if (excel && family === 'x') {
        if (tag === 'sheet' && path === main) {
          const loc = locate(links, main, node, positions, 'sheet', ++number);
          const state = attr(node, 'state');
          if (state === 'hidden' || state === 'veryHidden') add(state, loc);
        }
        if (tag === 'definedName' && on(attr(node, 'hidden'))) add('hiddenNames');
        if (tag === 'row' && on(attr(node, 'hidden'))) {
          const row = Number(attr(node, 'r'));
          add('rows', position && Number.isInteger(row) && row > 0 && row <= 1048576 ? { ...position, row } : position);
        }
        if (tag === 'col' && on(attr(node, 'hidden'))) {
          const first = Number(attr(node, 'min')), last = Number(attr(node, 'max'));
          const valid = Number.isInteger(first) && Number.isInteger(last) && first >= 1 && last >= first && last <= 16384;
          add('columns', position && valid ? { ...position, first, last } : position);
        }
        if (tag === 'comment') add('comments', position);
      }
      if (excel && tag === 'ThreadedComment' && path.includes('/threadedcomments/')) add('comments', position);
      if (ppt && family === 'p') {
        if (tag === 'sldId' && path === main) locate(links, main, node, positions, 'slide', ++number);
        if (tag === 'sld' && off(attr(node, 'show'))) add('slides', position);
        if (tag === 'cm') add('comments', position);
        if (notes && tag === 'sp') shape = { depth, include: true, text: false };
        if (shape && tag === 'ph' && ['sldNum', 'dt', 'hdr', 'ftr', 'sldImg'].includes(attr(node, 'type'))) {
          shape.include = false;
        }
      }
      if (ppt && tag === 'cm' && family !== 'p' && path.includes('/comments/')) add('comments', position);
      if (shape && family === 'a' && tag === 't') insideText = true;
    },
    text(value) {
      if (field && value.trim()) { add(field); field = undefined; }
      if (shape && insideText && value.trim()) shape.text = true;
    },
    close(node, depth) {
      if (depth === 2) field = undefined;
      if (node.local === 't') insideText = false;
      if (shape && depth === shape.depth) {
        if (shape.include && shape.text) noteFound = true;
        shape = undefined;
      }
    }
  });
  if (noteFound) add('notes', position);
}

export const policies = Object.freeze({
  comments: 'review', changes: 'review', hiddenText: 'review', hidden: 'review',
  veryHidden: 'review', rows: 'review', columns: 'review', notes: 'review',
  slides: 'review', identity: 'review', properties: 'review', embedded: 'review',
  external: 'review', macro: 'review', hiddenNames: 'info', customXml: 'info', hyperlink: 'info'
});

export function inspect(bytes) {
  try {
    const pkg = openPackage(bytes);
    requireThat(pkg.paths.has('[content_types].xml') && pkg.paths.has('_rels/.rels'), 'unsupported');
    const found = new Map();
    function add(id, where) {
      if (!found.has(id)) found.set(id, { id, level: policies[id], count: 0, locations: [] });
      const result = found.get(id);
      result.count++;
      if (where && result.locations.length < 6) result.locations.push(where);
    }
    const links = relationships(pkg, add);
    const { main, type } = packageType(pkg, links);
    const ctx = { main, type, links, add, positions: new Map() };
    scanXml(main, pkg, ctx);
    for (const path of pkg.paths) {
      if (path === main || path === '[content_types].xml' || path.endsWith('.rels')) continue;
      if (/^(word|ppt|xl)\/embeddings\//.test(path)) add('embedded');
      if (/\/vbaproject\.bin$/.test(path)) add('macro');
      if (/^customxml\/item\d+\.xml$/.test(path)) add('customXml');
      if (path.endsWith('.xml')) scanXml(path, pkg, ctx);
    }
    const findings = Object.keys(policies).filter(id => found.has(id)).map(id => found.get(id));
    return { type, status: findings.some(f => f.level === 'review') ? 'review' :
      findings.length ? 'info' : 'clear', findings };
  } catch (e) {
    return { status: 'error', error: e instanceof InspectionError ? e.message : 'invalid' };
  }
}

// This allowlist is the only serialization path used by the CLI and browser.
export function report(results) {
  return {
    schema: 'foliosieve/1',
    files: results.map((r, i) => r.status === 'error'
      ? { file: i + 1, status: 'error', error: r.error }
      : { file: i + 1, type: r.type, status: r.status,
          findings: r.findings.map(({ id, level, count }) => ({ id, level, count })) })
  };
}
