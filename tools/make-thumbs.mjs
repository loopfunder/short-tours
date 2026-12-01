// Local print plates use the fixed point field of each numbered route.
import { existsSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { drawingPath } from '../src/gallery.js';
import { IDS, loadItem } from './desk-check/tour.mjs';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const palette = {
  starter: ['#e5ebda', '#253f36', '#56775e'],
  standard: ['#f3e3c4', '#503d23', '#8c6133'],
  showcase: ['#ebd8d3', '#492e3c', '#855368'],
};

function plate(study, filled) {
  const { id, points } = study;
  const tier = study.detail?.tier ?? study.tier;
  const [paper, ink, pencil] = palette[tier];
  const order = filled ? study.order : points.map((_, i) => i);
  const { viewBox, d } = drawingPath({ points, order });
  // A short round-capped stroke marks each actual point. A vacant field has
  // no invented path that could be mistaken for an accepted solution.
  const dots = points.map(([x, y]) => `M${x} ${y}h0.1`).join('');
  const design = filled
    ? `<path d="${d}" fill="none" stroke="${ink}" stroke-width="7" stroke-linejoin="round"/>`
    : `<path d="${dots}" fill="none" stroke="${pencil}" stroke-width="14" stroke-linecap="round"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="240" viewBox="0 0 160 120" role="img">
<title>${id.toUpperCase()} · ${tier} · ${filled ? 'closed route' : 'open point field'}</title>
<rect width="160" height="120" fill="${paper}"/>
<path d="M5 11V5h6m138 0h6v6M5 92v6h6m138 0h6v-6" stroke="${pencil}" stroke-width=".6" fill="none"/>
<svg x="7" y="3" width="146" height="97" viewBox="${viewBox}">${design}</svg>
<path d="M6 102h148" stroke="${pencil}" stroke-width=".5"/>
<g fill="${ink}" font-family="monospace" font-size="8.5" letter-spacing=".7"><text x="7" y="114">${id.toUpperCase()}</text><text x="153" y="114" text-anchor="end">${tier.toUpperCase()}</text></g>
</svg>\n`;
}

export function writePlates(dir, tours, slots, { check = false } = {}) {
  if (!check) mkdirSync(dir, { recursive: true });
  const expected = new Map();
  for (const study of tours) {
    const svg = plate(study, true);
    expected.set(`${study.id}.svg`, svg);
    expected.set(`slot-${study.id}.svg`, svg);
  }
  for (const slot of slots) expected.set(`slot-${slot.id}.svg`, plate(slot, false));
  for (const [name, svg] of expected) {
    if (Buffer.byteLength(svg) >= 20_000) throw new Error(`${name} exceeds the plate size budget`);
    const path = join(dir, name);
    if (existsSync(path) && readFileSync(path, 'utf8') === svg) continue;
    if (check) throw new Error(`thumbs/${name} needs regeneration`);
    writeFileSync(path, svg);
  }
  for (const name of readdirSync(dir)) {
    if (!/^(?:slot-)?s\d{3}\.svg$/.test(name) || expected.has(name)) continue;
    if (check) throw new Error(`obsolete plate thumbs/${name}`);
    unlinkSync(join(dir, name));
  }
}

if (import.meta.main) {
  const tours = [];
  const slots = [];
  for (const id of IDS) {
    const item = loadItem(join(ROOT, 'desk/items'), id);
    const path = join(ROOT, 'tours', id + '.json');
    const study = { id, points: item.points, detail: item.detail };
    if (existsSync(path)) tours.push({ ...study, order: JSON.parse(readFileSync(path, 'utf8')).order });
    else slots.push(study);
  }
  writePlates(join(ROOT, 'thumbs'), tours, slots, { check: process.argv.includes('--check') });
}
