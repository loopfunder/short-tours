import { drawingPath, routeNotes, selectTour } from './gallery.js';

import { Atlas, claimUrl, handle, label, readDesk, relative, watchAtlas } from './live.js';
import { countLine, readBoard, tally } from './tally.js';
import { player } from './player.js';
import { visitors } from './visitors.js';

const number = new Intl.NumberFormat('en');
const byId = (id) => document.getElementById(id);
const svgNS = 'http://www.w3.org/2000/svg';
const status = byId('status');

// Keep the selected drawing's fragment when a keyboard visitor skips the header.
document.querySelector('.skip').addEventListener('click', (event) => {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  byId('main').focus();
  byId('main').scrollIntoView({ block: 'start' });
});

function drawing(tour, notes) {
  const svg = document.createElementNS(svgNS, 'svg');
  const path = document.createElementNS(svgNS, 'path');
  const shape = drawingPath(tour);
  svg.setAttribute('viewBox', shape.viewBox);
  svg.setAttribute('focusable', 'false');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', tour.description);
  path.setAttribute('d', shape.d);
  path.classList.add('underlay');
  const ink = path.cloneNode();
  ink.setAttribute('class', 'ink');
  ink.setAttribute('pathLength', '1');
  const marks = document.createElementNS(svgNS, 'g');
  marks.classList.add('point-marks');
  const radius = Math.max(...shape.viewBox.split(' ').slice(2).map(Number)) / 235;
  for (const [left, top] of tour.points) {
    const dot = document.createElementNS(svgNS, 'circle');
    dot.setAttribute('cx', left);
    dot.setAttribute('cy', top);
    dot.setAttribute('r', radius);
    marks.append(dot);
  }
  const leg = document.createElementNS(svgNS, 'path');
  leg.setAttribute('class', 'longest-leg');
  leg.setAttribute('d', `M${tour.points[notes.from].join(' ')} L${tour.points[notes.to].join(' ')}`);
  svg.append(path, ink, marks, leg);
  return svg;
}

function textElement(tag, className, value) {
  const el = document.createElement(tag);
  el.className = className;
  el.textContent = value;
  return el;
}

function thumbnail(src, className) {
  const img = document.createElement('img');
  img.src = src;
  img.className = className;
  img.alt = '';
  img.width = 320;
  img.height = 240;
  img.loading = 'lazy';
  return img;
}

function card(tour) {
  const li = document.createElement('li');
  const link = document.createElement('a');
  link.className = 'tour-card';
  li.dataset.plate = tour.id;
  link.href = `#${tour.id}`;
  const image = document.createElement('div');
  image.className = 'card-art';
  image.append(thumbnail(tour.preview, 'plate-thumbnail'));
  const caption = document.createElement('div');
  caption.className = 'card-caption';
  const heading = document.createElement('div');
  heading.className = 'card-heading';
  heading.append(textElement('h3', 'card-title', tour.title), textElement('span', 'sr', `${tour.id} · ${tour.tier}`));
  const meta = document.createElement('div');
  meta.className = 'card-meta';
  meta.append(textElement('span', 'credit', `By ${tour.author}`), textElement('span', 'figures', `${number.format(tour.points.length)} points · ${number.format(tour.length)} units`));
  caption.append(heading, meta);
  link.append(image, caption);
  li.append(link);
  return { li, link };
}

