import type { Chart, WholeLand } from '../../../land/load.ts';
import type { Spells } from '../../../stream/breather.ts';
import { KINDS, type Mesh } from '../meshes/builder.ts';
import { noise } from './noise.ts';

/** How far from the edge of the stream the ground is laid finely, and from that of a pool to either side. */
const REACH = { stream: 2.6, pool: 3.4 };
/** Over how many metres that begins. */
const EASE = 1.4;
/** Nobody gets closer to a shore than this to see how it is made. */
const SEEN = 42;
/** How far from what is paved it begins. */
const VERGE = 0.5;

const smoothstep = (low: number, high: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - low) / (high - low)));
  return t * t * (3 - 2 * t);
};

/** Humps, hollows and stones too small for the survey, in metres up or down. */
function reliefAt(x: number, z: number) {
  const broad = noise(x * 0.83 + 3, z * 0.83 + 71) - 0.5;
  const middling = noise(x * 2.1 + 19, z * 2.1 + 5) - 0.5;
  const small = noise(x * 5.3 + 41, z * 5.3 + 13) - 0.5;
  const stony = Math.max(0, noise(x * 9.7 + 7, z * 9.7 + 29) - 0.56);
  return broad * 0.17 + middling * 0.11 + small * 0.045 + stony * 0.09;
}

export type Banks = ReturnType<typeof layBanks>;

/**
 * The survey has a point for every metre, and water that lies against that has a straight edge with corners in
 * it. Along the stream and the shores that are seen from nearby, the ground is laid finely instead. It is the
 * same ground, with the corners taken off it and small humps put on, and joins the rest without a step.
 */
export function layBanks(land: WholeLand) {
  const { area, heights, channel, pools, cover, groundHeight } = land;
  const { west, north, columns, rows } = area;
  /** How finely the ground is laid at every corner of it. */
  const fine = new Float32Array(columns * rows);
  const isPaved = findPaved(land.area, cover);

  const mark = (x: number, z: number, reach: number) => {
    const room = Math.ceil(reach);
    const [u, v] = [x - west, z - north];
    for (let j = Math.max(1, Math.ceil(v - room)); j <= Math.min(rows - 2, v + room); j++) {
      for (let i = Math.max(1, Math.ceil(u - room)); i <= Math.min(columns - 2, u + room); i++) {
        const share = smoothstep(reach, reach - EASE, Math.hypot(i - u, j - v));
        if (share > fine[j * columns + i]!) fine[j * columns + i] = share;
      }
    }
  };
  for (const { x, z, half } of channel) mark(x, z, half + REACH.stream);
  for (const { shore } of pools) {
    for (const [k, [ax, az]] of shore.entries()) {
      const [bx, bz] = shore[(k + 1) % shore.length]!;
      const steps = Math.ceil(Math.hypot(bx - ax, bz - az));
      for (let step = 0; step < steps; step++) {
        const [x, z] = [ax + ((bx - ax) * step) / steps, az + ((bz - az) * step) / steps];
        if (land.ways.some((way) => way.nearest(x, z).across < SEEN)) mark(x, z, REACH.pool);
      }
    }
  }
  for (let at = 0; at < fine.length; at++) {
    if (!fine[at]) continue;
    const [x, z] = [west + (at % columns), north + Math.floor(at / columns)];
    if (isPaved(x, z)) fine[at] = 0;
  }

  /** The same from corner to corner. */
  function fineness(x: number, z: number) {
    const [u, v] = [x - west, z - north];
    const [i, j] = [Math.floor(u), Math.floor(v)];
    if (i < 0 || j < 0 || i >= columns - 1 || j >= rows - 1) return 0;
    const at = j * columns + i;
    const top = fine[at]! + (fine[at + 1]! - fine[at]!) * (u - i);
    const below = fine[at + columns]! + (fine[at + columns + 1]! - fine[at + columns]!) * (u - i);
    return top + (below - top) * (v - j);
  }

  /** A sheet that bends evenly past all of the corners round about. */
  function rounded(x: number, z: number) {
    const [u, v] = [x - west, z - north];
    const [i, j] = [Math.floor(u), Math.floor(v)];
    if (i < 1 || j < 1 || i >= columns - 2 || j >= rows - 2) return groundHeight(x, z);
    const [across, down] = [bend(u - i), bend(v - j)];
    let sum = 0;
    for (let n = 0; n < 4; n++) {
      const row = (j + n - 1) * columns + i - 1;
      sum +=
        down[n]! *
        (heights[row]! * across[0] +
          heights[row + 1]! * across[1] +
          heights[row + 2]! * across[2] +
          heights[row + 3]! * across[3]);
    }
    return sum;
  }

  function heightAt(x: number, z: number) {
    const plain = groundHeight(x, z);
    const share = fineness(x, z);
    return share ? plain + (rounded(x, z) - plain + reliefAt(x, z)) * share : plain;
  }

  return { area, fine, heightAt };
}

