import { copy } from './copy.js';
import { rules, errors } from '../src/labels.js';
import { policies, report } from '../src/inspect.js';
import { LIMITS } from '../src/archive.js';

const $ = id => document.getElementById(id);
const el = (name, klass, value) => {
  const node = document.createElement(name);
  if (klass) node.className = klass;
  if (value !== undefined) node.textContent = value;
  return node;
};
const binary = b64 => Uint8Array.from(atob(b64), char => char.charCodeAt(0));
const demo = __SAMPLES__;
const workerURL = URL.createObjectURL(new Blob([binary(__WORKER__)], { type: 'text/javascript' }));
let lang = /^zh/i.test(navigator.language) ? 1 : 0;
let rows = [], selected = 0, sample = false, token = 0, interrupt;
const t = key => copy[key][lang];
const status = item => t(item.status === 'clear' ? 'none' : item.status);
const count = item => item.findings?.reduce((sum, f) => sum + f.count, 0) ?? 0;
const svg = 'http://www.w3.org/2000/svg';

function makeIcon(name) {
  const icon = document.createElementNS(svg, 'svg');
  icon.setAttribute('class', 'ic');
  icon.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS(svg, 'use');
  use.setAttribute('href', '#i-' + name);
  icon.append(use);
  return icon;
}
function fileIcon(type = '') {
  const palette = { doc: ['#335b9e', '#dce7ff', 'W'], xls: ['#197157', '#d2eddd', 'X'],
    ppt: ['#b44e27', '#ffe1cf', 'P'] };
  const [color, tint, mark] = palette[type.slice(0, 3)] ?? ['#51625e', '#ebeeea', '?'];
  const box = el('div', 'fileicon');
  box.setAttribute('aria-hidden', 'true');
  // The only interpolated values are constants from the palette above.
  box.innerHTML = `<svg viewBox="0 0 40 46" width="100%">
    <path d="M9 2h17l11 11v28q0 2-3 2H9q-3 0-3-3V5q0-3 3-3Z" stroke="${color}" stroke-width="1.6" fill="${tint}"/>
    <path d="M26 2v11h11" fill="none" stroke="${color}" stroke-width="1.6"/>
    <rect x="0" y="16" width="26" height="23" rx="4" fill="${color}"/>
    <text x="13" y="33" text-anchor="middle" font-size="15" font-weight="700" font-family="Arial" fill="white">${mark}</text>
  </svg>`;
  return box;
}
function panel(which) {
  for (const section of ['start', 'progress', 'results']) $(section).hidden = section !== which;
  $('alert').hidden = true;
}
function translate() {
  document.documentElement.lang = lang ? 'zh-CN' : 'en';
  document.title = 'FolioSieve · ' + t('title');
  for (const node of document.querySelectorAll('[data-t]')) node.textContent = t(node.dataset.t);
  for (const id of ['en', 'zh']) $(id).setAttribute('aria-pressed', String((lang === 1) === (id === 'zh')));
  $('help').setAttribute('aria-label', t('how'));
  $('close').setAttribute('aria-label', t('close'));
  $('types').replaceChildren();
  for (const [type, name] of [['docx', 'Word'], ['xlsx', 'Excel'], ['pptx', 'PowerPoint']]) {
    const item = el('div', 'type'), text = el('div');
    text.append(el('h3', '', name), el('p', '', t(type)));
    item.append(fileIcon(type), text);
    $('types').append(item);
  }
  if (!$('alert').hidden) $('alert').textContent = t('tooMany');
  if (!$('results').hidden) renderResults();
}
function column(n) {
  let result = '';
  while (n > 0) {
    n--;
    result = String.fromCharCode(n % 26 + 65) + result;
    n = Math.floor(n / 26);
  }
  return result;
}
function position({ kind, index, row, first, last }) {
  if (kind === 'slide') return lang ? `第 ${index} 张幻灯片` : 'Slide ' + index;
  let label = lang ? `第 ${index} 个工作表` : 'Sheet ' + index;
  if (row) label += lang ? `，第 ${row} 行` : ' · Row ' + row;
  if (first) {
    const span = column(first) + (last === first ? '' : '–' + column(last));
    label += lang ? '，' + span + ' 列' : ' · ' + span;
  }
  return label;
}
function detail({ id, count, level, locations = [] }) {
  const line = el('details'), header = el('summary');
  const dot = el('span', 'dot ' + level);
  dot.setAttribute('role', 'img');
  dot.setAttribute('aria-label', t(level));
  dot.title = t(level);
  header.append(dot, document.createTextNode(rules[id][lang]));
  if (count) header.append(el('span', 'count', count));
  else {
    const tag = el('span','status ' + level, t(level));
    tag.style.marginLeft = 'auto';
    header.append(tag);
  }
  header.append(makeIcon('chevron'));
  line.append(header);
  if (locations.length) line.append(el('p', 'where', [...new Set(locations.map(position))].join('  /  ')));
  line.append(el('p', '', rules[id][lang + 2]));
  return line;
}
function renderResults() {
  const needs = rows.filter(row => row.item.status === 'review').length;
  const failed = rows.filter(row => row.item.status === 'error').length;
  $('batch').textContent = t(sample ? 'sample' : 'real');
  $('headline').textContent = t('ready');
  $('summary').textContent = lang
    ? `共 ${rows.length} 个文件 · ${needs} 个建议复核 · ${failed} 个未完成`
    : `${rows.length} file${rows.length === 1 ? '' : 's'} · ${needs} for review · ${failed} incomplete`;
  $('files').replaceChildren();
  rows.forEach(({ name, item },i) => {
    const btn = el('button');
    btn.setAttribute('aria-pressed', String(i === selected));
    const title = el('bdi', 'filename', name);
    title.title = name;
    const meta = el('div','fileinfo');
    meta.append(title, el('span', 'small', '#' + (i + 1) + '  ·  ' + status(item)));
    btn.append(fileIcon(item.type), meta);
    btn.onclick = () => {
      selected = i;
      for (const child of $('files').children) child.setAttribute('aria-pressed', String(child === btn));
      btn.scrollIntoView({ inline: 'nearest', block: 'nearest' });
      renderFindings();
    };
    $('files').append(btn);
  });
  renderFindings();
}
function renderFindings() {
  const { name, item } = rows[selected];
  const area = $('findings'), head = el('div','filetitle'), text = el('div');
  const heading = el('h2','', name);
  heading.dir = 'auto';
  text.append(heading);
  if (item.type) text.append(el('div','small', item.type.toUpperCase() + '   ·   ' + t('records') + '  ' + count(item)));
  head.append(text, el('span','status ' + item.status, status(item)));
  area.replaceChildren(head);
  if (item.error) area.append(el('p', 'tip', errors[item.error][lang]));
  else if (!item.findings.length) area.append(el('p', 'tip', t('noMatch')));
  else {
    const list = el('div', 'details');
    item.findings.forEach((finding, i) => {
      const row = detail(finding);
      row.open = i === 0;
      list.append(row);
    });
    area.append(list);
  }
}
function startWorker(buffer) {
  return new Promise(resolve => {
    let worker, timer;
    const finish = result => {
      clearTimeout(timer);
      worker?.terminate();
      interrupt = undefined;
      resolve(result);
    };
    interrupt = () => finish({ status: 'error', error: 'worker' });
    try {
      worker = new Worker(workerURL);
      worker.onmessage = e => finish(e.data);
      worker.onerror = interrupt;
      timer = setTimeout(() => finish({ status: 'error', error: 'timeout' }), 30000);
      worker.postMessage(buffer, [buffer]);
    } catch { interrupt(); }
  });
}
async function inspectFiles(files, isSample) {
  if (!files.length || $('start').hidden) return;
  if (files.length > 10) {
    $('alert').hidden = false;
    $('alert').textContent = t('tooMany');
    return;
  }
  const current = ++token;
  panel('progress');
  sample = isSample;
  rows = [];
  selected = 0;
  $('bar').max = files.length;
  $('bar').value = 0;
  $('cancel').focus();
  for (const file of files) {
    $('stage').textContent = t('checking') + ' ' + (rows.length + 1) + ' / ' + files.length;
    let item;
    if (file.size > LIMITS.bytes) item = { status: 'error', error: 'limit' };
    else {
      try {
        const data = await file.arrayBuffer();
        if (current !== token) return;
        item = await startWorker(data);
      } catch { item = { status: 'error', error: 'read' }; }
    }
    if (current !== token) return;
    rows.push({ name: file.name, item });
    $('bar').value++;
  }
  panel('results');
  renderResults();
  $('headline').focus({ preventScroll: true });
  window.scrollTo(0, 0);
}
function reset() {
  token++;
  interrupt?.();
  rows = [];
  $('files').replaceChildren();
  $('findings').replaceChildren();
  $('picker').value = '';
  panel('start');
  $('choose').focus({ preventScroll: true });
  window.scrollTo(0, 0);
}
function save(json) {
  const data = report(rows.map(r => r.item));
  const lines = ['FolioSieve' + (sample ? ' · ' + t('sample') : '')];
  for (const file of data.files) {
    lines.push('', `#${file.file}  ${file.type?.toUpperCase() ?? ''}  ·  ${status(file)}`);
    if (file.error) lines.push(errors[file.error][lang]);
    else {
      for (const f of file.findings) lines.push(`- ${rules[f.id][lang]} × ${f.count} (${t(f.level)})`);
      if (!file.findings.length) lines.push(t('noMatch'));
    }
  }
  lines.push('', t('limit'), '');
  const url = URL.createObjectURL(new Blob([json ? JSON.stringify(data, null, 2) : lines.join('\n')],
    { type: json ? 'application/json' : 'text/plain;charset=utf-8' }));
  const a = el('a');
  a.href = url;
  a.download = 'FolioSieve-' + (sample ? 'sample' : 'report') + (json ? '.json' : '.txt');
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  $('dialog').close();
}
function dialog(key) {
  const body = $('body');
  body.replaceChildren();
  $('dialog-title').textContent = t(key === 'rules' ? 'all' : key);
  const prose = (...keys) => keys.forEach(k => body.append(el(['getting','reviewing','reporting','scope'].includes(k) ? 'h3' : 'p', '', t(k))));
  if (key === 'how') prose('getting','step1','formats','reviewing','step2','policy','reporting','privacy','limit');
  if (key === 'rules') {
    prose('policy');
    for (const [id, level] of Object.entries(policies)) body.append(detail({ id, level }));
  }
  if (key === 'notice') {
    prose('scope','formats','bounds','limit');
    body.append(el('pre','', __LICENSES__));
  }
  if (key === 'export') {
    prose('privacy');
    const choices = el('div','actions');
    const text = el('button','primary',t('txt')), json = el('button','outline','JSON');
    text.onclick = () => save(false);
    json.onclick = () => save(true);
    choices.append(text,json);
    body.append(choices);
  }
  $('dialog').showModal();
  $('dialog').scrollTop = 0;
}
$('en').onclick = () => { lang = 0; translate(); };
$('zh').onclick = () => { lang = 1; translate(); };
$('choose').onclick = () => $('picker').click();
$('picker').onchange = e => {
  const files = Array.from(e.target.files);
  e.target.value = '';
  inspectFiles(files, false);
};
$('demo').onclick = () => inspectFiles(demo.map(([name, bytes]) => new File([binary(bytes)], name)), true);
$('cancel').onclick = $('clear').onclick = reset;
$('close').onclick = () => $('dialog').close();
$('dialog').onclick = e => { if (e.target === $('dialog')) $('dialog').close(); };
$('dialog').onclose = () => $('body').replaceChildren();
for (const key of ['how','rules','notice','export']) $(key === 'how' ? 'help' : key).onclick = () => dialog(key);
window.addEventListener('dragover', e => {
  e.preventDefault();
  if (!$('start').hidden && !$('dialog').open) document.body.classList.add('drag');
});
window.addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('drag'); });
window.addEventListener('drop', e => {
  e.preventDefault();
  document.body.classList.remove('drag');
  if (!$('dialog').open) inspectFiles(Array.from(e.dataTransfer.files), false);
});
translate();
