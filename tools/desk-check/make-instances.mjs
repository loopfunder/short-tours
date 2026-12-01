#!/usr/bin/env node
// The geometry is original. Every sample is integer, including the jitter.
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const ellipse = (cx, cy, rx, ry) => (x, y) =>
  ((x - cx) * ry) ** 2 + ((y - cy) * rx) ** 2 <= (rx * ry) ** 2;
const union = (...members) => (x, y) => members.some((has) => has(x, y));
const subtract = (shape, hole) => (x, y) => shape(x, y) && !hole(x, y);

function polygon(list) {
  const corners = list.split(' ').map((pair) => pair.split(',').map(Number));
  return (x, y) => {
    let inside = false;
    for (let i = 0; i < corners.length; i++) {
      const [ax, ay] = corners[i];
      const [bx, by] = corners[(i + 1) % corners.length];
      if ((ay > y) === (by > y)) continue;
      const side = (x - ax) * (by - ay) - (bx - ax) * (y - ay);
      if (by > ay ? side < 0 : side > 0) inside = !inside;
    }
    return inside;
  };
}

const wing = polygon('496,456 453,352 337,250 162,202 65,242 94,362 173,486 287,522 203,571 171,713 237,782 351,741 441,641 494,536');
const antenna = polygon('500,430 453,273 376,203 393,173 478,247 514,415');
const moth = (x, y) => wing(x, y) || wing(1000 - x, y) || antenna(x, y) || antenna(1000 - x, y) ||
  ellipse(500, 495, 45, 179)(x, y);

const ring = ellipse(500, 500, 386, 90);
const ringHole = ellipse(500, 500, 326, 50);
const planet = ellipse(500, 500, 197, 197);
const orbit = (x, y) => {
  const rise = y + Math.floor((x - 500) * 3 / 8);
  if (ring(x, rise) && !ringHole(x, rise)) return true;
  if (!planet(x, y) || (rise > 488 && rise < 627)) return false;
  return y < 527 || y > 550;
};

const petals = union(ellipse(500, 249, 99, 164), ellipse(703, 362, 142, 78),
  ellipse(703, 548, 142, 78), ellipse(500, 660, 99, 164),
  ellipse(297, 548, 142, 78), ellipse(297, 362, 142, 78));
const bloom = union(petals, subtract(ellipse(500, 455, 85, 85), ellipse(500, 455, 44, 44)));

const star = '500,90 592,369 887,369 648,542 740,821 500,648 260,821 352,542 113,369 408,369';
const shells = [360, 280, 200, 120].map((radius, i) => subtract(
  ellipse(500 + i * 37, 497, radius, radius - 20),
  ellipse(500 + i * 37, 497, radius - 36, radius - 56),
));

