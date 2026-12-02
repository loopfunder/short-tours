// The desk supplies transitions. The static site supplies every drawing and brief.
import { slotFacts } from './slot-facts.js';

export const project = 'short-tours';
export const interval = 15000;
const states = new Set(['claimed', 'submitted', 'checked', 'agreeing']);
export const plateId = id => typeof id === 'string' && /^s(?:00[1-9]|0[12]\d|03[0-3])$/.test(id);
export const handle = value => typeof value === 'string' && /^[~@]?[a-z0-9][a-z0-9-]{0,38}$/i.test(value) ? value : '';
export const claimUrl = id => 'https://loopfunder.com/help-build/short-tours?claim=' + encodeURIComponent(id);

export async function readDesk(action, cursor, signal) {
  const url = new URL('https://loopfunder.com/api/desk');
  url.search = new URLSearchParams({action, project});
  if (cursor) url.searchParams.set('since', cursor);
  return readJSON(url, signal);
}

async function readJSON(url, signal) {
  const timeout = AbortSignal.timeout(8000);
  const response = await fetch(url, { credentials: 'omit', cache: 'no-store',
    signal: signal ? AbortSignal.any([timeout, signal]) : timeout });
  if (!response.ok) throw Error('Read unavailable');
  return response.json();
}

async function readIndex(signal) {
  const index = await readJSON('./tours/index.json', signal);
  const image = path => typeof path === 'string' && /^thumbs\/(?:slot-)?s\d{3}\.svg$/.test(path);
  const goodTour = t => plateId(t?.id) && image(t.preview) && Array.isArray(t.points) &&
    t.points.length > 0 && t.points.every(p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)) &&
    Array.isArray(t.order) && t.order.length === t.points.length &&
    t.order.every(i => Number.isInteger(i) && i >= 0 && i < t.points.length);
  const goodSlot = s => plateId(s?.id) && image(s.detail?.preview) && Array.isArray(s.detail.needs) &&
    typeof s.detail.tier === 'string' && Number.isFinite(s.detail.effort?.minutes);
  if (!Array.isArray(index?.tours) || !index.tours.every(goodTour) ||
      !Array.isArray(index.slots ?? []) || !(index.slots ?? []).every(goodSlot)) throw Error('Invalid atlas');
  return index;
}

export class Atlas {
  index = null;
  live = new Map();
  arrivals = new Map();
  withdrawn = new Map();
  briefs = new Map();
  transitions = [];
  cursor = '';
  seq = -1;

  publish(index, now = Date.now()) {
    if (index?.version !== 1 || !Array.isArray(index.tours) || !Array.isArray(index.slots ?? []))
      throw Error('Invalid atlas');
    const old = new Map(this.index?.tours.map(t => [t.id, t]));
    for (const slot of index.slots ?? []) this.briefs.set(slot.id, slot);
    for (const tour of index.tours) {
      if (this.index && !old.has(tour.id) && !this.arrivals.has(tour.id))
        this.arrivals.set(tour.id, { handle: tour.author, at: new Date(now).toISOString() });
      old.delete(tour.id);
    }
    for (const id of old.keys()) {
      if (!this.withdrawn.has(id)) this.arrivals.delete(id);
    }
    for (const [id, former] of this.withdrawn) {
      const next = index.tours.find(t => t.id === id);
      const accepted = this.arrivals.get(id);
      const replacement = former.snapshot && JSON.stringify(next) !== former.snapshot;
      const confirmed = accepted?.handle && next?.author === accepted.handle &&
        (next.author !== former.handle || former.initialReplacement);
      if (!next || replacement || confirmed) this.withdrawn.delete(id);
      else if (!former.snapshot) former.snapshot = JSON.stringify(next);
    }
    this.index = index;
  }

