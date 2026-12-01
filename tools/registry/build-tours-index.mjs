#!/usr/bin/env node
// Build the static gallery index from the merged slot files and their adding commits.
// A desk removal and re-add credits the newest addition, as in the starter kit.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { IDS, checkTour, loadItem, readBoundedFile } from '../desk-check/tour.mjs';
import { decodeUtf8 } from '../desk-check/lib/common.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const SPECS = join(ROOT, 'desk/items');
const HANDLE_RE = /^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/;
const NOREPLY_RE = /^(?:[0-9]+\+)?([A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38})@users\.noreply\.github\.com$/i;
const DESK_APP_RE = /^\d+\+loopfunder-desk\[bot\]@users\.noreply\.github\.com$/;
const BUILDER_LINE_RE = /^Builder: ~([A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38})$/;

export function handleFrom({ email, name }) {
  const m = NOREPLY_RE.exec(email ?? '');
  if (m) return m[1].toLowerCase();
  if (typeof name === 'string' && HANDLE_RE.test(name)) return name.toLowerCase();
  return null;
}

export function authorFrom({ email, name, message }) {
  if (DESK_APP_RE.test(email ?? '')) {
    for (const line of String(message ?? '').split(/\r?\n/)) {
      const m = BUILDER_LINE_RE.exec(line);
      if (m) return `~${m[1].toLowerCase()}`;
    }
  }
  return handleFrom({ email, name });
}

// git log output, one record per adding commit ("e-mail NUL name NUL message RS"), newest first
// (--topo-order: a commit is listed before its ancestors whatever its date says). The commit that
// added the file as it exists now is the first record.
export function parseLog(out) {
  const records = String(out).split('\x1e').map((r) => r.replace(/^\n/, '')).filter((r) => r.trim());
  const newest = records[0];
  if (!newest) return {};
  const [email, name, message] = newest.split('\0');
  return { email, name, message };
}


export function buildToursIndex(entries, specsDir = SPECS) {
  const tours = [];
  const skipped = [];
  const existing = [];
  for (const entry of [...entries].sort((a, b) => a.file.localeCompare(b.file))) {
    const id = entry.file.slice(0, -5);
    try {
      if (entry.file !== `${id}.json`) throw new Error('slot file must end in .json');
      const item = loadItem(specsDir, id);
      const result = checkTour(entry.text, { expectedId: id, ...item, existing });
      if (!result.ok) throw new Error(result.errors[0]);
      existing.push({ id, key: result.key });
      tours.push({
        id,
        title: result.data.title,
        author: authorFrom(entry) ?? (id <= 's003' ? 'Short Tours' : 'Uncredited'),
        description: item.description,
        points: item.points,
        order: result.data.order,
        length: result.stats.length,
        target: item.target,
      });
    } catch (error) {
      skipped.push({ file: entry.file, reason: error.message });
    }
  }
  return { index: { version: 1, tours }, skipped };
}

export function addedBy(file, cwd = ROOT) {
  try {
    return parseLog(execFileSync('git', [
      'log', '--topo-order', '--diff-filter=A', '--format=%ae%x00%an%x00%B%x1e', '--', `tours/${file}`,
    ], { cwd, stdio: ['ignore', 'pipe', 'ignore'] }).toString());
  } catch {
    return {};
  }
}

function main() {
  const dir = join(ROOT, 'tours');
  const useHistory = !process.argv.includes('--no-history') && existsSync(join(ROOT, '.git'));
  const entries = [];
  for (const id of IDS) {
    const file = `${id}.json`;
    const path = join(dir, file);
    if (!existsSync(path)) continue;
    const decoded = decodeUtf8(readBoundedFile(path));
    if (decoded.reason) throw new Error(`${file}: ${decoded.reason}`);
    entries.push({ file, text: decoded.text, ...(useHistory ? addedBy(file) : {}) });
  }
  const { index, skipped } = buildToursIndex(entries);
  if (skipped.length) {
    for (const { file, reason } of skipped) console.error(`${file}: ${reason}`);
    process.exitCode = 1;
    return;
  }
  const target = join(dir, 'index.json');
  const next = `${JSON.stringify(index)}\n`;
  const inSync = existsSync(target) && readFileSync(target, 'utf8') === next;
  if (process.argv.includes('--check') && !inSync) {
    console.error('tours/index.json is out of date');
    process.exitCode = 1;
    return;
  }
  if (!inSync) writeFileSync(target, next);
  console.log(`tours/index.json: ${index.tours.length} tours`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
