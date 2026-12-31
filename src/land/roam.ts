import type { Vec3 } from 'math';
import type { Spells } from '../stream/breather.ts';
import type { LandMap } from './load.ts';
import type { Way } from './way.ts';

/**
 * How far anyone can go to the left and to the right of the walk, in metres, from so many metres along it.
 * On the left that is past the edge of the pool and the fence, which stop them first. On the right it takes
 * in the edge of the lawn, the bank under the elms and the near corner of the Long Meadow, and closes in where the woods begin.
 */
type Limits = readonly (readonly [along: number, left: number, right: number])[];
const LIMITS: Limits = [
  [0, 20, 30],
  [57, 20, 30],
  [87, 20, 38],
  [117, 18, 44],
  [135, 16, 36],
  [149, 16, 20],
  [182, 16, 16],
  [207, 14, 14],
  [242, 14, 14],
];
/**
 * The same for the Fallkill Trail: a little way in among the trees to either side of it, and out on the Long
 * Meadow to the left of the path that it comes to.
 */
const TRAIL_LIMITS: Limits = [
  [0, 11, 11],
  [140, 11, 11],
  [158, 24, 11],
  [238, 24, 11],
];

/** How far to one side of the walk anyone can go, so many metres along it, or of another of the ways. */
export function limitAt(along: number, isLeft: boolean, way = 0) {
  const limits = way ? TRAIL_LIMITS : LIMITS;
  const side = isLeft ? 1 : 2;
  const next = limits.findIndex(([at]) => at > along);
  if (next === -1) return limits.at(-1)![side];
  const [a, b] = [limits[Math.max(0, next - 1)]!, limits[next]!];
  if (a === b) return a[side];
  return a[side] + ((b[side] - a[side]) * (along - a[0])) / (b[0] - a[0]);
}

/** A square that is well within the limits, next to one that is near or a little past them. */
const INSIDE = 2;
/** Marks every square of the ground that is within the limits, or no more than so far past them. */
export function* markWithin({ area, ways }: LandMap, margin: number): Spells<Uint8Array> {
  const { columns, rows } = area;
  const within = new Uint8Array(columns * rows);
  for (const way of ways.keys()) yield* markBeside(within, area, ways[way]!.path, way, margin);
  return within;
}

function* markBeside(
  within: Uint8Array,
  { columns, rows, west, north }: LandMap['area'],
  route: Way['path'],
  way: number,
  margin: number
): Spells<void> {
  // The circles overlap so much that every other one will do
  for (let s = 0; s < route.length; s += 2) {
    if (s % 80 === 0) yield;
    const [x, z] = route[s]!;
    const [[ax, az], [bx, bz]] = [
      route[Math.max(0, s - 1)]!,
      route[Math.min(s + 1, route.length - 1)]!,
    ];
    const [left, right] = [limitAt(s, true, way) + margin, limitAt(s, false, way) + margin];
    const reach = Math.ceil(Math.max(left, right));
    const [i, j] = [Math.round(x - west), Math.round(z - north)];
    for (let v = Math.max(0, j - reach); v <= Math.min(rows - 2, j + reach); v++) {
      for (let u = Math.max(0, i - reach); u <= Math.min(columns - 2, i + reach); u++) {
        const [du, dv] = [u - i, v - j];
        const most = du * (bz - az) - dv * (bx - ax) > 0 ? left : right;
        const far = du * du + dv * dv;
        if (far > most * most) continue;
        const at = v * columns + u;
        within[at] = far < (most - margin - 0.5) ** 2 ? INSIDE : within[at] || 1;
      }
    }
  }
}

/** Near enough to the middle of the stream that it is never a way over, even where a rock is dry. */
const MIDSTREAM = 0.7;

/** Marks the corners of the ground that are within a line round something. */
function* markInside(area: LandMap['area'], ring: readonly (readonly [x: number, z: number])[]) {
  const { columns, rows, west, north } = area;
  const zs = ring.map(([, z]) => z - north);
  for (
    let j = Math.max(0, Math.ceil(Math.min(...zs)));
    j <= Math.min(rows - 1, Math.max(...zs));
    j++
  ) {
    const crossings: number[] = [];
    for (const [k, [ax, az]] of ring.entries()) {
      const [bx, bz] = ring[(k + 1) % ring.length]!;
      const z = north + j;
      if (az > z !== bz > z) crossings.push(ax + ((z - az) / (bz - az)) * (bx - ax) - west);
    }
    crossings.sort((a, b) => a - b);
    for (let k = 0; k + 1 < crossings.length; k += 2) {
      const last = Math.min(columns - 1, crossings[k + 1]!);
      for (let i = Math.max(0, Math.ceil(crossings[k]!)); i <= last; i++) yield j * columns + i;
    }
  }
}

