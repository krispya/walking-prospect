/// <reference types="node" />
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import type { LimbColumns } from '../src/flora/limbs.ts';
import { SPECIES } from '../src/flora/species.ts';
import {
  bendLimbs,
  dot,
  followLimb,
  SWELLING,
  toward,
  type Way,
} from '../src/frontends/webgpu/boughs.ts';
import { LEAF_WORDS } from '../src/frontends/webgpu/crowns.ts';
import { LIMB_WORDS } from '../src/frontends/webgpu/meshes/plants.ts';
import { gatherWood, growTwigs, ownerOf } from '../src/frontends/webgpu/twigs.ts';
import { finish } from '../src/stream/breather.ts';
import { readLand, readTrees } from './land.ts';

type Place = readonly [number, number, number];
type Twig = { run: Way; out: Way; foot: number; tip: number };
type Limb = { from: Place; to: Place; foot: number; tip: number; kind: number; tree: number };

/** Limbs as growLimbs lays them out, and bent, with which tree each is of. */
function bend(limbs: readonly Limb[]) {
  const words = new Uint16Array(limbs.length * LIMB_WORDS);
  for (const [i, { from, to, foot, tip, kind }] of limbs.entries()) {
    const end = ([x, y, z]: Place, radius: number) => [x * 64, y * 256, z * 64, radius * 8192];
    words.set([...end(from, foot), ...end(to, tip), kind, 0], i * LIMB_WORDS);
  }
  const owners = limbs.map(({ kind, tree }) => ownerOf(kind, tree));
  finish(bendLimbs(words, owners));
  return { words, owners };
}

/** The wood that is near enough to the walk or the trail to be looked at. */
async function readNearWood() {
  const land = await readLand();
  const { limbs } = await readTrees(land);
  const [ax, ay, az, bx, by, bz, foot, tip, kind, tree] = limbs.columns as LimbColumns;
  const { west, north } = land.area;
  return Array.from(kind, (_, i): Limb => ({
    from: [ax[i]! / 32, ay[i]! / 32, az[i]! / 32],
    to: [bx[i]! / 32, by[i]! / 32, bz[i]! / 32],
    foot: foot[i]! / 1000,
    tip: tip[i]! / 1000,
    kind: kind[i]!,
    tree: tree[i]!,
  })).filter(({ from: [x, , z] }) =>
    land.ways.some((way) => way.nearest(west + x, north + z).across < 25)
  );
}

/** Whether a length begins where the one before it ends. */
const goesOn = (before: Limb | undefined, limb: Limb) =>
  before?.to.join() === limb.from.join() && before.tree === limb.tree && before.kind === limb.kind;
const degrees = (cosine: number) => (Math.acos(Math.min(1, Math.max(-1, cosine))) * 180) / Math.PI;
const wayOf = ({ from, to }: Limb) => toward(to[0] - from[0], to[1] - from[1], to[2] - from[2]);

await test('a bough goes round its bends, with no elbow at a joint and no hook between two', async () => {
  const limbs = await readNearWood();
  const { words } = bend(limbs);
  let joints = 0;
  for (const [i, limb] of limbs.entries()) {
    const line = followLimb(words, i * LIMB_WORDS);
    if (!line.long) continue;
    const where = `the ${SPECIES[limb.kind]} at ${limb.from.join()}`;
    for (const [t, end] of [limb.from, limb.to].entries())
      assert.ok(Math.hypot(...line.at(t).map((v, k) => v - end[k]!)) < 0.03, `${where} moved`);
    let turns = 0;
    for (let k = 0; k < 4; k++) turns += degrees(dot(line.way(k / 4), line.way((k + 1) / 4)));
    assert.ok(turns < 80, `${where} turns through ${turns.toFixed(0)} degrees in one length`);
    const before = limbs[i - 1];
    // Where it forks the thinner of the two leaves the other, as a bough does
    const isFork = (words[i * LIMB_WORDS + 8]! & SWELLING) !== 0;
    if (!goesOn(before, limb) || isFork || dot(wayOf(before!), wayOf(limb)) < 0.4) continue;
    joints++;
    const last = followLimb(words, (i - 1) * LIMB_WORDS);
    if (!last.long) continue;
    const off = degrees(dot(last.way(1), line.way(0)));
    assert.ok(off < 6, `${where} has an elbow of ${off.toFixed(0)} degrees`);
  }
  assert.ok(joints > 5000, `only ${joints} joints`);
});

