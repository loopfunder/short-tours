#!/usr/bin/env node
// Trusted base-branch verifier. The gate extracts only a data file into scratch.
import { createHash } from 'node:crypto';
import { lstatSync, realpathSync, statSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { craftFailure, profileDistance, routeCraft, routeProfile } from './lib/route-quality.mjs';
import { tourLength } from '../../src/distance.js';
import { parseStrictJson } from './lib/strict-json.mjs';
import { decodeUtf8, finish, readBoundedFile as readLimitedFile, safeText, summary } from './lib/common.mjs';

export const MAX_BYTES = 4096;
export const MAX_POINTS = 768;
export const MAX_COORDINATE = 1_000_000;
const MAX_TARGET = MAX_POINTS * 3_000_000;
const MAX_BASE_BYTES = 65_536;
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
export const IDS = Object.freeze(Array.from({ length: 33 }, (_, i) => `s${String(i + 1).padStart(3, '0')}`));
const ids = new Set(IDS);
const instanceName = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const titlePattern = /^[A-Za-z0-9](?:[A-Za-z0-9 -]{0,58}[A-Za-z0-9])?$/;

function reject(reason, stats = null) {
  return { ok: false, errors: [reason], stats };
}

export function readBoundedFile(path, limit = MAX_BYTES) {
  return readLimitedFile(path, limit);
}

function jsonBase(file) {
  const parsed = decodeUtf8(readBoundedFile(file, MAX_BASE_BYTES));
  if (parsed.reason) throw new Error(parsed.reason);
  return parseStrictJson(parsed.text, { maxDepth: 5, maxLength: MAX_BASE_BYTES, integerTokens: true });
}

function objectWithKeys(value, keys) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));
}

const qualityBounds = {
  min_points: [3, MAX_POINTS], axis_support: [0, 64], max_crossings: [0, MAX_POINTS ** 2],
  max_gain: [0, MAX_TARGET], min_distance: [1, 100],
};

function validQuality(value) {
  return objectWithKeys(value, Object.keys(qualityBounds)) &&
    Object.entries(qualityBounds).every(([name, [low, high]]) =>
      Number.isInteger(value[name]) && value[name] >= low && value[name] <= high);
}

export function readLegacy(specsDir) {
  const records = jsonBase(resolve(specsDir, '../legacy.json'));
  if (!records || typeof records !== 'object' || Array.isArray(records) ||
      !Object.entries(records).every(([id, hash]) => ids.has(id) && typeof hash === 'string' && /^[a-f0-9]{64}$/.test(hash))) {
    throw new Error('invalid base legacy digest list');
  }
  return records;
}

export function archived(records, id, text) {
  return Object.hasOwn(records, id) && createHash('sha256').update(text).digest('hex') === records[id];
}

export function loadItem(specsDir, itemId) {
  if (!ids.has(itemId)) throw new Error('select a slot from s001 to s033');
  const slot_path = `tours/${itemId}.json`;
  let item;
  try {
    item = jsonBase(join(specsDir, `${itemId}.json`));
  } catch (error) {
    throw new Error(`could not read base item desk/items/${itemId}.json (${error.code ?? error.message})`);
  }
  if (item?.item_id !== itemId || item.slot_path !== slot_path) {
    throw new Error(`base item ${itemId} must name itself and slot ${slot_path}`);
  }
  const { spec } = item;
  if (!objectWithKeys(spec, ['instance', 'max_length', 'quality']) || !validQuality(spec.quality) ||
      typeof spec.instance !== 'string' || spec.instance.length > 48 ||
      spec.instance.trim() !== spec.instance || !instanceName.test(spec.instance) ||
      !Number.isSafeInteger(spec.max_length) || spec.max_length < 1 || spec.max_length > MAX_TARGET) {
    throw new Error(`base item ${itemId} needs a valid instance and positive integer max_length (at most ${MAX_TARGET})`);
  }
  let instance;
  try {
    instance = jsonBase(resolve(specsDir, '../../instances', `${spec.instance}.json`));
  } catch (error) {
    throw new Error(`could not read base instance ${spec.instance} (${error.code ?? error.message})`);
  }
  const { points, title, description } = instance ?? {};
  if (!objectWithKeys(instance, ['title', 'description', 'points']) ||
      typeof title !== 'string' || !title || title.length > 60 ||
      typeof description !== 'string' || !description || description.length > 240 ||
      !Array.isArray(points) || points.length < 3 || points.length > MAX_POINTS) {
    throw new Error(`base instance ${spec.instance} needs a title, description and 3 to ${MAX_POINTS} points`);
  }
  validateGeometry(points, `base instance ${spec.instance}`);
  return { slot_path, quality: spec.quality, detail: item.detail, check_kind: item.check_kind, points_value: item.points, points, title, description, target: spec.max_length };
}

