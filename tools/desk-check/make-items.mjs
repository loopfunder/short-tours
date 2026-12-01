#!/usr/bin/env node
// Targets measured before opening the slots. The search routes are kept local.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { studies } from './route-studies.mjs';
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
const levels = {
  starter: {
    points: 1, quality: { min_points: 80, axis_support: 2, max_gain: 4, max_crossings: 0, min_distance: 8 },
    effort: { minutes: 6, model: 'light', why: 'Build a short walk, remove crossings and inspect the few remaining profitable reversals.' },
  },
  standard: {
    points: 3, quality: { min_points: 175, axis_support: 3, max_gain: 1, max_crossings: 0, min_distance: 10 },
    effort: { minutes: 15, model: 'standard', why: 'Refine a larger loop, test its closing edge and try another start if the directions cluster.' },
  },
  showcase: {
    points: 6, quality: { min_points: 425, axis_support: 6, max_gain: 0, max_crossings: 0, min_distance: 12 },
    effort: { minutes: 30, model: 'heavy', why: 'Search multiple long routes, finish every improving reversal and compare the best crossing-free candidates.' },
  },
};

export function makeItems() {
  return makeInstances().map(({ id, tier: field, name, data }, index) => {
    const tier = field === 'seed' ? ['starter', 'standard', 'showcase'][index] :
      { bronze: 'starter', silver: 'standard', gold: 'showcase' }[field];
    const { points, quality } = levels[tier];
    // Even the introductory reference has over 500 dots and a multistart target.
    const effort = field === 'seed' ? {
      minutes: 30, model: 'heavy',
      why: 'This reserved reference has a dense point field and a length cap set by comparing many settled routes.',
    } : levels[tier].effort;
    const summary = studies[index];
    const max_length = TARGETS[index];
    const slot_path = `tours/${id}.json`;
    const needs = [
      `Visit all ${data.points.length} assigned points once (tier minimum ${quality.min_points}) and close the loop.`,
      `Keep the sum of the rounded leg lengths at or below ${max_length} units.`,
      `Use all 12 direction bands with at least ${quality.axis_support} legs in each. Leave no crossing legs.`,
      `A single 2-opt reversal may save at most ${quality.max_gain} grid units.`,
      `Keep route distance at least ${quality.min_distance}% from every gallery tour and meet each active peer’s minimum.`,
    ];
    return {
      item_id: id,
      title: `${tier[0].toUpperCase() + tier.slice(1)} - ${data.title}`,
      brief: `${summary} Use the points in instances/${name}.json for this ${tier} plate.

${needs.join(' ')}

Read docs/FORMAT.md and docs/QUALITY.md. Run node tools/desk-check/local.mjs ${slot_path} and title the pull request ${id}.`,
      acceptance: `The ${tier} slot accepts one UTF-8 JSON file at ${slot_path} of at most 4096 bytes. ${needs.join(' ')} The local check must print ACCEPTED.`,
      slot_path,
      check_kind: 'auto',
      points,
      depends_on: [],
      spec: { instance: name, max_length, quality },
      detail: { summary, tier, effort, preview: `thumbs/slot-${id}.svg`, needs },
    };
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  for (const item of makeItems()) {
    writeFileSync(new URL(`../../desk/items/${item.item_id}.json`, import.meta.url), `${JSON.stringify(item, null, 2)}\n`);
  }
}
