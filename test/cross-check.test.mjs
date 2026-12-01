import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkTour } from '../tools/desk-check/tour.mjs';

const square = [[0, 0], [3, 0], [3, 4], [0, 4]];
const route = (order, extra = {}) => JSON.stringify({ id: 's004', title: 'Field Notes', order, ...extra });
const verify = (payload, points = square, target = 14, existing = []) =>
  checkTour(payload, { expectedId: 's004', points, target, existing });

test('includes the return leg, rounds each leg, and accepts equality', () => {
  assert.equal(verify(route([0, 1, 2, 3])).stats.length, 14);
  assert.match(verify(route([0, 1, 2, 3]), square, 13).errors[0], /14.*13/);
  assert.equal(verify(route([0, 1, 2, 3]), [[0, 0], [1, 1], [2, 0], [1, -1]], 4).ok, true);
  assert.equal(verify(route([0, 1, 2]), [[0, 0], [1_000_000, 0], [1_000_000, 1_000_000]], 3_414_214).stats.length, 3_414_214);
});

test('rounds correctly on both sides of a large half-unit boundary', () => {
  const below = [[0, 0], [1_000_000, 1000], [1_000_000, 0]];
  const above = [[0, 0], [999_999, 1000], [999_999, 0]];
  assert.equal(verify(route([0, 1, 2]), below, 2_001_000).stats.length, 2_001_000);
  assert.equal(verify(route([0, 1, 2]), above, 2_000_999).stats.length, 2_000_999);
});

test('only one short plain title and an exact permutation are accepted', () => {
  const cases = [
    ['', /JSON/], ['[]', /object/], ['null', /object/], ['{}', /fields/],
    [route([0, 1, 2, 3], { length: 7 }), /fields/],
    [route([0, 1, 2, 3], { instance: 'elsewhere' }), /fields/],
    [route([0, 1, 2, 3], { author: 'someone' }), /fields/],
    [route([0, 1, 2, 3], { id: 's005' }), /id.*s004/],
    [route([0, 1, 2, 3], { id: 's004\n' }), /id.*s004/],
    [route([0, 1, 2, 3], { id: 4 }), /id/],
    ...['', ' ', 'A'.repeat(61), 'Hello\n', ' Hello', 'Hello ', 'Hi\u202Ethere', 'Hi\u0000there',
      'a\ud800b', 'https://x.example', '<script>', 'a.example', {}, 123]
      .map((title) => [route([0, 1, 2, 3], { title }), /title/]),
    [route('0123'), /array/], [route(null), /array/],
    [route([0, 1, 2]), /exactly 4/], [route([0, 1, 2, 3, 0]), /exactly 4/],
    [route([0, 1, 2, 2]), /repeats point 2/],
    [route([0, {}, 2, 3]), /nesting/], [route([0, [], 2, 3]), /nesting/],
    ...[-1, 4, '1', true, null].map((entry) => [route([0, entry, 2, 3]), /order\[1\]/]),
  ];
  for (const [payload, reason] of cases) assert.match(verify(payload).errors[0], reason, payload);
  assert.equal(verify(route([0, 1, 2, 3], { title: 'A'.repeat(60) })).ok, true);
});

test('malformed and ambiguous JSON fails closed within the byte and depth budgets', () => {
  const good = route([0, 1, 2, 3]);
  const bad = [
    [good + '\n{}', /trailing characters/],
    [good.replace('0,1', '0,,1'), /unexpected token/],
    [good.replace('0,1', '00,1'), /expected/],
    [good.replace('0,1', '0,1,'), /unexpected token/],
    [good.replace('0,1', '0,[[1]]'), /nesting/],
    [good.replace('"title"', '"id":"s004","\\u0069d":"s004","title"'), /duplicate key/],
    [good.replace('"title"', '"__proto__":null,"title"'), /forbidden key/],
    [good.replace('"title"', '"constructor":null,"title"'), /forbidden key/],
    [good.replace('"title"', '"prototype":null,"title"'), /forbidden key/],
    [good + ' '.repeat(4097 - good.length), /too large to verify/],
    ...['-0', '1.0', '1.5', '1e0', '1e999', '1e-999', '1.00000000000000001',
      '9007199254740992', '1' + '0'.repeat(80)].map((value) => [
      good.replace('0,1,2', `0,${value},2`), /integer|expected/,
    ]),
  ];
  for (const [payload, reason] of bad) assert.match(verify(payload).errors[0], reason, payload.slice(0, 100));
  assert.equal(verify(good + ' '.repeat(4096 - good.length)).ok, true);
  assert.match(verify(good + 'é'.repeat(2048)).errors[0], /too large to verify/);
});

