#!/usr/bin/env node
import { credit, addedCredit } from './history.mjs';
import { loadProject } from '../desk-check/lib/common.mjs';
// Build the static gallery index from the merged slot files and their adding commits.
// A desk removal and re-add credits the newest addition, as in the starter kit.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { IDS, checkTour, loadItem, readBoundedFile } from '../desk-check/tour.mjs';
import { decodeUtf8 } from '../desk-check/lib/common.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const SPECS = join(ROOT, 'desk/items');
export { handleFrom, parseLog } from './history.mjs';
export function authorFrom(record) {
  return credit(record, loadProject(join(ROOT, 'desk/project.json')).desk_bot_id);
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
  return addedCredit("tours/" + file, cwd);
}

export function main() {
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
