// Coordinates are bounded integers. A half-unit rounding boundary has a
// quarter-integer square, safely separated from every integral squared length.
const leg = ([x, y], [u, v]) => Math.round(Math.sqrt((x - u) ** 2 + (y - v) ** 2));
const bearing = ([x, y], [u, v]) => ((Math.atan2(v - y, u - x) / Math.PI) + 1) % 1;
const side = ([x, y], [u, v], [a, b]) => Math.sign((u - x) * (b - y) - (v - y) * (a - x));

export function routeCraft(points, order) {
  const path = order.map(i => points[i]);
  const n = path.length;
  const axes = Array(12).fill(0);
  const lengths = path.map((a, i) => {
    const b = path[(i + 1) % n];
    axes[Math.round(12 * bearing(a, b)) % 12]++;
    return leg(a, b);
  });
  let crossings = 0;
  let gain = 0;
  let cut = [];
  for (let i = 0; i < n; i++) {
    const a = path[i], b = path[(i + 1) % n];
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const c = path[j], d = path[(j + 1) % n];
      if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) crossings++;
      const saving = lengths[i] + lengths[j] - leg(a, c) - leg(b, d);
      if (saving > gain) {
        gain = saving;
        cut = [order[(i + 1) % n], order[j]];
      }
    }
  }
  return { axes, crossings, gain, cut };
}

export function craftFailure(points, craft, quality) {
  if (points < quality.min_points) return `${points} points, this slot needs ${quality.min_points} (short by ${quality.min_points - points})`;
  const axis = craft.axes.findIndex(count => count < quality.axis_support);
  if (axis !== -1) {
    const count = craft.axes[axis];
    return `axis ${axis * 15} degrees contains ${count} ${count === 1 ? 'leg' : 'legs'}, this slot needs ${quality.axis_support} (short by ${quality.axis_support - count})`;
  }
  if (craft.crossings > quality.max_crossings) return `${craft.crossings} proper crossings, maximum ${quality.max_crossings} (remove ${craft.crossings - quality.max_crossings})`;
  if (craft.gain > quality.max_gain) return `reversal from point ${craft.cut[0]} through ${craft.cut[1]} saves ${craft.gain} units, maximum ${quality.max_gain} (excess ${craft.gain - quality.max_gain})`;
}

const SIZE = 8;
const BINS = 6;
const index = (x, y, a) => (y * SIZE + x) * BINS + a;

// Splitting a leg's vote between adjacent sites avoids bin-boundary jumps.
// Profiles keep the aspect ratio. Each leg contributes equal mass.
export function routeProfile(points, order) {
  const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
  const left = Math.min(...xs), right = Math.max(...xs), top = Math.min(...ys), bottom = Math.max(...ys);
  const span = Math.max(right - left, bottom - top);
  const profile = new Float64Array(SIZE * SIZE * BINS);
  for (let i = 0; i < order.length; i++) {
    const a = points[order[i]], b = points[order[(i + 1) % order.length]];
    const gx = 3.5 * (1 + (a[0] + b[0] - left - right) / span);
    const gy = 3.5 * (1 + (a[1] + b[1] - top - bottom) / span);
    const ga = BINS * bearing(a, b);
    const x = Math.floor(gx), y = Math.floor(gy), angle = Math.floor(ga);
    const fx = gx - x, fy = gy - y, fa = ga - angle;
    for (let dx = 0; dx <= 1; dx++) for (let dy = 0; dy <= 1; dy++) for (let da = 0; da <= 1; da++) {
      const mass = (dx ? fx : 1 - fx) * (dy ? fy : 1 - fy) * (da ? fa : 1 - fa);
      if (mass) profile[index(x + dx, y + dy, (angle + da) % BINS)] += mass / order.length;
    }
  }
  return profile;
}

const transforms = [];
for (const mirror of [false, true]) for (let turns = 0; turns < 4; turns++) {
  const permutation = [];
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) for (let a = 0; a < BINS; a++) {
    let u = mirror ? SIZE - 1 - x : x, v = y;
    for (let k = 0; k < turns; k++) [u, v] = [SIZE - 1 - v, u];
    const axis = (BINS + (mirror ? -a : a) + turns * BINS / 2) % BINS;
    permutation.push(index(u, v, axis));
  }
  transforms.push(permutation);
}

export function profileDistance(a, b) {
  let best = Infinity;
  for (const transform of transforms) {
    let difference = 0;
    for (let i = 0; i < transform.length; i++) difference += Math.abs(a[i] - b[transform[i]]);
    best = Math.min(best, difference);
  }
  // Compare and report the same two-decimal score.
  return Math.round(best * 5000) / 100;
}
