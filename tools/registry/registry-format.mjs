#!/usr/bin/env node
import { writePlates } from '../make-thumbs.mjs';
import { credit, addedCredit } from './history.mjs';
import { loadProject } from '../desk-check/lib/common.mjs';
// Build the static gallery index from the merged slot files and their adding commits.
// A desk removal and re-add credits the newest addition, as in the starter kit.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { IDS, archived, readLegacy, checkTour, loadItem, readBoundedFile } from '../desk-check/tour.mjs';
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
  const records = readLegacy(specsDir);
  for (const entry of [...entries].sort((a, b) => a.file.localeCompare(b.file))) {
    const id = entry.file.slice(0, -5);
    try {
      if (entry.file !== `${id}.json`) throw new Error('slot file must end in .json');
      const item = loadItem(specsDir, id);
      const result = checkTour(entry.text, { expectedId: id, ...item, existing, historical: archived(records, id, entry.text) });
      if (!result.ok) throw new Error(result.errors[0]);
      existing.push({ id, key: result.key, profile: result.profile, minDistance: result.minDistance });
      tours.push({
        id,
        title: result.data.title,
        author: authorFrom(entry) ?? (id <= 's003' ? 'Short Tours' : 'Uncredited'),
        description: item.description,
        tier: item.detail.tier,
        preview: `thumbs/${id}.svg`,
        points: item.points,
        order: result.data.order,
        length: result.stats.length,
        target: item.target,
      });
    } catch (error) {
      skipped.push({ file: entry.file, reason: error.message });
    }
  }
  const filled = new Set(tours.map(tour => tour.id));
  const seeds = new Set(JSON.parse(readFileSync(join(specsDir, '../kit.json'), 'utf8')).seedIds);
  const studies = IDS.filter(id => !filled.has(id)).map(id => {
    const { title, detail, points } = loadItem(specsDir, id);
    return { id, title, detail, points };
  });
  const slots = studies.filter(slot => !seeds.has(slot.id)).map(({ id, title, detail }) => ({ id, title, detail }));
  return { index: { version: 1, tours, slots }, studies, skipped };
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
  const { index, studies, skipped } = buildToursIndex(entries);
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
  writePlates(join(ROOT, 'thumbs'), index.tours, studies, { check: process.argv.includes('--check') });
  if (!inSync) writeFileSync(target, next);
  console.log(`tours/index.json: ${index.tours.length} tours`);
}
