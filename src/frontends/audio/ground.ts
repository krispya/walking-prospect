import type { Chart, LandMap } from '../../land/load.ts';
import type { Surface } from './samples.ts';

export type Ground = ReturnType<typeof createGround>;

const smoothstep = (low: number, high: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - low) / (high - low)));
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

function mixBits(v: number) {
  let h = v;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return (h ^ (h >>> 16)) >>> 0;
}

const hashCell = (x: number, y: number) =>
  (mixBits(Math.imul(x, 0x9e3779b1) ^ mixBits(y)) >>> 8) / 16777216;

/** The same noise as in common.wgsl, so that what is heard is where it is seen. */
export function noise(x: number, y: number) {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const u = smoothstep(0, 1, x - i);
  const v = smoothstep(0, 1, y - j);
  return mix(
    mix(hashCell(i, j), hashCell(i + 1, j), u),
    mix(hashCell(i, j + 1), hashCell(i + 1, j + 1), u),
    v
  );
}

export const cloudy = (x: number, y: number) =>
  noise(x, y) * 0.57 +
  noise(x * 2.13 + 17, y * 2.13 + 17) * 0.29 +
  noise(x * 4.37 + 41, y * 4.37 + 41) * 0.14;

/** The long gusts of windAt in common.wgsl, from 0 to 1. The trees on screen lean in the same ones. */
export const gustAt = (x: number, z: number, time: number) =>
  noise(x * 0.055 - time * 0.55, z * 0.055 - time * 0.2);

/** What is underfoot and overhead, read off the charts that the ground is drawn with. */
export function createGround(land: LandMap) {
  const { west, north, columns, rows } = land.area;

  function read({ width, height, channels, data }: Chart, channel: number, x: number, z: number) {
    const u = Math.min(width - 1.001, Math.max(0, ((x - west) / (columns - 1)) * width - 0.5));
    const v = Math.min(height - 1.001, Math.max(0, ((z - north) / (rows - 1)) * height - 0.5));
    const i = Math.floor(u);
    const j = Math.floor(v);
    const at = (di: number, dj: number) =>
      data[((j + dj) * width + i + di) * channels + channel]! / 255;
    return mix(mix(at(0, 0), at(1, 0), u - i), mix(at(0, 1), at(1, 1), u - i), v - j);
  }

  /** Metres in from the edge of the woodchips, the asphalt and the slabs of the beach. */
  const insideOf = (x: number, z: number): [trail: number, road: number, slab: number] => {
    const { cover } = land;
    // The walk begins on asphalt, and nobody is far along it before the rest is known
    if (!cover) return [-1, 1, -1];
    const [trail, road, slab] = [0, 1, 2].map((channel) => (read(cover, channel, x, z) - 0.5) * 8);
    return [trail!, road!, slab!];
  };

  const isOnBridge = (x: number, z: number) =>
    land.decks.some(({ points, width }) =>
      points.slice(1).some(([bx, , bz], i) => {
        const [ax, , az] = points[i]!;
        const [dx, dz] = [bx - ax, bz - az];
        const t = ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz);
        return t >= 0 && t <= 1 && Math.hypot(x - ax - dx * t, z - az - dz * t) <= width / 2;
      })
    );

  return {
    surfaceAt(x: number, z: number): Surface {
      if (isOnBridge(x, z)) return 'bridge';
      const [trail, road, slab] = insideOf(x, z);
      if (Math.max(road, slab) > 0) return 'paving';
      return trail > 0 ? 'path' : 'grass';
    },
    /** How deep in a puddle a point is, from 0 to 1. In step with poolAt in common.wgsl. */
    puddleAt(x: number, z: number) {
      if (isOnBridge(x, z)) return 0;
      const [inTrail, inRoad, inSlab] = insideOf(x, z);
      const broad = cloudy(x * 0.16, z * 0.16);
      const mid = cloudy(x * 1.3 + 57, z * 1.3 + 57);
      const trail = smoothstep(-0.08, 0.16, inTrail + (mid - 0.5) * 0.7);
      const slab = smoothstep(-0.03, 0.03, inSlab);
      const road = smoothstep(-0.03, 0.03, inRoad);
      const onTrail = trail * smoothstep(0.66, 0.72, broad * 0.7 + 0.3 * mid);
      const onSlab = slab * smoothstep(0.56, 0.64, broad * 0.5 + 0.5 * mid);
      const onRoad = road * smoothstep(0.62, 0.665, broad * 0.75 + 0.25 * mid);
      return Math.max(Math.max(onTrail * (1 - slab), onSlab) * (1 - road), onRoad);
    },
    /** How much there is of leaves overhead, from 0 to 1, taken over a few metres. */
    canopyAt(x: number, z: number) {
      const { damp } = land;
      if (!damp) return 0;
      let sum = 0;
      for (const [dx, dz] of [
        [0, 0],
        [2.5, 0],
        [-2.5, 0],
        [0, 2.5],
        [0, -2.5],
      ] as const)
        sum += read(damp, 1, x + dx, z + dz);
      return sum / 5;
    },
  };
}