test('a merged cycle is the same from every start and direction, even with a reordered instance', () => {
  const prior = { id: 's003', points: [square[2], square[1], square[0], square[3]], order: [0, 1, 2, 3] };
  const base = [0, 1, 2, 3];
  for (let start = 0; start < base.length; start++) {
    const rotated = base.slice(start).concat(base.slice(0, start));
    for (const order of [rotated, [...rotated].reverse()]) {
      assert.match(verify(route(order), square, 100, [prior]).errors[0], /same cycle.*s003/);
    }
  }
  assert.equal(verify(route([0, 2, 1, 3]), square, 100, [prior]).ok, true);
  assert.equal(verify(route(base), square.map(([x, y]) => [x + 1, y]), 100, [prior]).ok, true);
});

function oracle(points, order, target, prior = []) {
  if (order.length !== points.length ||
      [...order].sort((a, b) => a - b).some((value, index) => value !== index)) {
    return { ok: false, length: undefined };
  }
  const edges = [];
  let length = 0;
  for (let i = 0; i < order.length; i++) {
    const [a, b] = [points[order[i]], points[order[(i + 1) % order.length]]];
    const square = (BigInt(a[0]) - BigInt(b[0])) ** 2n + (BigInt(a[1]) - BigInt(b[1])) ** 2n;
    // Build the integer square root from high bits to low. Round by comparing
    // distances from sqrt's floor to the half-integer, in rational arithmetic.
    let floor = 0n;
    for (let bit = 21n; bit >= 0n; bit--) {
      const next = floor + (1n << bit);
      if (next * next <= square) floor = next;
    }
    length += Number(4n * square > (2n * floor + 1n) ** 2n ? floor + 1n : floor);
    edges.push([a.join(','), b.join(',')].sort().join('/'));
  }
  const same = prior.some((other) => {
    const oldEdges = new Set(other.order.map((p, i) => [
      other.points[p].join(','), other.points[other.order[(i + 1) % other.order.length]].join(','),
    ].sort().join('/')));
    return oldEdges.size === edges.length && edges.every((edge) => oldEdges.has(edge));
  });
  return { ok: length <= target && !same, length };
}

test('independent BigInt geometry, sorted permutation and edge-set oracle agrees on 900 generated small cases', () => {
  let state = 0x10203040;
  const draw = (n) => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) >>> 8) % n;
  for (let i = 0; i < 900; i++) {
    const n = 3 + draw(10);
    const points = Array.from({ length: n }, (_, j) => {
      const range = i % 4 === 0 ? 2_000_001 : 501;
      const half = (range - 1) / 2;
      return [-half + Math.floor((range / n) * j) + draw(Math.floor(range / n)), draw(range) - half];
    });
    const order = points.map((_, j) => j);
    for (let k = n - 1; k > 0; k--) {
      const j = draw(k + 1);
      [order[k], order[j]] = [order[j], order[k]];
    }
    const length = oracle(points, order, Infinity).length;
    const shift = draw(n);
    const prior = i % 5 === 0 ? [{ id: 's003', points, order: order.slice(shift).concat(order.slice(0, shift)).reverse() }] : [];
    if (i % 7 === 0) order[0] = order[1];
    if (i % 11 === 0) order[0] = n;
    if (i % 13 === 0) order.pop();
    const target = length + (i % 3) - 1;
    const expected = oracle(points, order, target, prior);
    const result = verify(route(order), points, target, prior);
    assert.equal(result.stats?.length, expected.length, `length in case ${i}`);
    assert.equal(result.ok, expected.ok, `acceptance in case ${i}`);
  }
});
