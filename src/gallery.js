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