await test('a bough sets out along the one it grows on, thicker than it goes on', () => {
  const trunk = { from: [5, 0, 5], to: [5, 8, 5], foot: 0.2, tip: 0.15, kind: 3, tree: 1 } as const;
  const bough = {
    from: [5, 4, 5],
    to: [8, 4.5, 5],
    foot: 0.05,
    tip: 0.03,
    kind: 3,
    tree: 1,
  } as const;
  const { words } = bend([trunk, bough]);
  const line = followLimb(words, LIMB_WORDS);
  assert.ok(line.way(0)[1] > wayOf(bough)[1] + 0.2, 'it does not rise with the trunk');
  assert.ok(line.way(1)[1] < line.way(0)[1], 'it does not level out');
  const foot = words[LIMB_WORDS + 3]! / 8192;
  assert.ok(foot > 0.07 && foot < 0.2, `it is ${foot} m thick where it leaves`);
  assert.equal(words[LIMB_WORDS + 8]! & 255, 3 | SWELLING);
  // The trunk goes straight up, as thick as it was
  assert.equal(words[3], Math.floor(0.2 * 8192));
  assert.ok(followLimb(words, 0).way(0.5)[1] > 0.999);
});

await test('a tree seldom parts into more than two at one place', async () => {
  const limbs = await readNearWood();
  // White pines have their boughs in tiers, and bushes come up as many stems
  const apart = ['whitePine', 'spicebush', 'viburnum', 'jetbead', 'rhododendron'];
  const starts = limbs.filter(
    (limb, i) => !goesOn(limbs[i - 1], limb) && !apart.includes(SPECIES[limb.kind]!)
  );
  const byTree = Map.groupBy(starts, ({ kind, tree }) => ownerOf(kind, tree));
  let crowded = 0;
  for (const group of byTree.values())
    for (const { from } of group) {
      const about = group.filter(
        (other) => Math.hypot(...from.map((v, k) => v - other.from[k]!)) < 0.25
      );
      if (about.length > 2) crowded++;
    }
  assert.ok(starts.length > 2000, `only ${starts.length} boughs`);
  assert.ok(
    crowded < 0.04 * starts.length,
    `${crowded} of ${starts.length} leave with two or more others`
  );
});

await test('hardly a bough ends in a hook', async () => {
  const limbs = await readNearWood();
  const boughs: Limb[][] = [];
  for (const [i, limb] of limbs.entries())
    if (goesOn(limbs[i - 1], limb)) boughs.at(-1)!.push(limb);
    else boughs.push([limb]);
  let [long, hooked] = [0, 0];
  for (const bough of boughs) {
    const whole: Limb = { ...bough[0]!, to: bough.at(-1)!.to };
    const lengthOf = ({ from, to }: Limb) => Math.hypot(...to.map((v, k) => v - from[k]!));
    if (bough.length < 2 || lengthOf(whole) < 1.2) continue;
    long++;
    // The last of it goes much the way that all of it does, or it looks like the handle of a cane from the end
    const last = bough.findLast((limb) => lengthOf(limb) > 0.15);
    if (last && degrees(dot(wayOf(last), wayOf(whole))) > 45) hooked++;
  }
  assert.ok(long > 2000, `only ${long} boughs`);
  assert.ok(hooked < 0.005 * long, `${hooked} of ${long} do`);
});

await test('a twig leaves a bough forward, and the next goes on from it without a corner', () => {
  const kind = SPECIES.indexOf('redOak');
  const { words: wood, owners } = bend([
    { from: [2, 6, 5], to: [10, 6, 5], foot: 0.08, tip: 0.02, kind, tree: 1 },
  ]);
  const clumps: Place[] = [
    [6, 6.2, 6.2],
    [6.9, 6.4, 7.3],
  ];
  const words = new Uint16Array(clumps.length * LEAF_WORDS);
  for (const [i, [x, y, z]] of clumps.entries())
    words.set([x * 64, y * 256, z * 64, kind | (30 << 8), 0, 0, 1, 0], i * LEAF_WORDS);
  finish(growTwigs(words, 0, clumps.length, finish(gatherWood(wood, owners)), () => 0));
  const signed = (byte: number) => (byte << 24) >> 24;
  const [first, second] = clumps.map((_, i) => {
    const [a, b, c, d] = words.subarray(i * LEAF_WORDS + 8, i * LEAF_WORDS + 12);
    const ways = [a!, a! >> 8, b!, c!, c! >> 8, d!].map(signed);
    return {
      run: toward(...(ways.slice(0, 3) as Way)),
      out: toward(...(ways.slice(3) as Way)),
      foot: b! >> 8,
      tip: d! >> 8,
    };
  }) as [Twig, Twig];
  const bough: Way = [1, 0, 0];
  assert.ok(degrees(dot(first.run, bough)) < 65, 'it leaves square to the bough');
  assert.ok(dot(first.out, bough) > dot(first.run, bough), 'it does not set out along the bough');
  // The second is on the end of the first, as thick as that is there, and the last comes to a point
  assert.equal(second.foot, first.tip);
  assert.ok(first.foot > first.tip && second.tip < second.foot);
  assert.ok(degrees(dot(second.out, first.run)) < 30, 'there is a corner where the next goes on');
});
