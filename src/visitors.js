import { project, plateId, handle } from './live.js';

// Each numbered plate occupies a fixed unit cell in a three-column atlas.
// The browser projects that cell onto the responsive thumbnail or selected sheet.
const clamp = n => Math.min(.9999, Math.max(0, n));
function cell(slot) {
  const number = Number(slot.slice(1)) - 1;
  return {x:number % 3, y:Math.floor(number / 3)};
}
function peer(raw) {
  if (!Number.isFinite(raw?.x) || !Number.isFinite(raw.y)) return null;
  let slot = raw.slot;
  if (slot == null) {
    const x = Math.min(2, Math.max(0, Math.floor(raw.x)));
    const y = Math.min(10, Math.max(0, Math.floor(raw.y)));
    slot = 's' + String(1 + 3 * y + x).padStart(3, '0');
  }
  if (!plateId(slot)) return null;
  const origin = cell(slot);
  return {slot, x:clamp(raw.x-origin.x), y:clamp(raw.y-origin.y), name:handle(raw.handle) || 'a visitor'};
}

export function visitors(reduced, load = () => import('https://loopfunder.com/js/world-presence.js')) {
  const control = document.getElementById('people'), count = document.getElementById('people-count');
  let live = false, enabled = false, version = 0, channel, peers = [], point, timer, last = -Infinity;
  let preference;
  control.checked = !reduced.matches;

  function paint() {
    for (const dot of document.querySelectorAll('.visitor-dot')) dot.remove();
    let drawn = 0;
    for (const p of peers) {
      for (const plate of document.querySelectorAll(`[data-plate="${p.slot}"]`)) {
        if (plate.closest('[hidden]')) continue;
        const host = plate.querySelector('.sheet, .card-art, summary') || plate;
        const dot = document.createElement('span');
        dot.className = 'visitor-dot';
        dot.title = p.name;
        dot.setAttribute('aria-hidden', 'true');
        dot.style.left = (p.x * 100) + '%';
        dot.style.top = (p.y * 100) + '%';
        host.append(dot);
        if (++drawn === 50) return;
      }
    }
  }
  function display(state) {
    peers = [];
    let n;
    if (state?.enabled === true && Array.isArray(state.visitors)) {
      for (const v of state.visitors.slice(0,100)) {
        if (!v || (state.selfKey && v.key === state.selfKey)) continue;
        const clean = peer(v);
        if (clean) peers.push(clean);
        if (peers.length === 50) break;
      }
      if (Number.isSafeInteger(state.count) && state.count >= 0) n = state.count;
    }
    count.textContent = n === undefined ? '' : n + (n === 1 ? ' person here' : ' people here');
    paint();
  }
  function flush() {
    timer = null;
    if (!channel || !point) return;
    last = performance.now();
    try { channel.move(point); } catch {}
  }
  function move(event) {
    if (!enabled) return;
    const plate = event.target.closest('[data-plate]');
    if (!plate) return;
    const box = (plate.querySelector('.sheet, .card-art, summary') || plate).getBoundingClientRect();
    if (!box.width || !box.height) return;
    const pointer = event.type === 'pointermove';
    const slot = plate.dataset.plate;
    const origin = cell(slot);
    point = {slot, x:origin.x + (pointer ? clamp((event.clientX-box.left)/box.width) : .5),
      y:origin.y + (pointer ? clamp((event.clientY-box.top)/box.height) : .5)};
    if (!channel || timer != null) return;
    timer = setTimeout(flush, Math.max(0, 200 - (performance.now()-last)));
  }
  async function sync() {
    const next = live && control.checked;
    if (next === enabled) return;
    enabled = next;
    const run = ++version;
    clearTimeout(timer);
    timer = null;
    try { channel?.leave(); } catch {}
    channel = null;
    point = null;
    display(null);
    if (!enabled) return;
    try {
      const module = await load();
      if (run !== version) return;
      const api = module.createPresence?.() ?? module;
      channel = api;
      const slot = document.getElementById('featured').dataset.plate;
      const origin = plateId(slot) ? cell(slot) : null;
      const joined = await api.join(project, {endpoint:'https://loopfunder.com/api/desk',
        initialPoint:point ?? (origin ? {slot,x:origin.x+.5,y:origin.y+.5} : undefined),
        onChange: state => { if (run === version) display(state); }});
      if (run === version && joined?.active === false) throw Error('Presence unavailable');
    } catch {
      if (run === version) {
        control.checked = false;
        void sync();
      }
    }
  }
  control.onchange = () => { preference = control.checked; void sync(); };
  reduced.addEventListener('change', () => {
    control.checked = reduced.matches ? false : preference ?? true;
    void sync();
  });
  document.addEventListener('pointermove', move);
  document.addEventListener('focusin', move);
  return {paint, setLive(on) {live = on; void sync();}};
}
