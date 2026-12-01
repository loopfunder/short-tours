// All inputs are validated integer coordinates in [-1,000,000, 1,000,000].
// For an integer k >= 1 the rounded distance is at least k iff
// 4 * (dx² + dy²) >= (2*k - 1)². Every intermediate fits exactly in a Number.
export function distance(a, b) {
  const dx = a[0] - b[0];
  const dy = a[1] - b[1];
  const fourSquares = 4 * (dx * dx + dy * dy);
  let lo = 0;
  let hi = 3 * Math.max(Math.abs(dx), Math.abs(dy)) + 1;
  // hi <= 6,000,001, so at most 23 iterations. The upper bound is
  // exclusive and exceeds the diagonal and its rounded value.
  while (hi - lo > 1) {
    const k = Math.floor((lo + hi) / 2);
    const mid = 2 * k - 1;
    if (fourSquares >= mid * mid) lo = k;
    else hi = k;
  }
  return lo;
}

export function tourLength(points, order) {
  let length = 0;
  let previous = points[order[order.length - 1]];
  for (const index of order) {
    const next = points[index];
    length += distance(previous, next);
    previous = next;
  }
  return length;
}
