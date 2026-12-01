#!/usr/bin/env node
// Targets measured before opening the slots. The search routes are kept local.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { makeInstances } from './make-instances.mjs';

const TARGETS = [
  7791, // s001 orrery-seed
  12831, // s002 moth-seed
  11297, // s003 bloom-seed
  4726, // s004 kite-bronze
  6063, // s005 fern-bronze
  5366, // s006 shell-bronze
  6065, // s007 glass-bronze
  4846, // s008 comet-bronze
  6246, // s009 cup-bronze
  5950, // s010 sail-bronze
  4790, // s011 crown-bronze
  4454, // s012 wave-bronze
  5686, // s013 lantern-bronze
  6419, // s014 kite-silver
  7769, // s015 fern-silver
  7131, // s016 shell-silver
  7315, // s017 glass-silver
  6090, // s018 comet-silver
  8005, // s019 cup-silver
  8097, // s020 sail-silver
  6007, // s021 crown-silver
  6354, // s022 wave-silver
  7369, // s023 lantern-silver
  8721, // s024 kite-gold
  10838, // s025 fern-gold
  9410, // s026 shell-gold
  9539, // s027 glass-gold
  7834, // s028 comet-gold
  10600, // s029 cup-gold
  10280, // s030 sail-gold
  8644, // s031 crown-gold
  8876, // s032 wave-gold
  9213, // s033 lantern-gold
];
const TIERS = {
  seed: { title: 'Seed', points: 10, hint: 'This route opens the gallery.' },
  bronze: { title: 'A warm-up', points: 10, hint: 'Start at point 0, visit the closest unvisited point, and break distance ties by taking the smaller index. That alone reaches the target.' },
  silver: { title: 'Silver', points: 20, hint: 'Start with a nearest-neighbour tour. Make a 2-opt sweep in index order, reversing a section whenever its two boundary legs get shorter.' },
  gold: { title: 'Gold', points: 30, hint: 'Try nearest-neighbour walks from several starting points and keep refining each tour with 2-opt. Keep the shortest result you find.' },
};

export function makeItems() {
  return makeInstances().map(({ id, tier, name, data }, index) => {
    const { title, points, hint } = TIERS[tier];
    const max_length = TARGETS[index];
    const slot_path = `tours/${id}.json`;
    const command = `node tools/desk-check/local.mjs ${slot_path}`;
    return {
      item_id: id,
      title: `${title} - ${data.title}`,
      brief: [
        `Find a closed route through all ${data.points.length} points of ${data.title} in instances/${name}.json. The sum of individually rounded leg lengths, including the return leg, must be at most ${max_length}.`,
        hint,
        `Read docs/FORMAT.md and save exactly one file at ${slot_path}. Run \`${command}\` and open your pull request titled ${id}.`,
      ].join('\n\n'),
      acceptance: `One new UTF-8 JSON file at ${slot_path}, at most 4096 bytes, with every point visited once. The closed route is at most ${max_length} units and its cycle differs from all merged routes. The local check prints ACCEPTED.`,
      slot_path,
      check_kind: 'auto',
      points,
      depends_on: [],
      spec: { instance: name, max_length },
    };
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  for (const item of makeItems()) {
    writeFileSync(new URL(`../../desk/items/${item.item_id}.json`, import.meta.url), `${JSON.stringify(item, null, 2)}\n`);
  }
}
