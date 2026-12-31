import { mulberry32 } from 'math/random';
import type { Chart, LandMap, WholeLand } from '../../../land/load.ts';
import { creekInstances } from './reaches.ts';
import type { Section } from './riffles.ts';
import { noise } from '../water/noise.ts';

/** How many metres of height there is room for in the fourth channel of damp. In step with creekLevel in common.wgsl. */
export const LEVELS = 10;

/** Gives the ground the level of the nearest water, in the fourth channel of damp, which is spare. */
export function markWaterline({ area, creek, pools }: LandMap, damp: Chart) {
  const { width, height, data } = damp;
  const nearest = new Float32Array(width * height).fill(Infinity);
  const mark = (x: number, y: number, z: number, reach: number) => {
    const u = x - area.west - 0.5;
    const v = z - area.north - 0.5;
    for (let j = Math.max(0, Math.floor(v - reach)); j <= Math.min(height - 1, v + reach); j++) {
      for (let i = Math.max(0, Math.floor(u - reach)); i <= Math.min(width - 1, u + reach); i++) {
        const k = j * width + i;
        const d = (i - u) ** 2 + (j - v) ** 2;
        if (d >= nearest[k]!) continue;
        nearest[k] = d;
        data[4 * k + 3] = Math.round((0.5 + y / LEVELS) * 255);
      }
    }
  };
  for (const { level, shore } of pools) {
    for (let j = 0; j < height; j++) {
      const z = area.north + j + 0.5;
      const crossings = shore.flatMap(([ax, az], k) => {
        const [bx, bz] = shore[(k + 1) % shore.length]!;
        return az > z === bz > z ? [] : [ax + ((z - az) / (bz - az)) * (bx - ax)];
      });
      crossings.sort((a, b) => a - b);
      for (let k = 0; k + 1 < crossings.length; k += 2)
        for (let x = crossings[k]!; x <= crossings[k + 1]!; x++) mark(x, level, z, 0.8);
    }
    for (const [k, [ax, az]] of shore.entries()) {
      const [bx, bz] = shore[(k + 1) % shore.length]!;
      const steps = Math.ceil(Math.hypot(bx - ax, bz - az) / 2);
      for (let step = 0; step < steps; step++)
        mark(ax + ((bx - ax) * step) / steps, level, az + ((bz - az) * step) / steps, 7);
    }
  }
  for (const [x, y, z, half] of creek) mark(x, y, z, half + 5);
}

/** A crown with a shoulder, and a skirt which disappears into the gravel or the water. */
export const SHORE_SIDES = 9;
export function indexShore() {
  const indices = [];
  for (let j = 0; j < SHORE_SIDES; j++) {
    const a = 1 + 2 * j;
    const b = 1 + 2 * ((j + 1) % SHORE_SIDES);
    indices.push(0, b, a, a, b, b + 1, a, b + 1, a + 1);
  }
  return new Uint16Array(indices);
}

/** Tells whether people walk on a point, for no stones of the stream to lie there. */
export function findTrodden({ area, cover, floorHeight, groundHeight }: WholeLand) {
  const { width, height, channels, data } = cover;
  const near = (v: number, from: number, long: number, many: number) =>
    Math.min(many - 1, Math.max(0, Math.floor(((v - from) / (long - 1)) * many)));
  return (x: number, z: number) => {
    const at =
      (near(z, area.north, area.rows, height) * width + near(x, area.west, area.columns, width)) *
      channels;
    // The first three are the woodchips, the asphalt and the slabs, and half of a byte is the edge of each
    return (
      Math.max(data[at]!, data[at + 1]!, data[at + 2]!) > 122 ||
      floorHeight(x, z) > groundHeight(x, z) + 0.05
    );
  };
}

/**
 * Stones that the stream has left along its edge: gravel in fans on the inside of the bends, and cobbles where it
 * undercuts the bank. Most of them lie where the water stands now or stood once, in and out of it.
 */
export function* seedShore(
  line: Section[],
  ground: LandMap['groundHeight'],
  isTrodden: (x: number, z: number) => boolean
) {
  const state = mulberry32.create(4791);
  const roll = () => mulberry32.sample(state);
  const packing = mulberry32.create(302);
  const shore = creekInstances(line.length);
  const cell = 0.17;
  for (let i = 0; i < line.length - 1; i++) {
    yield;
    const a = line[i]!;
    const b = line[i + 1]!;
    const before = line[Math.max(0, i - 3)]!;
    const after = line[Math.min(line.length - 1, i + 3)]!;
    const bend = before.tx * after.tz - before.tz * after.tx;
    const steps = Math.ceil((b.along - a.along) / cell);
    for (const hand of [-1, 1]) {
      const bar = Math.min(1, Math.max(0, hand * bend * 3.6));
      for (let step = 0; step < steps; step++) {
        const t = (step + roll()) / steps;
        const mix = (lo: number, hi: number) => lo + (hi - lo) * t;
        const bank = hand < 0 ? mix(a.left, b.left) : mix(a.right, b.right);
        const water = mix(a.y, b.y);
        const tx = mix(a.tx, b.tx);
        const tz = mix(a.tz, b.tz);
        const width = 0.9 + bar * 1.6;
        const inward = Math.min(1.5 + bar, bank);
        for (let k = 0; k * cell < width + inward; k++) {
          const out = (k + roll()) * cell - inward;
          const side = hand * (bank + out);
          const x = mix(a.x, b.x) - tz * side;
          const z = mix(a.z, b.z) + tx * side;
          const y = ground(x, z);
          const high = y - water;
          if (high > 0.42 || high < -0.24) continue;
          // Thickest right at the edge, and coarser in bands that earlier floods have left
          const shelf = high < 0 ? 1 + high / 0.24 : Math.max(0, 1 - high / 0.42) ** 1.5;
          const band = 0.5 + 0.5 * Math.cos(high * 42 + 1.8 * Math.sin(mix(a.along, b.along) * 0.61));
          // They lie in drifts, with bare mud between
          const drift = Math.min(1, Math.max(0, noise(x * 0.9 + 5, z * 0.9 + 67) * 2.6 - 0.75));
          if (roll() > (0.16 + 0.75 * bar + 0.55 * drift) * (0.45 + 0.55 * band) * shelf) continue;
          if (isTrodden(x, z)) continue;
          if (Math.abs(ground(x - tz * hand * 0.3, z + tx * hand * 0.3) - y) > 0.2) continue;
          const size = (0.016 + 0.095 * roll() ** 2.4) * (0.77 + 0.46 * band);
          const yaw = Math.atan2(tz, tx) + (roll() - 0.5) * 2.96;
          const shift = cell * (mulberry32.sample(packing) - 0.5);
          const px = x + tx * shift;
          const pz = z + tz * shift;
          const h = ground(px, pz);
          shore.add(
            i,
            size * 1.3,
            [px, h, pz],
            [
              size * (0.31 + 0.36 * roll()),
              Math.cos(yaw) * size,
              Math.sin(yaw) * size,
              size * (0.54 + 0.39 * roll()),
              h - water,
            ]
          );
        }
      }
    }
  }
  return shore.build();
}
