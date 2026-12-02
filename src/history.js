import { plateId } from './live.js';

// The replay shows how today's atlas grew. Removed editions never appear: a refilled
// plate arrives once, as a normal placement. Undated plates (the founding set) come first.
export function planReplay(tours, history) {
  const rows = (history?.items ?? []).filter(r => plateId(r?.item_id) && !r.removed_at &&
    Number.isFinite(Date.parse(r.accepted_at)));
  const current = new Set(rows.map(r => r.item_id));
  const steps = [];
  function step(row, date, time = Date.parse(date)) {
    steps.push({id: row.item_id, row, date, time});
  }
  for (const tour of tours) {
    if (!current.has(tour.id)) step({item_id: tour.id, title: tour.title, handle: tour.author}, null, -Infinity);
  }
  for (const row of rows) step(row, row.accepted_at);
  steps.sort((a, b) => a.time === b.time ? 0 : a.time - b.time);
  return {steps, duration: Math.min(40000, steps.length * 250), frame(position) {
    const stop = Math.max(0, Math.min(steps.length, Math.floor(position)));
    const active = new Map(steps.slice(0, stop).map(s => [s.id, s.row]));
    const end = stop === steps.length;
    const drawings = end ? tours : tours.filter(t => active.has(t.id));
    const ids = new Set(drawings.map(t => t.id));
    const outlines = end ? [] : [...active.values()].filter(row => !ids.has(row.item_id));
    return {tours: drawings, outlines, count: drawings.length + outlines.length, last: steps[stop - 1], end};
  }};
}
