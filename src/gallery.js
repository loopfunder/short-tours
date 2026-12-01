import { distance } from './distance.js';

export function selectTour(tours, hash) {
  return tours.find(({ id }) => hash === `#${id}`) ?? tours[0];
}

// Keep the same geometry and aspect ratio in every view. Give the longest
// dimension 12% breathing room so even narrow drawings fit comfortably.
export function drawingPath({ points, order }) {
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const left = Math.min(...xs);
  const top = Math.min(...ys);
  const width = Math.max(...xs) - left;
  const height = Math.max(...ys) - top;
  const padding = Math.max(width, height, 1) * 0.12;
  const viewBox = `${left - padding} ${top - padding} ${width + padding * 2} ${height + padding * 2}`;
  const d = `M${order.map((i) => points[i].join(' ')).join(' L')} Z`;
  return { d, viewBox };
}

// Include the closing leg, using exactly the checker’s integer metric.
export function routeNotes({ points, order }) {
  const lengths = order.map((from, i) => distance(points[from], points[order[(i + 1) % order.length]]));
  const longest = Math.max(...lengths);
  const index = lengths.indexOf(longest);
  lengths.sort((a, b) => a - b);
  const mid = Math.floor(lengths.length / 2);
  const median = lengths.length % 2 ? lengths[mid] : (lengths[mid - 1] + lengths[mid]) / 2;
  return { longest, median, from: order[index], to: order[(index + 1) % order.length] };
}