/** Measures how deep the water is at every corner of the ground, which is less than nothing where it is dry. */
export function soundWater({ area, heights, creek, pools }: LandMap) {
  const { columns, rows, west, north } = area;
  const depths = new Float32Array(columns * rows).fill(-1);
  const nearest = new Float32Array(columns * rows).fill(Infinity);
  for (const [x, y, z, half] of creek) {
    const reach = half + 1.5;
    for (let j = Math.ceil(z - north - reach); j <= z - north + reach; j++) {
      for (let i = Math.ceil(x - west - reach); i <= x - west + reach; i++) {
        if (i < 0 || j < 0 || i >= columns || j >= rows) continue;
        const at = j * columns + i;
        const away = Math.hypot(west + i - x, north + j - z);
        if (away >= nearest[at]!) continue;
        nearest[at] = away;
        depths[at] = Math.max(y - heights[at]!, away < MIDSTREAM ? 0.2 : -1);
      }
    }
  }
  for (const { level, shore } of pools) {
    // As far as the first corners round about, for there to be a line between those and the water
    for (const at of markInside(area, shore)) {
      for (const beside of [at, at - 1, at + 1, at - columns, at + columns]) {
        const deep = level - (heights[beside] ?? Infinity);
        if (Number.isFinite(deep)) depths[beside] = Math.max(depths[beside]!, deep);
      }
    }
  }
  return depths;
}

/** Finds the line that the water comes up to, in pieces, each across one triangle of the ground. */
export function* traceShore(
  { area, heights }: LandMap,
  depths: Float32Array
): Spells<[Vec3, Vec3][]> {
  const { columns, rows, west, north } = area;
  const shore: [Vec3, Vec3][] = [];
  const between = (a: number, b: number): Vec3 => {
    const t = depths[a]! / (depths[a]! - depths[b]!);
    const [ai, aj, bi, bj] = [
      a % columns,
      Math.floor(a / columns),
      b % columns,
      Math.floor(b / columns),
    ];
    return [
      west + ai + (bi - ai) * t,
      heights[a]! + (heights[b]! - heights[a]!) * t,
      north + aj + (bj - aj) * t,
    ];
  };
  for (let j = 0; j < rows - 1; j++) {
    if (j % 80 === 0) yield;
    for (let i = 0; i < columns - 1; i++) {
      const a = j * columns + i;
      const [b, c, d] = [a + columns, a + 1, a + columns + 1];
      for (const corners of [
        [a, b, c],
        [c, b, d],
      ] as const) {
        const isWet = corners.map((corner) => depths[corner]! > 0);
        const odd = isWet.findIndex(
          (wet, k) => wet !== isWet[(k + 1) % 3] && wet !== isWet[(k + 2) % 3]
        );
        if (odd === -1) continue;
        const [one, ...others] = [corners[odd]!, corners[(odd + 1) % 3]!, corners[(odd + 2) % 3]!];
        shore.push([between(one!, others[0]!), between(one!, others[1]!)]);
      }
    }
  }
  return shore;
}

/** Finds a place to make straight for that is nearer to the way it is for, or nothing where there is no way back. */
export type WayBack = (x: number, z: number) => [x: number, z: number] | undefined;

/** Metres that the way back keeps from whatever is in the way. Any less and it could slip between two squares. */
const BERTH = 0.75;
/** What a metre of the walk still ahead counts for, next to one on the way to it, so as to join it further on. */
const HURRY = 0.6;
/** How many squares ahead to aim for. */
const AIM = 4;
/** How many squares there may be to the first one with nothing next to it. */
const STEP_ASIDE = 3;

const AROUND = [-1, 0, 1].flatMap((dj) =>
  [-1, 0, 1].flatMap((di) => (di || dj ? [{ di, dj, far: Math.hypot(di, dj) }] : []))
);

/**
 * Works out how to get back to the walk from anywhere within the limits, round the trees and never through
 * the water or a fence, and to each of the trails.
 */