const SHAPES = {
  orrery: ['Orrery', 'A banded planet with a tilted ring passing across its disc.', orbit],
  moth: ['Lunar Moth', 'A moth with paired upper and lower wings, a slim body and two antennae.', moth],
  bloom: ['Sixfold Bloom', 'Six broad petals arranged around an open center.', bloom],
  kite: ['Paper Kite', 'A diamond kite with a bent, ribbon-like tail.', polygon('500,105 769,339 507,677 588,749 521,844 570,899 541,931 462,848 530,752 458,682 231,339')],
  fern: ['Fern Frond', 'A tapering central stem with paired leaflets.', union(
    polygon('466,885 480,293 521,175 502,885'),
    ...Array.from({ length: 5 }, (_, i) => {
      const y = 382 + 88 * i;
      const x = 305 - 25 * i;
      return union(polygon(`485,${y + 25} ${x},${y - 55} ${x - 51},${y - 31} ${x + 62},${y + 65} 488,${y + 78}`),
        polygon(`511,${y + 25} ${1000 - x},${y - 55} ${1051 - x},${y - 31} ${938 - x},${y + 65} 508,${y + 78}`));
    }),
  )],
  shell: ['Chambered Shell', 'Nested arcs wind inward through a chambered shell.', (x, y) =>
    shells.some((has, i) => has(x, y) && (y < 495 || x > 500 + i * 37)) || ellipse(625, 505, 49, 49)(x, y)],
  glass: ['Hourglass', 'Two tapered bulbs share a narrow neck between horizontal bars.', union(
    polygon('214,133 786,133 786,182 214,182'),
    polygon('214,818 786,818 786,867 214,867'),
    subtract(polygon('274,197 726,197 671,329 532,500 671,671 726,801 274,801 329,671 468,500 329,329'),
      polygon('327,233 673,233 626,312 500,465 374,312')),
  )],
  comet: ['Passing Comet', 'A round nucleus leads three long, tapering tails.', union(
    ellipse(682, 623, 133, 133),
    polygon('125,164 709,484 569,561 264,271'),
    polygon('158,396 541,572 526,625 371,566'),
    polygon('268,595 542,649 572,723 387,677'),
  )],
  cup: ['Night Cup', 'An open cup with a loop handle and three rising lines of steam.', union(
    polygon('181,454 680,454 641,650 551,769 315,769 229,646'),
    subtract(ellipse(690, 568, 145, 114), ellipse(695, 566, 90, 62)),
    polygon('164,811 755,811 719,851 201,851'),
    polygon('318,391 276,285 326,204 307,144 351,139 371,218 321,283 361,368'),
    polygon('453,395 412,295 469,195 446,125 494,120 517,209 457,296 497,376'),
    polygon('589,388 555,298 603,233 589,186 635,177 651,244 602,314 627,374'),
  )],
  sail: ['Late Sail', 'Two triangular sails rise above a shallow boat and its wake.', union(
    polygon('474,111 474,641 156,641'), polygon('516,234 742,641 516,641'),
    polygon('146,683 855,683 717,789 294,789'), polygon('269,828 746,828 693,866 301,866'),
  )],
  crown: ['North Star', 'A five-point star with a smaller star-shaped opening.', subtract(polygon(star),
    polygon('500,297 542,425 677,425 568,505 609,633 500,554 391,633 432,505 323,425 458,425'))],
  wave: ['Breaking Wave', 'Two curving bands wrap around an open center before reaching the shore.', union(
    (x, y) => x < 773 && y < 662 && y > 162 && ellipse(486, 533, 318, 305)(x, y) && !ellipse(521, 554, 210, 219)(x, y),
    polygon('149,619 280,670 413,739 591,766 850,721 764,797 562,826 367,798 237,740'),
    polygon('589,284 782,343 819,417 747,395 699,413 632,372'),
  )],
  lantern: ['Window Lantern', 'A small lantern with a loop at the top and an open diamond in its center.', union(
    subtract(ellipse(500, 159, 85, 78), ellipse(500, 159, 48, 45)),
    polygon('317,329 398,245 602,245 683,329'),
    subtract(polygon('278,365 722,365 682,755 318,755'), polygon('500,400 640,557 500,713 360,557')),
    polygon('287,785 713,785 663,853 337,853'),
  )],
};

export const TIERS = ['bronze', 'silver', 'gold'];
const challenges = ['kite', 'fern', 'shell', 'glass', 'comet', 'cup', 'sail', 'crown', 'wave', 'lantern'];
const starter = ['orrery', 'moth', 'bloom'];
const capFor = { seed: 576, bronze: 104, silver: 228, gold: 540 };

function hash(n) {
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  return (n ^ (n >>> 16)) >>> 0;
}

function sample(has, spacing, salt) {
  const points = [];
  const jitter = Math.floor(spacing / 3);
  const span = 2 * jitter + 1;
  for (let row = 0; row * spacing < 1000; row++) {
    for (let col = 0; col * spacing < 1000; col++) {
      const value = hash(salt * 5003 + row * 419 + col * 11);
      const x = col * spacing + (value % span) - jitter;
      const y = row * spacing + ((value >>> 16) % span) - jitter;
      if (has(x, y)) points.push([x, y]);
    }
  }
  return points;
}

export function makeInstances() {
  const combinations = [...starter.map((name) => [name, 'seed']),
    ...TIERS.flatMap((tier) => challenges.map((name) => [name, tier]))];
  return combinations.map(([name, tier], i) => {
    const [title, description, has] = SHAPES[name];
    const id = `s${String(i + 1).padStart(3, '0')}`;
    const cap = capFor[tier];
    let points;
    for (let spacing = 11; spacing <= 100; spacing++) {
      points = sample(has, spacing, i + 1);
      if (points.length <= cap) break;
    }
    if (points.length < cap * 0.8 || points.length > cap) throw new Error(`unexpected sample count for ${id}: ${points.length}`);
    return { id, tier, name: `${name}-${tier}`, data: { title, description, points } };
  });
}

function main() {
  const dir = new URL('../../instances/', import.meta.url);
  mkdirSync(dir, { recursive: true });
  for (const { name, data } of makeInstances()) {
    writeFileSync(new URL(`${name}.json`, dir), `${JSON.stringify(data)}\n`);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
