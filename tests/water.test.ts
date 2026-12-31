/// <reference types="node" />
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { VERTEX_FLOATS } from '../src/frontends/webgpu/gpu.ts';
import { KINDS } from '../src/frontends/webgpu/meshes/builder.ts';
import { buildStructures } from '../src/frontends/webgpu/meshes/structures.ts';
import { buildBanks, isFine } from '../src/frontends/webgpu/water/banks.ts';
import { layBed, TILE } from '../src/frontends/webgpu/water/bed.ts';
import { layTiles, SUPPLY } from '../src/frontends/webgpu/water/flow.ts';
import { finish } from '../src/stream/breather.ts';
import { readLand } from './land.ts';

const FINE = 8;
const land = await readLand();
const structures = finish(buildStructures(land));
const { banks } = structures;
const bed = finish(layBed(land, banks, structures, FINE, SUPPLY));

await test('the banks are laid finely beside the stream, and keep off what is paved', () => {
  const { area, fine, heightAt } = banks;
  const { cover, groundHeight, channel } = land;
  let [laid, bent] = [0, 0];
  for (let at = 0; at < fine.length; at++) {
    const [x, z] = [area.west + (at % area.columns), area.north + Math.floor(at / area.columns)];
    if (!fine[at]) {
      assert.equal(heightAt(x, z), groundHeight(x, z));
      continue;
    }
    laid++;
    bent = Math.max(bent, Math.abs(heightAt(x, z) - groundHeight(x, z)));
    const i = Math.floor(((x - area.west) / (area.columns - 1)) * cover.width);
    const j = Math.floor(((z - area.north) / (area.rows - 1)) * cover.height);
    const k = cover.channels * (j * cover.width + i);
    const paved = Math.max(cover.data[k]!, cover.data[k + 1]!, cover.data[k + 2]!);
    assert.ok(paved < 128, `fine ground on the path at ${x}, ${z}`);
  }
  assert.ok(laid > channel.length, `only ${laid} corners`);
  assert.ok(bent < 0.6, `the ground is ${bent} m from where it was measured`);
});

await test('the fine ground joins the rest without a step', () => {
  const steps = 4;
  const { vertices, indices } = finish(buildBanks(banks, steps));
  const { area } = banks;
  assert.ok(indices.every((i) => i * VERTEX_FLOATS < vertices.length));
  let edges = 0;
  for (let i = 0; i < vertices.length; i += VERTEX_FLOATS) {
    const [x, y, z] = vertices.subarray(i, i + 3) as unknown as [number, number, number];
    assert.equal(vertices[i + 6], KINDS.indexOf('ground'));
    if (x % 1 || z % 1) continue;
    const at = (z - area.north) * area.columns + x - area.west;
    const around = [at, at - 1, at - area.columns, at - area.columns - 1];
    if (around.every((square) => isFine(banks, square))) continue;
    edges++;
    assert.ok(Math.abs(y - land.groundHeight(x, z)) < 1e-4, `a step at ${x}, ${z}`);
  }
  assert.ok(edges > 0);
});

await test('there is room for the water all the way down, and the rocks stand in it', () => {
  const { west, north, columns, rows, terrain, tiles } = bed;
  const active = new Set(tiles);
  for (const tile of tiles) {
    const [i, j] = [tile & 0xffff, tile >> 16];
    assert.ok(i >= TILE && j >= TILE && i + TILE < columns && j + TILE < rows, 'a tile on the edge');
  }
  const cellOf = (x: number, z: number) =>
    [Math.floor((x - west) * FINE), Math.floor((z - north) * FINE)] as const;
  for (const { x, z, along } of land.channel) {
    const [i, j] = cellOf(x, z);
    const tile = (i - (i % TILE)) | ((j - (j % TILE)) << 16);
    assert.ok(active.has(tile >>> 0), `no room ${along} m down`);
  }
  // The bed is never under the ground, and well over it wherever there is a boulder
  let boulders = 0;
  for (const tile of tiles) {
    const at = (tile >> 16) * columns + (tile & 0xffff);
    const [x, z] = [west + ((tile & 0xffff) + 0.5) / FINE, north + ((tile >> 16) + 0.5) / FINE];
    const over = terrain[2 * at]! - banks.heightAt(x, z);
    assert.ok(over > -1e-4, `the bed is ${over} m under the ground`);
    if (over > 0.2) boulders++;
  }
  assert.ok(boulders > 10, `${boulders} tiles with a boulder at the corner`);
});

await test('as much water comes up as was meant to, and it drains into the pool', () => {
  let [rises, drains] = [0, 0];
  for (let k = 1; k < bed.terrain.length; k += 2) {
    const source = bed.terrain[k]!;
    if (source > 0) rises += source / FINE ** 2;
    if (source < 0) drains++;
  }
  assert.ok(Math.abs(rises - SUPPLY) < 1e-4, `${rises} cubic meters a second`);
  assert.ok(drains > 0, 'it cannot get out');
});

await test('every tile that may be wet is drawn once', () => {
  const { laid, ranges } = layTiles(bed);
  const known = new Set(bed.tiles);
  assert.equal(new Set(laid).size, laid.length);
  assert.ok(laid.every((tile) => known.has(tile)));
  let next = 0;
  for (const { first, count } of ranges) {
    assert.equal(first, next);
    next += count;
  }
  assert.equal(next, laid.length);
  assert.ok(laid.length < bed.tiles.length, 'the dry banks are drawn as water');
});