/** How much each of four points in a row counts between the middle two. */
function bend(t: number): [number, number, number, number] {
  const s = 1 - t;
  return [
    (s * s * s) / 6,
    (4 - 6 * t * t + 3 * t * t * t) / 6,
    (4 - 6 * s * s + 3 * s * s * s) / 6,
    (t * t * t) / 6,
  ];
}

/** Whether a corner is on asphalt, slabs or woodchips, or right beside them. */
function findPaved(area: WholeLand['area'], { width, height, channels, data }: Chart) {
  const least = (0.5 - VERGE / 8) * 255;
  return (x: number, z: number) => {
    const u = ((x - area.west) / (area.columns - 1)) * width;
    const v = ((z - area.north) / (area.rows - 1)) * height;
    const at =
      channels *
      (Math.min(height - 1, Math.max(0, Math.floor(v))) * width +
        Math.min(width - 1, Math.max(0, Math.floor(u))));
    return Math.max(data[at]!, data[at + 1]!, data[at + 2]!) > least;
  };
}

/** Whether any corner of a square of the ground is laid finely. */
export const isFine = ({ area: { columns }, fine }: Pick<Banks, 'area' | 'fine'>, at: number) =>
  fine[at]! + fine[at + 1]! + fine[at + columns]! + fine[at + columns + 1]! > 0;

/** Lays the fine ground, with so many steps to a metre. The coarse ground is let down under it. */
export function* buildBanks(banks: Banks, steps: number): Spells<Mesh> {
  const { area, heightAt } = banks;
  const { west, north, columns, rows } = area;
  const squares: number[] = [];
  for (let j = 0; j < rows - 1; j++)
    for (let i = 0; i < columns - 1; i++)
      if (isFine(banks, j * columns + i)) squares.push(j * columns + i);
  yield;
  const side = steps + 1;
  const vertices = new Float32Array(squares.length * side * side * 8);
  const indices = new Uint32Array(squares.length * steps * steps * 6);
  const kind = KINDS.indexOf('ground');
  let [at, next] = [0, 0];
  // Heights one step further out all round, to know how each point leans
  const wide = side + 2;
  const around = new Float32Array(wide * wide);
  for (const [n, square] of squares.entries()) {
    if (n % 24 === 0) yield;
    const [x0, z0] = [west + (square % columns), north + Math.floor(square / columns)];
    for (let j = 0; j < wide; j++)
      for (let i = 0; i < wide; i++)
        around[j * wide + i] = heightAt(x0 + (i - 1) / steps, z0 + (j - 1) / steps);
    const first = at / 8;
    for (let j = 0; j < side; j++) {
      for (let i = 0; i < side; i++) {
        const k = (j + 1) * wide + i + 1;
        const lean = [around[k - 1]! - around[k + 1]!, around[k - wide]! - around[k + wide]!];
        const long = Math.hypot(lean[0]!, 2 / steps, lean[1]!);
        vertices.set(
          [
            x0 + i / steps,
            around[k]!,
            z0 + j / steps,
            lean[0]! / long,
            2 / steps / long,
            lean[1]! / long,
            kind,
            0,
          ],
          at
        );
        at += 8;
      }
    }
    for (let j = 0; j < steps; j++) {
      for (let i = 0; i < steps; i++) {
        const a = first + j * side + i;
        indices.set([a, a + side, a + 1, a + 1, a + side, a + side + 1], next);
        next += 6;
      }
    }
  }
  return { vertices, indices };
}