  activity(reply) {
    if (typeof reply?.cursor !== 'string' || !Array.isArray(reply.live) || !Array.isArray(reply.events))
      throw Error('Invalid activity');
    this.live = new Map(reply.live.filter(r => plateId(r?.item_id) && states.has(r.state)).map(r => [r.item_id, r]));
    // Initial history can contain several earlier occupants of today's plate.
    const initial = !this.cursor;
    this.transitions = [];
    for (const e of reply.events) {
      if (!Number.isSafeInteger(e?.seq) || e.seq <= this.seq || !plateId(e.item_id)) continue;
      this.seq = e.seq;
      // Removals are never announced; only a returned claim reopens a slot in the feed.
      if (!initial && ['rejected', 'released'].includes(e.kind))
        this.transitions.push({id:e.item_id, kind:e.kind, title:e.title, at:e.at, seq:e.seq});
      if (e.kind === 'accepted') {
        this.arrivals.set(e.item_id, {at: e.at, handle: handle(e.handle)});
        const former = this.withdrawn.get(e.item_id);
        if (former && initial) {
          former.initialReplacement = true;
          if (this.index?.tours.find(t => t.id === e.item_id)?.author === e.handle)
            this.withdrawn.delete(e.item_id);
        }
      } else if (e.kind === 'removed') {
        this.arrivals.delete(e.item_id);
        const old = this.index?.tours.find(t => t.id === e.item_id);
        this.withdrawn.set(e.item_id, {snapshot:JSON.stringify(old), handle:e.handle});
      }
    }
    this.cursor = reply.cursor;
  }

  get tours() {
    return this.index?.tours.filter(t => !this.withdrawn.has(t.id)) ?? [];
  }

  get slots() {
    const slots = new Map(this.index?.slots?.map(s => [s.id, s]));
    for (const id of this.withdrawn.keys()) {
      if (slots.has(id) || !slotFacts[id]) continue;
      const old = this.index?.tours.find(t => t.id === id);
      if (!old) continue;
      const [title, tier, minutes, effort] = slotFacts[id];
      const brief = this.briefs.get(id) ?? {id, title, detail: {
        tier, effort:{minutes, model:effort}, summary:old.description, needs:[]
      }};
      // The old thumbnail still contains the retired route. Show its fixed points only.
      slots.set(id, {...brief, points:old.points});
    }
    return [...slots.values()].sort((a, b) => a.id.localeCompare(b.id));
  }

  marker(id) {
    if (this.live.has(id)) return this.live.get(id);
    if (this.arrivals.has(id) && !this.tours.some(t => t.id === id))
      return {state: 'accepted', ...this.arrivals.get(id)};
    return undefined;
  }
}

export function label(row) {
  if (!row) return 'Open';
  const who = handle(row.handle);
  if (row.state === 'accepted') return 'Accepted · awaiting drawing';
  if (row.state === 'claimed') return who ? 'Claimed by ' + who : 'Claimed';
  return 'Being checked' + (who ? ' · ' + who : '');
}

export function relative(at, now = Date.now()) {
  const minutes = Math.floor(Math.max(0, now - Date.parse(at)) / 60000);
  if (!Number.isFinite(minutes)) return 'Date unrecorded';
  if (!minutes) return 'Just now';
  if (minutes < 60) return minutes + ' min ago';
  if (minutes < 1440) return Math.floor(minutes / 60) + ' hr ago';
  return Math.floor(minutes / 1440) + ' d ago';
}

// Each source has its own timer. A slow desk never delays a Pages refresh.
export function watchAtlas(atlas, render, firstError) {
  let controller;
  const timers = new Set();
  function startLoop(signal, read, apply, failed) {
    let delay = interval;
    async function poll() {
      try {
        const result = await read(signal);
        if (signal.aborted) return;
        apply(result);
        delay = interval;
      } catch {
        if (signal.aborted) return;
        failed();
        delay = Math.min(120000, delay * 2);
      }
      render();
      if (signal.aborted) return;
      const timer = setTimeout(() => { timers.delete(timer); void poll(); }, delay);
      timers.add(timer);
    }
    void poll();
  }
  return enabled => {
    if (Boolean(controller) === enabled) return;
    if (!enabled) {
      controller.abort();
      controller = null;
      for (const timer of timers) clearTimeout(timer);
      timers.clear();
      return;
    }
    controller = new AbortController();
    startLoop(controller.signal, readIndex,
      index => atlas.publish(index), () => { if (!atlas.index) firstError(); });
    startLoop(controller.signal, signal => readDesk('activity', atlas.cursor, signal),
      reply => atlas.activity(reply), () => atlas.live.clear());
  };
}