function gallery() {
  let tours = [], cards = [], display = [];
  const previous = byId('previous');
  const next = byId('next');
  const nav = byId('featured').querySelector('.tour-nav');

  const art = byId('feature-art');
  const points = byId('points');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const leg = byId('show-leg');
  leg.addEventListener('change', () => art.classList.toggle('inspect-leg', leg.checked));
  const trace = byId('trace');
  const resetTrace = () => {
    trace.hidden = reduced.matches;
    art.querySelector('.ink')?.getAnimations().forEach(animation => animation.cancel());
  };
  reduced.addEventListener('change', resetTrace);
  points.addEventListener('change', () => art.classList.toggle('marked', points.checked));
  const traceRoute = (duration) => {
    resetTrace();
    if (!reduced.matches) art.querySelector('.ink').animate([{strokeDashoffset: 1}, {strokeDashoffset: 0}], {duration, easing: 'linear'});
  };
  trace.addEventListener('click', () => traceRoute(3200));
  const copy = byId('copy-link');
  const manual = byId('manual-link');
  let feedbackTimer, selectedGeometry;
  copy.addEventListener('click', async event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const url = copy.href;
    try {
      await navigator.clipboard.writeText(url);
      if (url !== copy.href) return;
      copy.textContent = 'Link copied';
      byId('announcement').textContent = 'Drawing link copied';
      clearTimeout(feedbackTimer);
      feedbackTimer = setTimeout(() => { copy.textContent = '⤴ Copy link'; }, 2000);
    } catch {
      if (url !== copy.href) return;
      manual.hidden = false;
      manual.value = url;
      manual.focus();
      manual.select();
      byId('announcement').textContent = 'Copy the selected drawing link';
    }
  });

  const render = preferred => {
    if (!tours.length) return;
    const fragment = typeof preferred === 'string' ? '#' + preferred : location.hash;
    const current = selectTour(tours, tours.some(t => '#' + t.id === fragment) ? fragment : '#' + display[0].tour.id);
    const i = tours.indexOf(current);
    clearTimeout(feedbackTimer);
    manual.hidden = true;
    copy.textContent = '⤴ Copy link';
    copy.href = `#${current.id}`;
    byId('announcement').textContent = '';
    document.title = `${current.title} · Short Tours`;
    byId('featured').dataset.plate = current.id;
    byId('plate-no').textContent = `Plate ${current.id.toUpperCase()}`;
    byId('figure').textContent = `Fig. ${String(i + 1).padStart(2, '0')}`;
    byId('tour-title').textContent = current.title;
    byId('tour-author').textContent = `By ${current.author}`;
    byId('tour-description').textContent = current.description;
    byId('tour-length').textContent = number.format(current.length);
    byId('tour-target').textContent = number.format(current.target);
    byId('tour-points').textContent = number.format(current.points.length);
    byId('tour-position').textContent = `${i + 1} / ${tours.length}`;
    const notes = routeNotes(current);
    byId('route-observation').textContent = `A typical leg measures ${number.format(notes.median)} units (median). The longest spans ${number.format(notes.longest)} units between points ${notes.from} and ${notes.to}.`;
    const geometry = JSON.stringify([current.id, current.points, current.order, current.description]);
    if (geometry !== selectedGeometry) {
      art.replaceChildren(drawing(current, notes));
      traceRoute(1400);
      selectedGeometry = geometry;
    }
    presence.paint();
    previous.href = `#${tours[(i - 1 + tours.length) % tours.length].id}`;
    next.href = `#${tours[(i + 1) % tours.length].id}`;
    for (const [index, { link }] of cards.entries()) {
      if (index === i) link.setAttribute('aria-current', 'true');
      else link.removeAttribute('aria-current');
    }
  };

  window.addEventListener('hashchange', render);
  const openDrawing = (event) => {
    const link = event.target.closest('a');
    if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey ||
        event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (location.hash !== link.hash) history.pushState(null, '', link.hash);
    render();
    byId('tour-title').focus({ preventScroll: true });
    byId('featured').scrollIntoView({ block: 'start' });
  };
  byId('tour-grid').addEventListener('click', openDrawing);
  nav.addEventListener('click', openDrawing);
  return (nextTours, outlines, highlight, replaying, preferred) => {
    const grid = byId('tour-grid');
    const focusId = document.activeElement.closest('#tour-grid [data-plate]')?.dataset.plate;
    tours = nextTours;
    cards = tours.map(tour => {
      const c = card(tour);
      const arrival = atlas.arrivals.get(tour.id);
      if (arrival && !replaying) {
        const credit = c.li.querySelector('.credit');
        credit.textContent = 'Placed by ' + (handle(arrival.handle) || tour.author);
      }
      if (highlight.has(tour.id)) c.li.classList.add('arriving');
      return c;
    });
    const rank = { showcase: 0, standard: 1, starter: 2 };
    // Best first: the highest tier leads, and within a tier the most recent plate leads.
    display = tours.map((tour, i) => ({ tour, card: cards[i] }))
      .sort((a,b) => rank[a.tour.tier] - rank[b.tour.tier] || b.tour.id.localeCompare(a.tour.id));
    const former = outlines.map(row => {
      const li = textElement('li', 'historical', '');
      li.dataset.plate = row.item_id;
      li.append(textElement('h3', '', row.title || row.item_id),
        textElement('p', '', 'Historical outline · ' + row.item_id.toUpperCase()));
      return li;
    });
    grid.replaceChildren(...display.map(({card}) => card.li), ...former);
    if (focusId) (grid.querySelector(`[data-plate="${focusId}"] a`) || byId('collection-title')).focus({preventScroll:true});
    const count = tours.length + outlines.length;
    byId('gallery-count').textContent = count + (count === 1 ? ' plate' : ' plates');
    byId('featured').hidden = !tours.length;
    byId('collection').hidden = !count && !replaying;
    nav.hidden = tours.length < 2;
    status.hidden = Boolean(count) || replaying;
    if (!count && !replaying) status.textContent = 'The first plate is still to come.';
    if (!tours.length) {
      selectedGeometry = null;
      art.replaceChildren();
      document.title = 'Short Tours — A collective drawing atlas';
    } else render(preferred);
  };
}

