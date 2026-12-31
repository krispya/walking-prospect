/// <reference types="node" />
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { VERTEX_FLOATS } from '../src/frontends/webgpu/gpu.ts';
import { createBuilder, KINDS } from '../src/frontends/webgpu/meshes/builder.ts';
import { addCreek } from '../src/frontends/webgpu/meshes/creek.ts';
import { CREEK_LAYOUT } from '../src/frontends/webgpu/meshes/reaches.ts';
import { riffles, stoneBeds } from '../src/frontends/webgpu/meshes/riffles.ts';
import { DROPS, seedRings } from '../src/frontends/webgpu/meshes/rings.ts';
import { LEVELS, markWaterline, seedShore } from '../src/frontends/webgpu/meshes/shore.ts';
import { creekProfile } from '../src/land/creek.ts';
import { finish } from '../src/stream/breather.ts';
import { readLand } from './land.ts';

await test('the stream comes down the falls, under the bridge and into the pool, and is never dry', async () => {
  const { channel, pools, floorHeight, groundHeight } = await readLand();
  let [steepest, under] = [0, 0];
  for (const [i, s] of channel.entries()) {
    assert.ok(s.left > 0 && s.right > 0, `dry at section ${i}`);
    const next = channel[i + 1];
    if (!next) break;
    assert.ok(next.y <= s.y, `it runs uphill at section ${i}`);
    const below = channel.find(({ along }) => along >= s.along + 10);
    if (below) steepest = Math.max(steepest, s.y - below.y);
    if (floorHeight(s.x, s.z) > groundHeight(s.x, s.z)) {
      under++;
      assert.ok(floorHeight(s.x, s.z) > s.y + 0.1, `the bridge is in the water at section ${i}`);
    }
  }
  assert.ok(steepest > 3, `no more than ${steepest} m of falls`);
  assert.ok(under > 0, 'it does not go under the bridge');
  const [head, mouth] = [channel[0]!, channel.at(-1)!];
  assert.ok(head.y - mouth.y > 6);
  assert.ok(Math.abs(mouth.y - pools[0]!.level) < 0.1, `it ends ${mouth.y} m up`);
});

await test('the wet edge follows the stream downhill without changing grass or tree cover', async () => {
  const land = await readLand();
  const { west, north, columns, rows } = land.area;
  const width = columns - 1;
  const height = rows - 1;
  const data = new Uint8Array(width * height * 4).fill(91);
  markWaterline(land, { data, width, height, channels: 4 });
  // Down the falls a point has the level of whichever section is nearest, or of the pool once it is there
  for (const [i, [x, y, z]] of land.creek.entries()) {
    const beside = land.creek.slice(Math.max(0, i - 1), i + 2).map(([, level]) => level);
    const [low, high] = [Math.min(...beside, y), Math.max(...beside, y)];
    const at = 4 * (Math.floor(z - north) * width + Math.floor(x - west));
    assert.deepEqual([...data.subarray(at, at + 3)], [91, 91, 91]);
    const level = (data[at + 3]! / 255 - 0.5) * LEVELS;
    assert.ok(level > low - 0.1 && level < high + 0.02, `${level} m where the water is ${y} m up`);
  }
});

/** A stream that turns to the right all the way, round a point that is so many metres off, with a section every two. */
function turning(radius: number, sections: number, bank: number) {
  return Array.from({ length: sections }, (_, i) => {
    const turned = (2 * i) / radius;
    const [tx, tz] = [Math.cos(turned), Math.sin(turned)];
    const [x, z] = [radius * tz, radius * (1 - tx)];
    return { x, y: 0, z, half: 6, along: 2 * i, tx, tz, bed: -0.34, left: bank, right: bank };
  });
}
/** How far toward the inside of that a point is from the middle of the stream. */
const inwardOf = (radius: number, x: number, z: number) => radius - Math.hypot(x, z - radius);

await test('gravel fans out on the inside of a bend, and none lies where people walk', () => {
  const sideOf = (x: number, z: number) => inwardOf(25, x, z);
  const bed = (x: number, z: number) => 0.12 * (Math.abs(sideOf(x, z)) - 3);
  const line = turning(25, 10, 3);
  const build = (isTrodden = (_x: number, _z: number) => false) =>
    finish(seedShore(line, bed, isTrodden)).data;
  const data = build();
  const stride = CREEK_LAYOUT.arrayStride / Float32Array.BYTES_PER_ELEMENT;
  let wide = 0;
  for (let i = 0; i < data.length; i += stride) {
    const [x, y, z, rise] = data.subarray(i, i + 4);
    assert.ok(rise! > 0);
    assert.ok(Math.abs(bed(x!, z!) - y!) < 1e-6, 'a stone off the ground');
    const side = sideOf(x!, z!);
    assert.ok(side > -4.1, 'the outside of the bend has only a narrow fringe');
    if (side > 4.4) wide++;
  }
  assert.ok(wide > 0);
  const trodden = build((x, z) => sideOf(x, z) > 3);
  assert.ok(trodden.length > 0 && trodden.length < data.length);
  // A stone can end up half a cell from where it was looked for
  for (let i = 0; i < trodden.length; i += stride)
    assert.ok(sideOf(trodden[i]!, trodden[i + 2]!) < 3.1, 'gravel on the path');
});

