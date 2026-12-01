import { drawingPath, routeNotes, selectTour } from './gallery.js';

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

function showGallery(tours) {
  const cards = tours.map(card);
  const rank = { showcase: 0, standard: 1, starter: 2 };
  const display = tours.map((tour, i) => ({ tour, card: cards[i] })).sort((a, b) => rank[a.tour.tier] - rank[b.tour.tier]);
  byId('tour-grid').replaceChildren(...display.map(({ card }) => card.li));
  byId('gallery-count').textContent = `${tours.length} ${tours.length === 1 ? 'plate' : 'plates'}`;
  byId('featured').hidden = false;
  byId('collection').hidden = false;
  status.hidden = true;
  const previous = byId('previous');
  const next = byId('next');
  const nav = byId('featured').querySelector('.tour-nav');
  nav.hidden = tours.length < 2;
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
  let feedbackTimer;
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

  const render = () => {
    const current = selectTour(tours, location.hash || '#' + display[0].tour.id);
    const i = tours.indexOf(current);
    clearTimeout(feedbackTimer);
    manual.hidden = true;
    copy.textContent = '⤴ Copy link';
    copy.href = `#${current.id}`;
    byId('announcement').textContent = '';
    document.title = `${current.title} · Short Tours`;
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
    art.replaceChildren(drawing(current, notes));
    traceRoute(1400);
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
  render();
}

function showSlots(slots) {
  const filter = byId('slot-tier');
  const render = () => {
    const visible = slots.filter(slot => filter.value === 'all' || slot.detail.tier === filter.value);
    byId('slot-count').textContent = `${visible.length} open ${visible.length === 1 ? 'plate' : 'plates'}`;
    byId('no-slots').hidden = visible.length > 0;
    byId('slot-grid').replaceChildren(...visible.map(({ id, title, detail }) => {
      const li = document.createElement('li');
      const info = document.createElement('div');
      info.className = 'slot-info';
      const label = `${id.toUpperCase()} · ${detail.tier}`;
      const cost = `${detail.effort.minutes} min · ${detail.effort.model} model`;
      const requirements = document.createElement('details');
      const list = document.createElement('ul');
      list.append(...detail.needs.map(need => textElement('li', '', need)));
      requirements.append(textElement('summary', '', 'Route requirements'), list, textElement('p', '', detail.effort.why));
      const link = textElement('a', 'slot-link', 'Add this piece with your own agent');
      link.href = 'https://loopfunder.com/help-build/short-tours';
      link.setAttribute('aria-label', `Add this piece with your own agent — ${title}, ${id}`);
      info.append(textElement('p', 'eyebrow rust', label), textElement('h3', '', title),
        textElement('p', 'slot-summary', detail.summary), textElement('p', 'figures', cost), requirements, link);
      li.append(thumbnail(detail.preview, 'slot-thumbnail'), info);
      return li;
    }));
  };
  filter.addEventListener('change', render);
  byId('commissions').hidden = slots.length === 0;
  render();
}

try {
  const response = await fetch('./tours/index.json');
  if (!response.ok) throw new Error('index unavailable');
  const { version, tours, slots = [] } = await response.json();
  if (version !== 1 || !Array.isArray(tours)) throw new Error('invalid index');
  showSlots(slots);
  if (tours.length === 0) status.replaceChildren(textElement('span', 'eyebrow', 'An open edition'), textElement('h2', '', 'The first plate is still to come.'), textElement('p', '', 'There are no checked drawings yet. Add a piece with your agent to begin the atlas.'));
  else showGallery(tours);
} catch {
  const retry = textElement('button', '', 'Try again');
  retry.addEventListener('click', () => location.reload());
  status.replaceChildren(textElement('span', 'eyebrow', 'Catalogue unavailable'), textElement('p', '', 'The drawings could not be loaded.'), retry);
}
