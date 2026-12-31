import type { Survey, WholeLand } from '../../../land/load.ts';
import type { Spells } from '../../../stream/breather.ts';
import { VERTEX_FLOATS } from '../gpu.ts';
import { KINDS, type Mesh } from '../meshes/builder.ts';
import type { Banks } from './banks.ts';

/** Cells along each side of a tile. The flow is worked out a tile at a time, and only where there may be water. */
export const TILE = 8;
/** How far past the edge of the stream there is room for the water to go. */
const ROOM = 2.9;
/** How far into the pool it is still the stream, and over how much of that it comes to rest. */
const MOUTH = 6;
const RESTS = 3.6;
/** How far round the head of the stream the water comes up out of the ground. */
const SPRING = 0.75;
/** What stands where the water cannot go. */
const WALL = 100;

/** The rectangle round the stream that the flow is worked out in, in whole tiles of either size. */
export function findReach({ creek }: Pick<Survey, 'creek'>) {
  const [xs, zs] = [creek.map(([x]) => x), creek.map(([, , z]) => z)];
  const room = MOUTH + 2;
  const west = Math.floor(Math.min(...xs) - room);
  const north = Math.floor(Math.min(...zs) - room);
  const wide = Math.ceil(Math.max(...xs) + room) - west;
  const deep = Math.ceil(Math.max(...zs) + room) - north;
  return { west, north, wide, deep };
}
export type Reach = ReturnType<typeof findReach>;

export type Bed = ReturnType<typeof layBed> extends Spells<infer T> ? T : never;

/**
 * What the water runs over, in cells of which there are `fine` to a metre: the ground as it is laid, with every
 * rock in it that is drawn. For each cell it has the height, and how fast water comes up out of it in metres a
 * second. Where that is less than nothing the water is held to the level of the pool, so many times a second.
 */
export function* layBed(land: WholeLand, banks: Banks, rocks: Mesh, fine: number, supply: number) {
  const { channel, pools } = land;
  const reach = findReach(land);
  const [columns, rows] = [reach.wide * fine, reach.deep * fine];
  const [across, down] = [columns / TILE, rows / TILE];
  const level = pools[0]!.level;
  const mouth = channel.at(-1)!;
  const head = channel[0]!;

  /** How far a point is past the edge of the stream, and how high the water was found to stand there. */
  const beside = (x: number, z: number, from = 0, to = channel.length - 1) => {
    let [past, high, nearest] = [Infinity, 0, 0];
    for (let i = Math.max(0, from); i <= Math.min(channel.length - 1, to); i++) {
      const a = channel[i]!;
      const b = channel[i + 1] ?? a;
      const [dx, dz] = [b.x - a.x, b.z - a.z];
      const long = dx * dx + dz * dz;
      const t = long && Math.min(1, Math.max(0, ((x - a.x) * dx + (z - a.z) * dz) / long));
      const away = Math.hypot(x - a.x - dx * t, z - a.z - dz * t) - (a.half + (b.half - a.half) * t);
      if (away < past) [past, high, nearest] = [away, a.y + (b.y - a.y) * t, i];
    }
    return { past, high, nearest };
  };

  const terrain = new Float32Array(columns * rows * 2);
  for (let k = 0; k < terrain.length; k += 2) terrain[k] = WALL;
  const levels = new Float32Array(columns * rows).fill(level + WALL);
  const water = new Float32Array(columns * rows * 4);
  const tiles: number[] = [];
  const springs: number[] = [];
  yield;
  for (let tile = 0; tile < across * down; tile++) {
    const [i0, j0] = [(tile % across) * TILE, Math.floor(tile / across) * TILE];
    // A cell on the edge would look for others where there are none
    if (!i0 || !j0 || i0 + TILE >= columns || j0 + TILE >= rows) continue;
    const middle = [
      reach.west + (i0 + TILE / 2) / fine,
      reach.north + (j0 + TILE / 2) / fine,
    ] as const;
    const isMouth = Math.hypot(middle[0] - mouth.x, middle[1] - mouth.z) < MOUTH;
    const { past, nearest } = beside(...middle);
    if (past > ROOM && !(isMouth && banks.heightAt(...middle) < level + 0.3)) continue;
    if (tiles.length % 12 === 0) yield;
    tiles.push(i0 | (j0 << 16));
    for (let j = j0; j < j0 + TILE; j++) {
      for (let i = i0; i < i0 + TILE; i++) {
        const at = j * columns + i;
        const [x, z] = [reach.west + (i + 0.5) / fine, reach.north + (j + 0.5) / fine];
        terrain[2 * at] = banks.heightAt(x, z);
        levels[at] = isMouth ? level : beside(x, z, nearest - 2, nearest + 2).high;
        const out = Math.hypot(x - mouth.x, z - mouth.z);
        // Off to the side of the last of the stream as well as past it
        const ahead = (x - mouth.x) * mouth.tx + (z - mouth.z) * mouth.tz;
        if (isMouth && ahead > -1)
          terrain[2 * at + 1] = -6 * Math.max(0, (out - RESTS) / (MOUTH - RESTS)) ** 2;
        if (Math.hypot(x - head.x, z - head.z) < SPRING) springs.push(at);
      }
    }
  }
  yield;
  for (const at of springs) terrain[2 * at + 1] = (supply * fine * fine) / springs.length;

  yield* layRocks(terrain, reach, columns, rows, fine, rocks);

  // It begins with as much water as was found there, going as fast as it takes for all of it to get by
  for (const packed of tiles) {
    const [i0, j0] = [packed & 0xffff, packed >> 16];
    for (let j = j0; j < j0 + TILE; j++) {
      for (let i = i0; i < i0 + TILE; i++) {
        const at = j * columns + i;
        water[4 * at] = Math.max(0, levels[at]! - terrain[2 * at]!);
      }
    }
  }
  return {
    ...reach,
    fine,
    columns,
    rows,
    terrain,
    levels,
    water,
    tiles: new Uint32Array(tiles),
  };
}

