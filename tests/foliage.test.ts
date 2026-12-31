/// <reference types="node" />
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { SPECIES } from '../src/flora/species.ts';
import { createGround } from '../src/frontends/audio/ground.ts';
import { FLOWERS, LEAVES, type Cut } from '../src/frontends/webgpu/cuts.ts';
import { CUTS, FOLIAGE, SPRIGS, writeFoliage } from '../src/frontends/webgpu/foliage.ts';
import { SHEET_FLOATS, TUFTS, writeSheets } from '../src/frontends/webgpu/sprigs.ts';
import { readLand, readTrees } from './land.ts';

const cuts = Object.entries<Cut>({ ...LEAVES, ...FLOWERS });

await test('the edge of every leaf goes from its foot to its tip, and stays inside its sprig', () => {
  for (const [name, { edge, petals, set }] of cuts) {
    // Pines, ferns, tassels and flowers with petals are drawn in ways of their own
    if (!edge) {
      assert.ok(petals || ['needles', 'fronds', 'tassel'].includes(set), `${name} has no shape`);
      continue;
    }
    const along = edge.map(([a]) => a);
    assert.ok(Math.min(...along) > -0.01 && Math.max(...along) < 1.01, `${name} runs off its length`);
    assert.ok(Math.max(...along) > 0.99, `${name} is too short`);
    for (const [, out] of edge) assert.ok(out >= 0 && out < 0.8, `${name} is ${out} wide`);
    assert.ok(edge[0]![1] < 0.02 && edge.at(-1)![1] < 0.02, `${name} is open at an end`);
  }
});

await test('no two plants have leaves of the same shape', () => {
  const shapes = SPECIES.map((name) => JSON.stringify(LEAVES[name]));
  assert.equal(new Set(shapes).size, SPECIES.length);
});

await test('there is a picture of every sprig, and no more of them than every phone can keep', () => {
  const { sheets } = writeSheets();
  assert.equal(CUTS.length, SPECIES.length * SPRIGS + Object.keys(FLOWERS).length);
  assert.equal(sheets.length, (CUTS.length + TUFTS) * SHEET_FLOATS);
  assert.ok(sheets.every(Number.isFinite));
  // The most layers that a texture has wherever there is WebGPU
  assert.ok(CUTS.length + TUFTS <= 256);
  assert.equal(writeFoliage().match(/return Foliage/g)!.length, SPECIES.length);
});

await test('every flower is on some plant', () => {
  const worn = new Set(SPECIES.map((name) => FOLIAGE[name].bloom?.cut));
  for (const name of Object.keys(FLOWERS))
    assert.ok(worn.has(name as never), `nothing wears ${name}`);
});

await test('plants stand here as they were planted', () => {
  const planted = readFileSync(new URL('../scripts/flora/undergrowth.py', import.meta.url), 'utf8');
  for (const [list, habit] of [
    ['STEMMED', 'stem'],
    ['ROSETTES', 'rosette'],
  ] as const) {
    const names = planted.match(new RegExp(`^${list} = \\((.*)\\)$`, 'm'))![1]!.match(/\w+/g)!;
    const here = SPECIES.filter((name) => FOLIAGE[name].habit === habit);
    assert.deepEqual([...names].sort(), [...here].sort());
  }
});

await test('everything that was seen by the pool in May grows there, and what is tender keeps off the paving', async () => {
  const land = await readLand();
  const ground = createGround(land);
  const { leaves } = await readTrees(land);
  const [x, , z, kind] = leaves.columns;
  const { west, north } = land.area;
  const many = new Map<string, number>();
  for (let i = 0; i < kind.length; i++) {
    const name = SPECIES[kind[i]!]!;
    many.set(name, (many.get(name) ?? 0) + 1);
    if (!['ivy', 'fern', 'christmasFern', 'mayapple', 'bluebell'].includes(name)) continue;
    const [a, b] = [west + x[i]! / 16, north + z[i]! / 16];
    assert.notEqual(ground.surfaceAt(a, b), 'paving', `${name} at ${a}, ${b}`);
  }
  for (const name of SPECIES) assert.ok((many.get(name) ?? 0) > 20, `hardly any ${name}`);
});
