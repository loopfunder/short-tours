import { plateId } from './live.js';

// Undated plates precede dated history unless they replace a withdrawn edition.
export function planReplay(tours, history) {
  const rows = (history?.items ?? []).filter(r => plateId(r?.item_id) && Number.isFinite(Date.parse(r.accepted_at)));
  const current = new Set(rows.filter(r => !r.removed_at).map(r => r.item_id));
  const former = new Set(rows.filter(r => r.removed_at).map(r => r.item_id));
  const steps = [];
  function step(row, date, remove, time = Date.parse(date)) {
    steps.push({id: row.item_id, row, date, remove, time});
  }
  for (const tour of tours) {
    if (current.has(tour.id)) continue;
    step({item_id: tour.id, title: tour.title, handle: tour.author}, null, false, former.has(tour.id) ? Infinity : -Infinity);
  }
  for (const row of rows) {
    step(row, row.accepted_at, false);
    if (Number.isFinite(Date.parse(row.removed_at))) step(row, row.removed_at, true);
  }
  steps.sort((a, b) => a.time === b.time ? 0 : a.time - b.time);
  return {steps, duration: Math.min(40000, steps.length * 250), frame(position) {
    const stop = Math.max(0, Math.min(steps.length, Math.floor(position)));
    const active = new Map();
    for (const s of steps.slice(0, stop)) {
      if (!s.remove) active.set(s.id, s.row);
      else if (active.get(s.id) === s.row) active.delete(s.id);
    }
    const end = stop === steps.length;
    const drawings = end ? tours : tours.filter(t => active.has(t.id) && !active.get(t.id).removed_at);
    const ids = new Set(drawings.map(t => t.id));
    const outlines = end ? [] : [...active.values()].filter(row => !ids.has(row.item_id));
    return {tours: drawings, outlines, count: drawings.length + outlines.length, last: steps[stop - 1], end};
  }};
}
