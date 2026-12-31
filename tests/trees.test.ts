/// <reference types="node" />
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import type { LimbColumns } from '../src/flora/limbs.ts';
import { SPECIES, type Species } from '../src/flora/species.ts';
import { createGround } from '../src/frontends/audio/ground.ts';
import { BELOW } from '../src/land/load.ts';
import { readLand, readTrees } from './land.ts';

/** What comes up from the ground on many stems, or on none of wood. */
const LOW: readonly Species[] = [
  'spicebush',
  'viburnum',
  'jetbead',
  'rhododendron',
  'mustard',
  'fern',
  'ivy',
  'geranium',
  'bluebell',
  'mugwort',
  'flag',
  'spatterdock',
  'bittersweet',
  'porcelainBerry',
  'goldenrod',
  'mayapple',
  'starOfBethlehem',
  'violet',
  'phlox',
  'columbine',
  'jumpseed',
  'woodAster',
  'goldenAlexanders',
  'christmasFern',
];

/** Every length of trunk or bough, in metres from where the game counts, with the radius of either end. */
async function readWood() {
  const land = await readLand();
  const { limbs } = await readTrees(land);
  const [ax, ay, az, bx, by, bz, foot, tip, kind] = limbs.columns as LimbColumns;
  const { west, north } = land.area;
  const wood = Array.from(kind, (k, i) => ({
    name: SPECIES[k]!,
    from: [west + ax[i]! / 32, ay[i]! / 32 - BELOW, north + az[i]! / 32] as const,
    to: [west + bx[i]! / 32, by[i]! / 32 - BELOW, north + bz[i]! / 32] as const,
    foot: foot[i]! / 1000,
    tip: tip[i]! / 1000,
  }));
  return { land, wood };
}

type Counted = { kind: string | null; x: number; y: number; thick: number; stump?: boolean };
/** The trees as the keepers of the park have them down, with y to the north and the thickness in centimeters. */
const census: Counted[] = JSON.parse(
  readFileSync(new URL('../scripts/land/census.json', import.meta.url), 'utf8')
);

await test('no tree grows out of a path or the slabs of the beach', async () => {
  const { land, wood } = await readWood();
  const ground = createGround(land);
  let trunks = 0;
  for (const { name, from, foot } of wood) {
    const [x, y, z] = from;
    if (LOW.includes(name) || foot < 0.06 || y > land.groundHeight(x, z) + 0.2) continue;
    trunks++;
    assert.notEqual(ground.surfaceAt(x, z), 'paving', `a ${name} at ${x}, ${z}`);
  }
  assert.ok(trunks > 400, `only ${trunks} trunks`);
});

/** What some of the kinds that were counted are called here. In step with KNOWN in scripts/flora/species.py. */
const CALLED: Record<string, Species> = {
  'Quercus rubra': 'redOak',
  'Quercus palustris': 'pinOak',
  'Quercus bicolor': 'whiteOak',
  'Liriodendron tulipifera': 'tulipTree',
  'Liquidambar styraciflua': 'sweetgum',
  'Prunus serotina': 'blackCherry',
  'Ulmus rubra': 'elm',
  'Ulmus americana': 'elm',
  'Acer rubrum': 'redMaple',
  'Acer platanoides': 'sugarMaple',
  'Fagus grandifolia': 'beech',
  'Fraxinus pennsylvanica': 'ash',
  'Tilia americana': 'linden',
  'Pinus strobus': 'whitePine',
};

await test('every tree by the walk that was counted is there, of its kind and as thick as it was', async () => {
  const { land, wood } = await readWood();
  const trunks = wood.filter(({ name, from, to }) => !LOW.includes(name) && to[1] - from[1] > 0.05);
  /**
   * Whichever trunk or bough is nearest to a point as high up as a chest, how far from it and how thick. By
   * its bark, for a bough begins inside the trunk that it is on.
   */
  const nearestTo = (x: number, z: number) => {
    const chest = land.groundHeight(x, z) + 1.3;
    let nearest = { away: Infinity, name: '', radius: 0 };
    for (const { name, from, to, foot, tip } of trunks) {
      if (from[1] > chest || to[1] < chest) continue;
      const t = (chest - from[1]) / (to[1] - from[1]);
      const [u, v] = [from[0] + (to[0] - from[0]) * t, from[2] + (to[2] - from[2]) * t];
      const away = Math.hypot(u - x, v - z);
      const radius = foot + (tip - foot) * t;
      if (away - radius < nearest.away - nearest.radius) nearest = { away, name, radius };
    }
    return nearest;
  };
  let known = 0;
  for (const { kind, x, y, thick, stump } of census) {
    if (stump || !kind || land.nearest(x, -y).across > 28) continue;
    known++;
    const { away, name, radius } = nearestTo(x, -y);
    const what = `the ${kind} at ${x}, ${-y}`;
    // One that they have in the middle of a path or in the water went to the nearest ground
    assert.ok(away < 1.6, `${what} is ${away.toFixed(1)} m off`);
    if (CALLED[kind]) assert.equal(name, CALLED[kind], what);
    const off = Math.abs(radius - thick / 200);
    assert.ok(off < 0.02 + 0.07 * (thick / 100), `${what} is ${(radius * 200).toFixed(0)} cm thick`);
  }
  assert.ok(known > 60, `only ${known} of them`);
});

await test('those that were taken down since the survey are gone', async () => {
  const { land, wood } = await readWood();
  for (const { x, y, thick, stump } of census) {
    if (!stump || !thick || land.nearest(x, -y).across > 60) continue;
    const high = land.groundHeight(x, -y) + 3;
    const standing = wood.find(
      ({ from, to, foot }) =>
        foot > thick / 400 &&
        from[1] < high &&
        to[1] > high &&
        Math.hypot(from[0] - x, from[2] + y) < 1
    );
    assert.equal(standing, undefined, `a tree stands on the stump at ${x}, ${-y}`);
  }
});