export function* createWaysBack(
  { area, ways, decks, floorHeight, groundHeight }: LandMap,
  within: Uint8Array,
  depths: Float32Array,
  posts: readonly (readonly [x: number, z: number, radius: number])[],
  walls: readonly (readonly [Readonly<Vec3>, Readonly<Vec3>])[]
): Spells<WayBack[]> {
  const { columns, rows, west, north } = area;
  const isShut = Uint8Array.from(within, (yes, at) => Number(yes < INSIDE || depths[at]! > -0.02));
  const shut = (x: number, z: number, radius: number) => {
    for (let j = Math.ceil(z - north - radius); j <= z - north + radius; j++) {
      for (let i = Math.ceil(x - west - radius); i <= x - west + radius; i++) {
        if (i < 0 || j < 0 || i >= columns || j >= rows) continue;
        if (Math.hypot(west + i - x, north + j - z) <= radius) isShut[j * columns + i] = 1;
      }
    }
  };
  for (const [x, z, radius] of posts) shut(x, z, radius + 0.4);
  const shutLine = (a: Readonly<Vec3>, b: Readonly<Vec3>, radius: number) => {
    const steps = Math.ceil(Math.hypot(b[0] - a[0], b[2] - a[2]) * 3) || 1;
    for (let k = 0; k <= steps; k++)
      shut(a[0] + ((b[0] - a[0]) * k) / steps, a[2] + ((b[2] - a[2]) * k) / steps, radius);
  };
  for (const [i, [a, b]] of walls.entries()) {
    if (i % 500 === 0) yield;
    shutLine(a, b, BERTH);
  }
  // The walk goes over a footbridge, and whoever is down beside it cannot step up onto that
  for (const { points, width } of decks) {
    for (let i = 0; i < points.length - 1; i++)
      shutLine(points[i]!, points[i + 1]!, width / 2 + BERTH);
  }

  /** How far it is from every square to a way, by whatever is open. A trail goes round, so on that no end is ahead. */
  function* measure({ path }: Way, hurry: number): Spells<Float32Array> {
    const left = new Float32Array(columns * rows).fill(Infinity);
    const queue: number[] = [];
    for (const [s, [x, z]] of path.entries()) {
      const at = Math.round(z - north) * columns + Math.round(x - west);
      left[at] = Math.min(left[at]!, (path.length - 1 - s) * hurry);
      // Nobody gets onto a bridge but at its ends
      if (floorHeight(x, z) < groundHeight(x, z) + 0.4) queue.push(at);
    }
    for (let next = 0; next < queue.length; next++) {
      if (next % 20000 === 0) yield;
      const at = queue[next]!;
      for (const { di, dj, far } of AROUND) {
        const beside = at + dj * columns + di;
        if (isShut[beside] || left[at]! + far >= left[beside]! - 1e-3) continue;
        left[beside] = left[at]! + far;
        queue.push(beside);
      }
    }
    return left;
  }

  type Wall = (typeof walls)[number];
  const wallsNear = (x: number, z: number) =>
    walls.filter(
      ([a, b]) =>
        Math.min(a[0], b[0]) < x + STEP_ASIDE + 1 &&
        Math.max(a[0], b[0]) > x - STEP_ASIDE - 1 &&
        Math.min(a[2], b[2]) < z + STEP_ASIDE + 1 &&
        Math.max(a[2], b[2]) > z - STEP_ASIDE - 1
    );
  const crosses = (between: readonly Wall[], x: number, z: number, toX: number, toZ: number) => {
    const [dx, dz] = [toX - x, toZ - z];
    return between.some(([a, b]) => {
      const [wx, wz, ax, az] = [b[0] - a[0], b[2] - a[2], a[0] - x, a[2] - z];
      const turn = dx * wz - dz * wx;
      if (!turn) return false;
      const t = (ax * wz - az * wx) / turn;
      const u = (ax * dz - az * dx) / turn;
      return t >= 0 && t <= 1 && u >= 0 && u <= 1;
    });
  };
  const isClear = (x: number, z: number, toX: number, toZ: number) => {
    const steps = Math.ceil(Math.hypot(toX - x, toZ - z) * 3);
    for (let k = 1; k < steps; k++) {
      const [u, v] = [x + ((toX - x) * k) / steps - west, z + ((toZ - z) * k) / steps - north];
      if (isShut[Math.round(v) * columns + Math.round(u)]) return false;
    }
    return true;
  };

  const follow = (left: Float32Array, x: number, z: number): ReturnType<WayBack> => {
    const [i, j] = [Math.round(x - west), Math.round(z - north)];
    let at = j * columns + i;
    if (isShut[at]) {
      // Right next to something, so step away from it first, and not to the other side of it
      const between = wallsNear(x, z);
      let least = Infinity;
      for (let v = Math.max(0, j - STEP_ASIDE); v <= Math.min(rows - 1, j + STEP_ASIDE); v++) {
        for (let u = Math.max(0, i - STEP_ASIDE); u <= Math.min(columns - 1, i + STEP_ASIDE); u++) {
          const square = v * columns + u;
          const away = left[square]! + 4 * Math.hypot(west + u - x, north + v - z);
          if (away >= least) continue;
          if (!crosses(between, x, z, west + u, north + v)) [least, at] = [away, square];
        }
      }
      if (least === Infinity) return undefined;
    } else {
      if (left[at] === Infinity) return undefined;
      for (let step = 0; step < AIM; step++) {
        let best = at;
        let shortest = left[at]! + 0.01;
        for (const { di, dj, far } of AROUND) {
          const beside = at + dj * columns + di;
          if (left[beside]! + far < shortest) [shortest, best] = [left[beside]! + far, beside];
        }
        const [u, v] = [west + (best % columns), north + Math.floor(best / columns)];
        if (best === at || (step && !isClear(x, z, u, v))) break;
        at = best;
      }
    }
    return [west + (at % columns), north + Math.floor(at / columns)];
  };
  const waysBack: WayBack[] = [];
  for (const [n, way] of ways.entries()) {
    const left = yield* measure(way, n ? 0 : HURRY);
    waysBack.push((x, z) => follow(left, x, z));
  }
  return waysBack;
}
