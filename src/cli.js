import { openSync, readSync, statSync, fstatSync, closeSync } from 'node:fs';
import { inspect, report } from './inspect.js';
import { LIMITS } from './archive.js';

const usage = 'Usage: node foliosieve.cjs [--json] [--fail-on review|any|never] [--] FILE ...\n' +
  'Files are numbered in input order. Names and content are omitted.\n' +
  'Exit: 0 below threshold, 1 findings at threshold, 2 incomplete scan or invalid arguments.';

function scan(path) {
  let fd;
  try {
    if (!statSync(path).isFile()) return { status: 'error', error: 'read' };
    fd = openSync(path, 'r');
    const info = fstatSync(fd);
    if (!info.isFile()) return { status: 'error', error: 'read' };
    if (info.size > LIMITS.bytes) return { status: 'error', error: 'limit' };
    const data = Buffer.alloc(info.size);
    let offset = 0;
    while (offset < data.length) {
      const count = readSync(fd, data, offset, data.length - offset, null);
      if (!count) throw new Error();
      offset += count;
    }
    if (fstatSync(fd).size !== info.size) throw new Error();
    return inspect(data);
  } catch {
    return { status: 'error', error: 'read' };
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

function run(args) {
  const paths = [];
  let json = false, threshold = 'review', positional = false;
  const invalid = () => { console.error(usage); return 2; };
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (positional) paths.push(arg);
    else if (arg === '--') positional = true;
    else if (arg === '--help' || arg === '-h') { console.log(usage); return 0; }
    else if (arg === '--json') json = true;
    else if (arg === '--fail-on') threshold = args[++i];
    else if (arg.startsWith('-')) return invalid();
    else paths.push(arg);
  }
  if (!paths.length || !['review', 'any', 'never'].includes(threshold)) return invalid();
  const output = report(paths.map(scan));
  if (json) console.log(JSON.stringify(output, null, 2));
  else for (const f of output.files) {
    const flags = f.findings?.map(item => item.id + '=' + item.count).join(' ') ?? f.error;
    console.log(('#' + f.file + ' ' + (f.type ?? '-') + ' ' + f.status + ' ' + flags).trim());
  }
  if (output.files.some(f => f.status === 'error')) return 2;
  return Number(threshold !== 'never' && output.files.some(f =>
    f.status === 'review' || (threshold === 'any' && f.status === 'info')));
}

process.exitCode = run(process.argv.slice(2));
