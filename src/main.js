import { drawingPath, selectTour } from './gallery.js';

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

function drawing(tour, decorative = false) {
  const svg = document.createElementNS(svgNS, 'svg');
  const path = document.createElementNS(svgNS, 'path');
  const shape = drawingPath(tour);
  svg.setAttribute('viewBox', shape.viewBox);
  svg.setAttribute('focusable', 'false');
  if (decorative) {
    svg.setAttribute('aria-hidden', 'true');
  } else {
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', tour.description);
  }
  path.setAttribute('d', shape.d);
  svg.append(path);
  return svg;
}

function textElement(tag, className, value) {
  const el = document.createElement(tag);
  el.className = className;
  el.textContent = value;
  return el;
}

function card(tour, index) {
  const li = document.createElement('li');
  const link = document.createElement('a');
  link.className = 'tour-card';
  link.href = `#${tour.id}`;
  const image = document.createElement('div');
  image.className = `card-art ink-${index % 3}`;
  image.append(drawing(tour, true));
  const caption = document.createElement('div');
  caption.className = 'card-caption';
  const heading = document.createElement('div');
  heading.className = 'card-heading';
  heading.append(textElement('h3', 'card-title', tour.title), textElement('span', 'card-id', tour.id.toUpperCase()));
  const meta = document.createElement('div');
  meta.className = 'card-meta';
  meta.append(textElement('span', '', `By ${tour.author}`), textElement('span', '', `${number.format(tour.length)} units`));
  caption.append(heading, meta);
  link.append(image, caption);
  li.append(link);
  return { li, link };
}

function showGallery(tours) {
  const cards = tours.map(card);
  byId('tour-grid').replaceChildren(...cards.map(({ li }) => li));
  byId('gallery-count').textContent = `${tours.length} ${tours.length === 1 ? 'tour' : 'tours'}`;
  byId('featured').hidden = false;
  byId('collection').hidden = false;
  status.hidden = true;
  const previous = byId('previous');
  const next = byId('next');
  const nav = byId('featured').querySelector('.tour-nav');
  nav.hidden = tours.length < 2;

  const render = () => {
    const current = selectTour(tours, location.hash);
    const i = tours.indexOf(current);
    byId('tour-id').textContent = `Route ${current.id.toUpperCase()}`;
    byId('tour-title').textContent = current.title;
    byId('tour-author').textContent = `By ${current.author}`;
    byId('tour-description').textContent = current.description;
    byId('tour-length').textContent = `${number.format(current.length)} units`;
    byId('tour-points').textContent = number.format(current.points.length);
    byId('tour-position').textContent = `${i + 1} / ${tours.length}`;
    byId('feature-art').replaceChildren(drawing(current));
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

try {
  const response = await fetch('./tours/index.json');
  if (!response.ok) throw new Error('index unavailable');
  const { version, tours } = await response.json();
  if (version !== 1 || !Array.isArray(tours)) throw new Error('invalid index');
  if (tours.length === 0) status.textContent = 'The gallery is empty.';
  else showGallery(tours);
} catch {
  status.textContent = 'The gallery could not load. Refresh to try again.';
}