/** Raises the bed to the top of every rock that lies on it. */
function* layRocks(
  terrain: Float32Array,
  { west, north }: Reach,
  columns: number,
  rows: number,
  fine: number,
  { vertices, indices }: Mesh
) {
  const rock = KINDS.indexOf('rock');
  for (let t = 0; t < indices.length; t += 3) {
    if (t % 6000 === 0) yield;
    const corners = [0, 1, 2].map((k) => {
      const at = indices[t + k]! * VERTEX_FLOATS;
      return {
        // In cells from the middle of the first
        x: (vertices[at]! - west) * fine - 0.5,
        y: vertices[at + 1]!,
        z: (vertices[at + 2]! - north) * fine - 0.5,
        kind: Math.floor(vertices[at + 6]!),
      };
    });
    const [a, b, c] = corners as [(typeof corners)[0], (typeof corners)[0], (typeof corners)[0]];
    if (a.kind !== rock) continue;
    const twice = (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x);
    if (Math.abs(twice) < 1e-6) continue;
    const [left, right] = [Math.min(a.x, b.x, c.x), Math.max(a.x, b.x, c.x)];
    const [top, bottom] = [Math.min(a.z, b.z, c.z), Math.max(a.z, b.z, c.z)];
    for (let j = Math.max(0, Math.ceil(top)); j <= Math.min(rows - 1, bottom); j++) {
      for (let i = Math.max(0, Math.ceil(left)); i <= Math.min(columns - 1, right); i++) {
        const s = ((b.x - i) * (c.z - j) - (b.z - j) * (c.x - i)) / twice;
        const u = ((c.x - i) * (a.z - j) - (c.z - j) * (a.x - i)) / twice;
        if (s < 0 || u < 0 || s + u > 1) continue;
        const at = 2 * (j * columns + i);
        const high = s * a.y + u * b.y + (1 - s - u) * c.y;
        if (high > terrain[at]!) terrain[at] = high;
      }
    }
  }
}