function slotCard({id, title, detail, points}, marker) {
  const li = document.createElement('li');
  li.id = id;
  li.dataset.plate = id;
  li.dataset.state = marker?.state || 'open';
  const details = document.createElement('details');
  const summary = document.createElement('summary');
  const labelBox = document.createElement('span');
  labelBox.append(textElement('span', 'eyebrow rust', id.toUpperCase() + ' · ' + detail.tier),
    textElement('span', 'slot-title', title),
    textElement('span', 'figures', detail.effort.minutes + ' min · ' + detail.effort.model + ' effort'),
    textElement('span', 'slot-marker', label(marker)));
  let preview;
  if (points) {
    preview = document.createElementNS(svgNS, 'svg');
    preview.setAttribute('aria-hidden', 'true');
    preview.setAttribute('viewBox', drawingPath({points, order:[]}).viewBox);
    const dots = document.createElementNS(svgNS, 'path');
    dots.setAttribute('d', points.map(([x,y]) => 'M' + x + ' ' + y + 'h0.1').join(''));
    dots.setAttribute('stroke', 'currentColor');
    dots.setAttribute('stroke-linecap','round');
    dots.setAttribute('stroke-width','12');
    preview.append(dots);
  } else preview = thumbnail(detail.preview, 'slot-thumbnail');
  summary.append(preview, labelBox);
  const info = textElement('div', 'slot-info', '');
  const list = document.createElement('ul');
  list.append(...detail.needs.map(need => textElement('li', '', need)));
  info.append(textElement('p', 'slot-summary', detail.summary));
  if (list.children.length) info.append(list);
  if (detail.effort.why) info.append(textElement('p', '', detail.effort.why));
  details.append(summary, info);
  li.append(details);
  if (!marker) {
    info.append(textElement('p', '', 'How it works · Reserve this plate on the board and give its instructions to your agent.'));
    const link = textElement('a', 'slot-link', 'Claim this spot');
    link.href = claimUrl(id);
    li.append(link);
  }
  return li;
}

const atlas = new Atlas();
const drawGallery = gallery();
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const filter = byId('slot-tier');
let galleryKey, drawn = new Set(), stripKey, announcementKey;
let replaying = false, frame = null;
const slotCache = new Map();
let board = null, boardKey, boardRead;

// Plates the site shows as built: founding plates, or tickets the board says merged.
function shown() {
  return tally(atlas.tours, board).plates;
}

// The board is read at page load and again whenever the published plates change.
function readBoardFor(key) {
  if (key === boardKey) return;
  boardKey = key;
  const read = boardRead = readDesk('board').then(readBoard, () => null);
  read.then(next => {
    if (read !== boardRead) return;
    board = next;
    galleryKey = undefined;
    render();
  });
}

function renderCount() {
  byId('count-line').textContent = countLine(tally(atlas.tours, board));
}

function renderSlots() {
  const slots = atlas.slots.filter(s => !board?.merged.has(s.id) && (filter.value === 'all' || s.detail.tier === filter.value));
  byId('commissions').hidden = (replaying && !frame?.end) || !atlas.slots.length;
  if (replaying && !frame?.end) return;
  const grid = byId('slot-grid');
  const visible = new Set(slots.map(s => s.id));
  for (const li of [...grid.children]) if (!visible.has(li.id)) li.remove();
  for (const [i, slot] of slots.entries()) {
    const marker = atlas.marker(slot.id);
    const key = JSON.stringify([slot, marker?.state, label(marker)]);
    let entry = slotCache.get(slot.id);
    if (entry?.key !== key) {
      const li = slotCard(slot, marker);
      const previous = entry?.li;
      if (previous?.firstChild.open || location.hash === '#' + slot.id) li.firstChild.open = true;
      const focused = previous?.contains(document.activeElement);
      previous?.replaceWith(li);
      if (focused) li.querySelector('summary').focus({preventScroll:true});
      entry = {key, li};
      slotCache.set(slot.id, entry);
    }
    if (grid.children[i] !== entry.li) grid.insertBefore(entry.li, grid.children[i] || null);
  }
  const open = slots.filter(s => !atlas.marker(s.id)).length;
  byId('slot-count').textContent = open + ' open · ' + slots.length + ' in view';
  byId('no-slots').hidden = slots.length > 0;
}