function validateGeometry(points, label) {
  if (!Array.isArray(points) || points.length < 3 || points.length > MAX_POINTS) {
    throw new Error(`${label} must contain 3 to ${MAX_POINTS} points`);
  }
  const seen = new Set();
  for (const point of points) {
    if (!Array.isArray(point) || point.length !== 2 ||
        ![point[0], point[1]].every((n) => Number.isSafeInteger(n) && Math.abs(n) <= MAX_COORDINATE)) {
      throw new Error(`${label} must use integer x and y coordinates within ±${MAX_COORDINATE}`);
    }
    const key = point.join(',');
    if (seen.has(key)) throw new Error(`${label} repeats a point (${key})`);
    seen.add(key);
  }
}

function parseOrder(text, expectedId, count) {
  if (typeof text !== 'string') throw new Error('submit a UTF-8 JSON file');
  if (text.length > MAX_BYTES || Buffer.byteLength(text, 'utf8') > MAX_BYTES) throw new Error(`file is too large to verify (max ${MAX_BYTES} bytes)`);
  let data;
  try {
    data = parseStrictJson(text, { maxDepth: 2, maxLength: MAX_BYTES, integerTokens: true });
  } catch (error) {
    // A duplicate key can itself contain arbitrary text. Logs use only a fixed
    // diagnostic and the parser's own offset for that case.
    const reason = error.message.startsWith('duplicate key')
      ? `duplicate key${error.message.match(/ at character [0-9]+$/)?.[0] ?? ''}`
      : error.message;
    throw new Error(`invalid JSON: ${reason}`);
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('submit one JSON object');
  if (!objectWithKeys(data, ['id', 'title', 'order'])) throw new Error('use exactly three fields: id, title and order');
  if (!ids.has(expectedId) || data.id !== expectedId) throw new Error(`id must be the slot id ${safeText(expectedId, 10)}`);
  if (typeof data.title !== 'string' || data.title.trim() !== data.title || !titlePattern.test(data.title)) {
    throw new Error('title must be 1 to 60 ASCII letters, digits, spaces or hyphens, and start and end with a letter or digit');
  }
  validatePermutation(data.order, count);
  return data;
}

function validatePermutation(order, count) {
  if (!Array.isArray(order)) throw new Error('order must be an array of point indices');
  if (order.length !== count) throw new Error(`order must contain exactly ${count} point indices, without repeating the start at the end`);
  const visited = new Uint8Array(count);
  for (let i = 0; i < count; i++) {
    const index = order[i];
    if (!Number.isInteger(index) || index < 0 || index >= count) {
      throw new Error(`order[${i}] must be an integer from 0 to ${count - 1}`);
    }
    if (visited[index]) throw new Error(`order[${i}] repeats point ${index}; visit each point once`);
    visited[index] = 1;
  }
}

// Unique coordinates give one unambiguous start. The smaller of its two
// neighbours fixes the direction. Work is linear and the key is collision-free.
function cycleKey(points, order) {
  const compare = (a, b) => points[a][0] - points[b][0] || points[a][1] - points[b][1];
  const n = order.length;
  let start = 0;
  for (let i = 1; i < n; i++) if (compare(order[i], order[start]) < 0) start = i;
  const forward = compare(order[(start + 1) % n], order[(start - 1 + n) % n]) < 0;
  const slots = [];
  for (let i = 0; i < n; i++) {
    slots.push(points[order[(start + n + (forward ? i : -i)) % n]].join(','));
  }
  return slots.join(';');
}

export function checkTour(text, { expectedId, points, target, quality, historical = false, existing = [] } = {}) {
  if (!Array.isArray(points) || points.length < 3 || points.length > MAX_POINTS ||
      !Number.isSafeInteger(target) || target < 1 || target > MAX_TARGET) {
    return reject('invalid point count or length target on base');
  }
  if (!Array.isArray(existing)) return reject('invalid merged catalog');
  if (existing.length > IDS.length) return reject('merged catalog is too large to verify');
  let data;
  try {
    validateGeometry(points, 'base point set');
    data = parseOrder(text, expectedId, points.length);
  } catch (error) {
    return reject(error.message);
  }
  const stats = { points: points.length, length: tourLength(points, data.order), target };
  if (stats.length > target) return reject(`tour length ${stats.length} exceeds target ${target}; shorten it by at least ${stats.length - target}`, stats);
  const key = cycleKey(points, data.order);
  if (quality && !validQuality(quality)) return reject('invalid base quality limits', stats);
  if (quality && !historical) {
    const reason = craftFailure(points.length, routeCraft(points, data.order), quality);
    if (reason) return reject(reason, stats);
  }
  const profile = quality && routeProfile(points, data.order);
  const minDistance = historical ? 0 : quality?.min_distance ?? 0;
  for (const other of existing) {
    if (!other || !ids.has(other.id)) return reject('invalid merged tour record');
    // The registry caches keys from previously successful judgements. Raw
    // comparison records also enter through the public in-memory API.
    let priorKey = other.key;
    let peerProfile = other.profile;
    if (priorKey === undefined) {
      try {
        validateGeometry(other.points, 'merged point set');
        validatePermutation(other.order, other.points.length);
        priorKey = cycleKey(other.points, other.order);
        if (profile) peerProfile = routeProfile(other.points, other.order);
      } catch (error) {
        return reject(`invalid merged tour ${other.id}: ${error.message}`);
      }
    } else if (typeof priorKey !== 'string' || !priorKey.length) {
      return reject('invalid merged cycle key');
    }
    if (priorKey === key) {
      return reject(`same cycle as tours/${other.id}.json; changing the start or direction does not make a new tour`, stats);
    }
    if (profile) {
      const peerMinimum = other.minDistance ?? 0;
      if (!(peerProfile instanceof Float64Array) || peerProfile.length !== profile.length ||
          !peerProfile.every(v => Number.isFinite(v) && v >= 0 && v <= 1) ||
          !Number.isInteger(peerMinimum) || peerMinimum < 0 || peerMinimum > 100) {
        return reject('invalid merged route profile or distance requirement', stats);
      }
      const reason = distanceFailure(profile, peerProfile, other.id, Math.max(minDistance, peerMinimum));
      if (reason) return reject(reason, stats);
    }
  }
  return { ok: true, errors: [], data, stats, key, profile, minDistance };
}

function distanceFailure(a, b, id, required) {
  const score = profileDistance(a, b);
  if (score < required) return `route distance to tours/${id}.json is ${score.toFixed(2)}%, this pair needs ${required}% (short by ${(required - score).toFixed(2)}%)`;
}

function submissionText(file, gate) {
  const bytes = readBoundedFile(file);
  if (gate && (gate.bytes !== bytes.length || gate.sha256 !== createHash('sha256').update(bytes).digest('hex'))) {
    throw new Error('extracted submission does not match the gate record');
  }
  const decoded = decodeUtf8(bytes);
  if (decoded.reason) throw new Error(decoded.reason);
  return decoded.text;
}

export function checkTourFile(file, { itemId, specsDir, existingDir, gate, published = false } = {}) {
  try {
    const item = loadItem(specsDir, itemId);
    const text = submissionText(file, gate);
    const records = readLegacy(specsDir);
    const here = realpathSync(file);
    const catalog = realpathSync(existingDir);
    const historical = published && !gate && here === join(catalog, itemId + '.json') && archived(records, itemId, text);
    const result = checkTour(text, { expectedId: itemId, ...item, historical });
    if (!result.ok) return result;

    if (!statSync(existingDir).isDirectory()) throw new Error('merged tours path must be a directory');
    // Only these 33 paths can ever enter the gallery. Ignore the generated
    // index. A corrupt in-scope base entry fails closed.
    for (const id of IDS) {
      const path = join(existingDir, `${id}.json`);
      if (!lstatSync(path, { throwIfNoEntry: false })) continue;
      if (!gate && id === itemId && join(catalog, `${id}.json`) === here) continue;
      try {
        const peerText = submissionText(path);
        const merged = checkTour(peerText, { expectedId: id, ...loadItem(specsDir, id), historical: archived(records, id, peerText) });
        if (!merged.ok) throw new Error(merged.errors[0]);
        if (merged.key === result.key) return reject(`same cycle as tours/${id}.json; changing the start or direction does not make a new tour`, result.stats);
        const reason = distanceFailure(result.profile, merged.profile, id, Math.max(result.minDistance, merged.minDistance));
        if (reason) return reject(reason, result.stats);
      } catch (error) {
        throw new Error(`could not verify merged tours/${id}.json (${error.code ?? error.message})`);
      }
    }
    return result;
  } catch (error) {
    return reject(error.code ? `could not read required check data (${error.code})` : safeText(error.message));
  }
}

export function tourVerdict(result, item_id) {
  const stats = result.stats;
  return {
    stage: 'tour', accepted: result.ok, item_id, reason: result.errors[0], stats,
    summary: stats && `${item_id} (${stats.points} points, length ${stats.length} / target ${stats.target})`,
  };
}

function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      gate: { type: 'string' }, out: { type: 'string' }, id: { type: 'string' },
      existing: { type: 'string' }, specs: { type: 'string' },
    },
  });
  const out = values.out ? resolve(values.out) : null;
  const done = (verdict) => {
    summary(`### desk-check: tour ${verdict.accepted ? 'accepted' : 'rejected'}${verdict.summary ? `\n\n${verdict.summary}` : ''}`);
    process.exitCode = finish(out, verdict);
  };
  let file = positionals[0];
  let itemId = values.id ?? basename(file ?? '', '.json');
  let gate;
  if (values.gate) {
    try {
      gate = JSON.parse(readBoundedFile(values.gate, 4096).toString('utf8'));
      itemId = gate?.item_id;
      if (!ids.has(itemId) || gate.path !== `tours/${itemId}.json`) throw new Error('invalid slot in gate record');
      if (gate.kind === 'remove') {
        return done({ stage: 'tour', kind: 'remove', accepted: true, item_id: itemId, summary: `removal of ${gate.path} by the desk` });
      }
      if (gate.kind !== 'add' || gate.file !== 'submission.json') throw new Error('invalid addition in gate record');
      if (!values.specs || !values.existing || !out) throw new Error('gate mode requires fixed base --existing and --specs paths and --out');
      file = join(dirname(values.gate), 'submission.json');
    } catch (error) {
      return done(tourVerdict(reject(`bad gate record: ${error.code ?? error.message}`), itemId));
    }
  }
  if (!file || positionals.length > 1) {
    console.log('usage: node tools/desk-check/tour.mjs <tour.json> [--id s004] [--existing tours] [--specs desk/items]');
    process.exitCode = 2;
    return;
  }
  if (!gate && values.id === undefined && basename(file) !== `${itemId}.json`) {
    return done(tourVerdict(reject('use the slot file name ending in .json'), itemId));
  }
  const result = checkTourFile(file, {
    itemId, specsDir: values.specs ?? join(ROOT, 'desk/items'), existingDir: values.existing ?? join(ROOT, 'tours'), gate,
  });
  return done(tourVerdict(result, itemId));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