await test('moss grows on the larger stones of the stream alone', async () => {
  const land = await readLand();
  const builder = createBuilder();
  const { moss } = finish(addCreek(builder, land, land.groundHeight));
  const { vertices } = builder.build();
  assert.ok(moss.length > 0 && moss.length % 3 === 0);
  const rock = KINDS.indexOf('rock');
  const nap = new Set(moss);
  let bare = 0;
  for (let i = 0; i < vertices.length; i += VERTEX_FLOATS) {
    const kind = vertices[i + 6]!;
    assert.equal(Math.floor(kind), rock);
    assert.equal(nap.has(i / VERTEX_FLOATS), kind - rock >= 0.5);
    if (kind - rock < 0.5) bare++;
  }
  assert.ok(bare > nap.size, 'most stones should remain bare');
});

await test('rain falls evenly on the creek, from bank to bank, and not under the bridge', async () => {
  const { creek, groundHeight, floorHeight } = await readLand();
  const line = creekProfile(creek, groundHeight);
  const { data, blocks } = seedRings(line, floorHeight);
  const stride = CREEK_LAYOUT.arrayStride / Float32Array.BYTES_PER_ELEMENT;
  const total = data.length / stride;
  assert.equal(
    blocks.reduce((sum, { count }) => sum + count, 0),
    total
  );
  // A stretch is there once for each eight drops that fall on it
  const stretches = new Map<string, { drops: number; area: number }>();
  for (let i = 0; i < data.length; i += stride) {
    const [x, y, z, slope, tx, tz, run, wide] = data.subarray(i, i + stride) as unknown as number[];
    assert.ok(slope! <= 0 && Math.abs(Math.hypot(tx!, tz!) - 1) < 1e-5);
    assert.ok(floorHeight(x!, z!) <= y! + 0.5, 'it rains under the bridge');
    assert.ok(groundHeight(x!, z!) < y!, 'the middle of the stretch is dry');
    const key = `${x},${z}`;
    const stretch = stretches.get(key) ?? { drops: 0, area: run! * wide! };
    stretch.drops += DROPS;
    stretches.set(key, stretch);
  }
  // Only what the bridge covers is left out
  assert.ok(stretches.size < line.length - 1 && stretches.size > line.length * 0.9);
  for (const { drops, area } of stretches.values()) {
    if (area > 6) assert.ok(drops / area > 2.5 && drops / area < 4.8);
  }
});

await test('a drop in the bed makes a single riffle in an otherwise quiet reach', () => {
  const water = (x: number) => 1 - x * 0.004;
  const bed = (x: number) => water(x) - 0.28 - Math.min(0.16, Math.max(0, (x - 26) * 0.04));
  const line = Array.from({ length: 31 }, (_, i) => {
    const x = 2 * i;
    return { x, y: water(x), z: 0, half: 5, tx: 1, tz: 0, left: 4, right: 4, along: x, bed: bed(x) };
  });
  const crests = riffles(line);
  assert.equal(crests.length, 1);
  assert.ok(Math.abs(crests[0]!.along - 28) <= 2);
  const stones = stoneBeds(line, bed);
  assert.ok(stones.some((s) => s.radius > 0.5 && s.top > 0));
  for (const s of stones) {
    assert.ok(Math.abs(s.along - 28) < 8);
    assert.ok(Math.abs(s.y - s.depth - bed(s.x)) < 1e-6);
  }
  const even = line.map((s) => ({ ...s, bed: s.y - 0.28 }));
  assert.equal(stoneBeds(even, (x) => water(x) - 0.28).length, 0);
});

await test('a gravel shelf only gets large stones where its edge drops away', () => {
  const line = turning(40, 25, 4);
  const shelf = (x: number, z: number) => (inwardOf(40, x, z) > 2 ? -0.16 : -0.34);
  const pebbles = stoneBeds(line, shelf);
  assert.ok(pebbles.length > 0 && pebbles.every((s) => s.radius < 0.35));
  // It ends halfway round
  const end = line[12]!;
  const isPast = (x: number, z: number) => (x - end.x) * end.tx + (z - end.z) * end.tz > 0;
  const rocks = stoneBeds(line, (x, z) => (isPast(x, z) ? -0.34 : shelf(x, z))).filter(
    (s) => s.radius > 0.35
  );
  assert.ok(rocks.length > 0);
  assert.ok(rocks.every((s) => s.side > 0 && Math.abs(s.along - end.along) < 7));
});