function strip() {
  const pending = atlas.slots.flatMap(s => {
    const row = atlas.marker(s.id);
    return row ? [{text: s.title + ' · ' + label(row), at: row.since || row.at}] : [];
  });
  const latest = shown().filter(t => atlas.arrivals.has(t.id))
    .sort((a,b) => Date.parse(atlas.arrivals.get(b.id).at) - Date.parse(atlas.arrivals.get(a.id).at)).slice(0, 5)
    .map(t => {
      const arrival = atlas.arrivals.get(t.id);
      return {text: t.title + ' · Placed by ' + (handle(arrival.handle) || t.author), at: arrival.at};
    });
  // Removals never appear in public; the reopened slot simply shows as open again.
  const changes = atlas.transitions.filter(e => e.kind !== 'removed').map(e => ({
    text: (e.title || e.id.toUpperCase()) + ' · Slot reopened',
    at: e.at
  }));
  const rows = [...pending, ...latest, ...changes];
  const lines = rows.map(r => r.text + ' · ' + relative(r.at));
  if (!lines.length) lines.push('No recent activity.');
  const key = JSON.stringify(lines);
  if (key !== stripKey) {
    byId('activity-list').replaceChildren(...lines.map(line => textElement('li', '', line)));
    stripKey = key;
  }
  const summary = rows.map(r => r.text);
  if (JSON.stringify(summary) !== announcementKey) {
    const old = JSON.parse(announcementKey || '[]');
    const changes = summary.filter(line => !old.includes(line));
    if (changes.length) byId('changes').textContent = changes.join('. ');
    announcementKey = JSON.stringify(summary);
  }
}

function render() {
  if (!atlas.index) return;
  readBoardFor(atlas.tours.map(t => t.id).join());
  const tours = replaying ? frame?.tours ?? [] : shown();
  const outlines = replaying ? frame?.outlines ?? [] : [];
  renderCount();
  const key = JSON.stringify([replaying, frame?.end, tours, outlines, replaying ? [] : [...atlas.arrivals]]);
  if (key !== galleryKey) {
    const ids = new Set(tours.map(t => t.id));
    const focusedSlot = document.activeElement.closest('#slot-grid [data-plate]')?.dataset.plate;
    const added = new Set([...ids].filter(id => galleryKey && !drawn.has(id)));
    const latest = frame?.last;
    const preferred = !frame?.end && ids.has(latest?.id) ? latest.id : undefined;
    drawGallery(tours, outlines, added, replaying && !frame?.end, preferred);
    galleryKey = key;
    drawn = ids;
    if (focusedSlot && ids.has(focusedSlot))
      byId('tour-grid').querySelector(`[data-plate="${focusedSlot}"] a`)?.focus({preventScroll:true});
  }
  renderSlots();
  if (!replaying) strip();
  presence.paint();
}

const presence = visitors(reduced);
let located = false;
const watch = watchAtlas(atlas, () => {
  render();
  playback.ready();
  if (!located && atlas.index) { located = true; locateSlot(); }
}, () => {
  const retry = textElement('button', '', 'Try again');
  retry.onclick = () => location.reload();
  status.replaceChildren(textElement('p', '', 'The drawings could not be loaded.'), retry);
});
function sync() {
  // On a direct replay link the local index must load before playback can start.
  watch(!document.hidden && (!replaying || !atlas.index));
  presence.setLive(!document.hidden && !replaying);
}
const playback = player({atlas, tours: shown, reduced, mode(active) {
  replaying = active;
  byId('tour-position').setAttribute('aria-live', active ? 'off' : 'polite');
  frame = null;
  sync();
  render();
}, draw(next) {
  frame = next;
  sync();
  render();
}});
filter.onchange = renderSlots;
function locateSlot() {
  const id = location.hash.slice(1);
  const slot = atlas.slots.find(s => s.id === id);
  if (!slot || replaying) return;
  if (filter.value !== 'all' && filter.value !== slot.detail.tier) filter.value = 'all';
  renderSlots();
  const li = byId(id);
  li.firstChild.open = true;
  li.scrollIntoView({block:'center'});
}
window.addEventListener('hashchange', locateSlot);
document.addEventListener('visibilitychange', sync);
window.addEventListener('pagehide', () => { watch(false); presence.setLive(false); });
window.addEventListener('pageshow', sync);
playback.syncURL();
sync();
