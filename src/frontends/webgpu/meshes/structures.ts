import { vec3, type Vec3 } from 'math';
import { mulberry32 } from 'math/random';
import type { LandMap, WholeLand } from '../../../land/load.ts';
import type { Spells } from '../../../stream/breather.ts';
import { VERTEX_FLOATS } from '../gpu.ts';
import type { Range } from '../scenery.ts';
import { emptyBox, growBox } from '../sight.ts';
import { addBoulder } from './boulders.ts';
import { createBuilder, type Builder, type Mesh } from './builder.ts';
import { addCreek } from './creek.ts';
import { layBanks } from '../water/banks.ts';

/** The fence: how high its top rail is, how far off the ground its mesh ends, and how thick each part is. */
const FENCE = { high: 1.12, low: 0.07, post: 0.027, rail: 0.021, wire: 0.011 };
/** From the foot of the mesh to the top of it. */
export const WIRE_HIGH = FENCE.high - FENCE.rail - FENCE.low;
/** The same for the cables round the beach, with how far down the posts go. */
const CABLES = { highs: [0.3, 0.58], post: 0.045, top: 0.66, foot: 1.4, thick: 0.008 };
/** How far apart the posts of the bridge are, how thick, and how high its two rails. */
const BRIDGE = { bay: 1.15, post: 0.105, top: 1.12, rails: [0.5, 0.94], rail: 0.062 };
/** Half of how wide a stake behind the logs of a trail is, and how deep, and how thick the wire round it. */
const STAKE = { across: 0.034, deep: 0.019, wire: 0.004 };
/** Metres to a square of still water. The ground hides it where it goes past the edge of a pool. */
const SHEET = 4;

export type Structures = ReturnType<typeof buildStructures> extends Spells<infer T> ? T : never;

type Roll = () => number;

/** The fixed geometry along the walk, the banks of the water, and the still water by itself. */
export function* buildStructures(land: WholeLand) {
  const builder = createBuilder();
  // The wire between the posts is seen through, so it is drawn by itself after all the rest
  const wire = createBuilder();
  const state = mulberry32.create(41);
  const roll = () => mulberry32.sample(state);
  const ponds = createBuilder();
  addPools(ponds, land);
  const banks = layBanks(land);
  yield;
  addFences(builder, wire, land);
  yield;
  addBridge(builder, land, roll);
  yield;
  const creek = yield* addCreek(builder, land, banks.heightAt);
  yield;
  for (const boulder of land.boulders) {
    addBoulder(builder, creek.moss, boulder, waterAt(land, boulder), roll);
    yield;
  }
  for (const bench of land.benches) addBench(builder, bench, roll);
  for (const basket of land.baskets) addBasket(builder, basket);
  yield;
  for (const log of land.logs) addLog(builder, log, roll, 3, roll());
  yield;
  for (const trail of land.trails) addEdging(builder, trail, roll);
  for (const stump of land.stumps) addStump(builder, stump, roll);
  yield;
  return {
    ...builder.build(),
    wire: wire.build(),
    ponds: ponds.build(),
    banks,
    creek: { ...creek, moss: new Uint32Array(creek.moss) },
  };
}

/** Puts the triangles that stand on each block of ground together, so that each can be left out. */
export function sortByBlock({ vertices, indices }: Mesh, area: LandMap['area']) {
  const across = Math.ceil(area.columns / area.block);
  const triangles = new Map<number, number[]>();
  for (let i = 0; i < indices.length; i += 3) {
    let x = 0;
    let z = 0;
    for (let k = 0; k < 3; k++) {
      x += vertices[indices[i + k]! * VERTEX_FLOATS]! / 3;
      z += vertices[indices[i + k]! * VERTEX_FLOATS + 2]! / 3;
    }
    const column = Math.floor((x - area.west) / area.block);
    const row = Math.floor((z - area.north) / area.block);
    const block = row * across + column;
    const corners = [indices[i]!, indices[i + 1]!, indices[i + 2]!];
    const others = triangles.get(block);
    if (others) others.push(...corners);
    else triangles.set(block, corners);
  }
  let first = 0;
  const sorted = new Uint32Array(indices.length);
  const blocks = [...triangles.values()].map((corners): Range => {
    const box = emptyBox();
    for (const corner of corners) {
      const at = corner * VERTEX_FLOATS;
      growBox(box, vertices.subarray(at, at + 3));
    }
    sorted.set(corners, first);
    const count = corners.length;
    first += count;
    return { box, first: first - count, count };
  });
  return { vertices, indices: sorted, blocks };
}

/** How high the water stands that a rock is in or next to, or how low its foot is where there is none. */
function waterAt({ creek }: LandMap, [x, y, z, across]: WholeLand['boulders'][number]) {
  for (const [cx, cy, cz, half] of creek)
    if (Math.hypot(cx - x, cz - z) < half + across * 0.6) return cy;
  return y - 0.2;
}

/** Whether a point is within a line that goes round something. */
export function isWithin(ring: readonly (readonly [x: number, z: number])[], x: number, z: number) {
  let isIn = false;
  for (const [i, [ax, az]] of ring.entries()) {
    const [bx, bz] = ring[(i + 1) % ring.length]!;
    if (az > z !== bz > z && x < ax + ((z - az) / (bz - az)) * (bx - ax)) isIn = !isIn;
  }
  return isIn;
}

/** Sheets of still water. */
function addPools(builder: Builder, { pools }: LandMap) {
  for (const { level, shore } of pools) {
    builder.kind('pond');
    const [xs, zs] = [shore.map(([x]) => x), shore.map(([, z]) => z)];
    const [west, north] = [Math.min(...xs), Math.min(...zs)].map((v) => Math.floor(v / SHEET) - 1);
    const [east, south] = [Math.max(...xs), Math.max(...zs)].map((v) => Math.ceil(v / SHEET) + 1);
    // Wherever a corner of a square is in it, or next to one that is
    const isWet = (i: number, j: number) =>
      [-1, 0, 1, 2].some((dj) =>
        [-1, 0, 1, 2].some((di) => isWithin(shore, (i + di) * SHEET, (j + dj) * SHEET))
      );
    const corners = new Map<string, number>();
    const corner = (i: number, j: number) => {
      const key = `${i} ${j}`;
      const known = corners.get(key) ?? builder.vertex([i * SHEET, level, j * SHEET], [0, 1, 0]);
      corners.set(key, known);
      return known;
    };
    for (let j = north!; j < south!; j++) {
      for (let i = west!; i < east!; i++) {
        if (!isWet(i, j)) continue;
        const [a, b, c, d] = [corner(i, j), corner(i, j + 1), corner(i + 1, j), corner(i + 1, j + 1)];
        builder.triangle(a, b, c);
        builder.triangle(c, b, d);
      }
    }
  }
}

const raised = (p: ArrayLike<number>, up: number): Vec3 => [p[0]!, p[1]! + up, p[2]!];

/** A straight piece of steel or wood from one point to another, so thick across and so deep. */
function addBeam(builder: Builder, a: Vec3, b: Vec3, across: number, deep: number) {
  const run = vec3.subtract(vec3.create(), b, a);
  const length = vec3.length(run);
  vec3.scale(run, run, 1 / length);
  const level = Math.hypot(run[0], run[2]);
  // Off to one side, level with the ground, and then square to both
  const side: Vec3 = level > 1e-3 ? [-run[2] / level, 0, run[0] / level] : [1, 0, 0];
  const up = vec3.cross(vec3.create(), side, run);
  builder.box([length / 2, 0, 0], [length / 2, deep, across], ([s, h, out]) => [
    a[0] + run[0] * s + up[0] * h + side[0] * out,
    a[1] + run[1] * s + up[1] * h + side[1] * out,
    a[2] + run[2] * s + up[2] * h + side[2] * out,
  ]);
}

/**
 * Something round that goes through a line of points, as thick as it says at each. The second number of its
 * kind goes on along it, in metres.
 */
function addRound(
  builder: Builder,
  points: readonly Vec3[],
  radius: (t: number, side: number) => number,
  sides: number
) {
  const first: number[] = [];
  let along = 0;
  for (const [i, p] of points.entries()) {
    const [before, after] = [
      points[Math.max(0, i - 1)]!,
      points[Math.min(points.length - 1, i + 1)]!,
    ];
    if (i) along += vec3.distance(points[i - 1]!, p);
    const run = vec3.normalize(vec3.create(), vec3.subtract(vec3.create(), after, before));
    const side = vec3.normalize(
      vec3.create(),
      vec3.cross(vec3.create(), run, Math.abs(run[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])
    );
    const up = vec3.cross(vec3.create(), side, run);
    for (let k = 0; k <= sides; k++) {
      const angle = (k / sides) * Math.PI * 2;
      const [c, s] = [Math.cos(angle), Math.sin(angle)];
      const out: Vec3 = [side[0] * c + up[0] * s, side[1] * c + up[1] * s, side[2] * c + up[2] * s];
      const vertex = builder.vertex(
        vec3.scaleAndAdd(vec3.create(), p, out, radius(i / (points.length - 1), k % sides)),
        out,
        along
      );
      if (!k) first.push(vertex);
    }
  }
  for (let i = 0; i < points.length - 1; i++) {
    for (let k = 0; k < sides; k++) {
      const [a, b] = [first[i]! + k, first[i + 1]! + k];
      builder.triangle(a, a + 1, b);
      builder.triangle(b, a + 1, b + 1);
    }
  }
}

/** The end of something round, where it was sawn off. The second number is how far out from its heart it is. */
function addCut(
  builder: Builder,
  middle: Vec3,
  way: Vec3,
  radius: (side: number) => number,
  sides: number
) {
  const side = vec3.normalize(
    vec3.create(),
    vec3.cross(vec3.create(), way, Math.abs(way[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])
  );
  const up = vec3.cross(vec3.create(), side, way);
  const heart = builder.vertex(middle, way);
  const rim = Array.from({ length: sides }, (_, k) => {
    const [c, s] = [Math.cos((k / sides) * Math.PI * 2), Math.sin((k / sides) * Math.PI * 2)];
    const r = radius(k);
    return builder.vertex(
      [
        middle[0] + (side[0] * c + up[0] * s) * r,
        middle[1] + (side[1] * c + up[1] * s) * r,
        middle[2] + (side[2] * c + up[2] * s) * r,
      ],
      way,
      r
    );
  });
  for (const [k, at] of rim.entries()) builder.triangle(heart, at, rim[(k + 1) % sides]!);
}

/**
 * Black steel posts with a round rail along the top of them and mesh below it, and out in the water round
 * the beach low posts with two cables.
 */
function addFences(builder: Builder, wire: Builder, { fences }: LandMap) {
  for (const { kind, points } of fences) {
    let along = 0;
    for (const [i, p] of points.entries()) {
      const next = points[i + 1];
      if (kind === 'cable') {
        builder.kind('steel', 0.4);
        builder.lathe(
          raised(p, -CABLES.foot),
          [
            [0, CABLES.post],
            [CABLES.foot + CABLES.top, CABLES.post],
            [CABLES.foot + CABLES.top + 0.025, CABLES.post * 0.6],
            [CABLES.foot + CABLES.top + 0.03, 0],
          ],
          8
        );
        if (!next) continue;
        for (const up of CABLES.highs)
          addBeam(builder, raised(p, up), raised(next, up), CABLES.thick, CABLES.thick);
        continue;
      }
      builder.kind('steel');
      const { high, low, post, rail, wire: thin } = FENCE;
      builder.box([p[0], p[1] + high / 2 - 0.12, p[2]], [post, high / 2 + 0.12, post]);
      if (!next) continue;
      addRound(builder, [raised(p, high), raised(next, high)], () => rail, 7);
      addBeam(builder, raised(p, low), raised(next, low), thin, thin);
      const length = Math.hypot(next[0] - p[0], next[2] - p[2]);
      const n: Vec3 = [-(next[2] - p[2]) / length, 0, (next[0] - p[0]) / length];
      const corners = (
        [
          [p, 0, along],
          [next, 0, along + length],
          [next, 1, along + length],
          [p, 1, along],
        ] as const
      ).map(([at, up, run]) => {
        wire.kind('mesh', up * 0.98, run);
        return wire.vertex(raised(at, up ? high - rail : low), n);
      });
      wire.triangle(corners[0]!, corners[1]!, corners[2]!);
      wire.triangle(corners[0]!, corners[2]!, corners[3]!);
      along += length;
    }
  }
}

/** The bridge over the Fallkill: planks across logs, and rails that are poles with their bark off, on round posts. */
function addBridge(builder: Builder, { decks }: LandMap, roll: Roll) {
  for (const { points, width } of decks) {
    const half = width / 2;
    const lengths = points.map((p, i) => (i ? vec3.distance(points[i - 1]!, p) : 0));
    const total = lengths.reduce((sum, v) => sum + v, 0);
    /** So far along the bridge, up from its boards, and out to its right. */
    const at = (s: number, up: number, out: number): Vec3 => {
      let i = 1;
      let left = s;
      while (i < points.length - 1 && left > lengths[i]!) left -= lengths[i++]!;
      const [a, b] = [points[i - 1]!, points[i]!];
      const t = left / lengths[i]!;
      const level = Math.hypot(b[0] - a[0], b[2] - a[2]);
      return [
        a[0] + (b[0] - a[0]) * t - ((b[2] - a[2]) / level) * out,
        a[1] + (b[1] - a[1]) * t + up,
        a[2] + (b[2] - a[2]) * t + ((b[0] - a[0]) / level) * out,
      ];
    };
    const planks = Math.round(total / 0.19);
    for (let k = 0; k < planks; k++) {
      builder.kind('timber', 0.45 * roll(), roll());
      const s = ((k + 0.5) / planks) * total;
      const lift = (roll() - 0.5) * 0.008;
      addBeam(
        builder,
        at(s, lift - 0.036, -half + 0.02 * roll()),
        at(s, lift - 0.036, half - 0.02 * roll()),
        total / planks / 2 - 0.005,
        0.036
      );
    }
    // The logs that it lies on, and a curb of the same to either side
    const steps = Array.from({ length: 7 }, (_, i) => (i / 6) * total);
    for (const out of [-half + 0.2, -half * 0.35, half * 0.35, half - 0.2]) {
      builder.kind('timber', 0.8, roll());
      const line = steps.map((s) => at(s * 1.06 - total * 0.03, -0.24, out));
      addRound(builder, line, () => 0.17, 8);
    }
    for (const out of [-half, half]) {
      builder.kind('timber', 0.6 + 0.2 * roll(), roll());
      const curb = steps.map((s) => at(s, 0.07, out * 0.96));
      addRound(builder, curb, () => 0.075, 8);
      const bays = Math.round(total / BRIDGE.bay);
      for (let k = 0; k <= bays; k++) {
        const s = (k / bays) * total;
        const isEnd = k === 0 || k === bays;
        const [thick, top] = isEnd
          ? [BRIDGE.post * 1.3, BRIDGE.top + 0.12]
          : [BRIDGE.post, BRIDGE.top];
        const lean = (roll() - 0.5) * 0.02;
        builder.kind('timber', 0.55 + 0.35 * roll(), roll());
        const foot = at(s, isEnd ? -0.9 : -0.42, out);
        const head = at(s, top, out + lean);
        addRound(builder, [foot, head], (t) => thick * (1.06 - 0.1 * t), 9);
        builder.kind('sawn', 0.5);
        addCut(builder, head, [0, 1, 0], () => thick * 0.96, 9);
      }
      for (const [n, up] of BRIDGE.rails.entries()) {
        builder.kind('timber', 0.5 + 0.35 * roll(), roll());
        const swell = Array.from({ length: 7 }, () => 1 + 0.16 * (roll() - 0.5));
        const line = steps.map((s, i) =>
          at(s, up + (roll() - 0.5) * 0.03, out + (i && i < 6 ? (roll() - 0.5) * 0.02 : 0))
        );
        addRound(builder, line, (t) => BRIDGE.rail * (n ? 1.12 : 1) * swell[Math.round(t * 6)]!, 8);
      }
    }
  }
}

/** A bench as there are all over the parks of the city: slats on frames of cast iron, with a hoop to each side for an arm. */
function addBench(builder: Builder, [x, y, z, turn]: WholeLand['benches'][number], roll: Roll) {
  // The way whoever sits there looks, and along the bench
  const [fx, fz] = [Math.cos(turn), -Math.sin(turn)];
  const at = ([s, up, ahead]: Vec3): Vec3 => [
    x + fz * s + fx * ahead,
    y + up,
    z - fx * s + fz * ahead,
  ];
  const LONG = 0.95;
  for (const side of [-LONG + 0.1, 0, LONG - 0.1]) {
    builder.kind('steel', 0.2);
    const bar = (a: [up: number, ahead: number], b: [up: number, ahead: number]) =>
      addBeam(builder, at([side, a[0], a[1]]), at([side, b[0], b[1]]), 0.024, 0.02);
    bar([-0.1, 0.2], [0.4, 0.19]);
    bar([-0.1, -0.27], [0.42, -0.21]);
    bar([0.4, 0.22], [0.37, -0.22]);
    bar([0.37, -0.21], [0.84, -0.36]);
    if (!side) continue;
    const hoop = Array.from({ length: 13 }, (_, k): Vec3 => {
      const angle = (k / 12) * Math.PI * 1.25 - 0.35;
      return at([side, 0.44 + 0.2 * Math.sin(angle), 0.02 + 0.2 * Math.cos(angle)]);
    });
    addRound(builder, hoop, () => 0.016, 6);
  }
  const slat = (up: number, ahead: number, lean: number) => {
    builder.kind('slat', roll(), roll());
    const [c, s] = [Math.cos(lean), Math.sin(lean)];
    builder.box([0, 0, 0], [LONG, 0.017, 0.038], ([a, b, d]) =>
      at([a, up + b * c - d * s, ahead + b * s + d * c])
    );
  };
  for (let k = 0; k < 5; k++) slat(0.425 - 0.008 * k, 0.19 - 0.088 * k, -0.08);
  for (let k = 0; k < 4; k++) slat(0.5 + 0.1 * k, -0.235 - 0.031 * k, -1.27);
}

/** A waste basket of steel bars, wider at the top, with a bag in it. */
function addBasket(builder: Builder, [x, y, z]: Vec3) {
  const [foot, top, high] = [0.23, 0.3, 0.86];
  builder.kind('liner');
  builder.lathe(
    [x, y, z],
    [
      [0.05, foot - 0.03],
      [high - 0.04, top - 0.03],
      [high, top - 0.005],
      [high - 0.1, top - 0.06],
      [high - 0.22, 0],
    ],
    16
  );
  builder.kind('steel', 0.1);
  for (let k = 0; k < 20; k++) {
    const angle = (k / 20) * Math.PI * 2;
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    addBeam(
      builder,
      [x + c * foot, y + 0.03, z + s * foot],
      [x + c * top, y + high, z + s * top],
      0.012,
      0.003
    );
  }
  for (const [up, wide] of [
    [0.05, foot],
    [high * 0.5, (foot + top) / 2],
    [high, top + 0.004],
  ] as const) {
    const ring = Array.from({ length: 17 }, (_, k): Vec3 => {
      const angle = (k / 16) * Math.PI * 2;
      return [x + Math.cos(angle) * wide, y + up, z + Math.sin(angle) * wide];
    });
    addRound(builder, ring, () => 0.011, 5);
  }
}

/** A tree that was left to lie: a little bent, thinner to one end, with so many stubs where its boughs were, and so far gone. */
function addLog(
  builder: Builder,
  [ax, ay, az, bx, by, bz, radius]: WholeLand['logs'][number],
  roll: Roll,
  stubs: number,
  age: number
) {
  const SIDES = 10;
  const [a, b]: [Vec3, Vec3] = [
    [ax, ay, az],
    [bx, by, bz],
  ];
  const long = vec3.distance(a, b);
  const level = Math.hypot(bx - ax, bz - az);
  const side: Vec3 = [-(bz - az) / level, 0, (bx - ax) / level];
  const [sag, bow] = [0.02 * long * roll(), 0.09 * long * (roll() - 0.5)];
  const line = Array.from({ length: 9 }, (_, i): Vec3 => {
    const t = i / 8;
    const bend = 4 * t * (1 - t);
    const p = vec3.lerp(vec3.create(), a, b, t);
    return [p[0] + side[0] * bow * bend, p[1] - sag * bend, p[2] + side[2] * bow * bend];
  });
  const knots = Array.from({ length: SIDES }, () => 1 + 0.14 * (roll() - 0.5));
  const thick = (t: number, k: number) => radius * (1.12 - 0.42 * t) * knots[k]!;
  builder.kind('bark', 0.15 + 0.8 * age, 10 * roll());
  addRound(builder, line, thick, SIDES);
  const way = vec3.normalize(vec3.create(), vec3.subtract(vec3.create(), b, a));
  builder.kind('sawn', 0.3 + 0.6 * age);
  addCut(builder, a, vec3.scale(vec3.create(), way, -1), (k) => thick(0, k), SIDES);
  addCut(builder, b, way, (k) => thick(1, k), SIDES);
  for (let k = 0; k < stubs; k++) {
    const t = 0.25 + 0.6 * roll();
    const foot = line[Math.round(t * 8)]!;
    const out = roll() < 0.5 ? -1 : 1;
    const reach = radius * (1.6 + 1.6 * roll());
    const tip: Vec3 = [
      foot[0] + side[0] * out * reach + way[0] * reach * 0.7,
      foot[1] + reach * (0.2 + 0.8 * roll()),
      foot[2] + side[2] * out * reach + way[2] * reach * 0.7,
    ];
    builder.kind('bark', 0.15 + 0.8 * age, 10 * roll());
    addRound(builder, [foot, tip], (s) => radius * (0.3 - 0.12 * s), 6);
    builder.kind('sawn', 0.8);
    addCut(
      builder,
      tip,
      vec3.normalize(vec3.create(), vec3.subtract(vec3.create(), tip, foot)),
      () => radius * 0.18,
      6
    );
  }
}

/**
 * The logs that a trail is laid between. What keeps them from rolling off down the hill is a stake near each end,
 * split from a length of wood and driven in behind them, with a turn of wire round the two.
 */
function addEdging(
  builder: Builder,
  { path, edging }: Pick<WholeLand['trails'][number], 'path' | 'edging'>,
  roll: Roll
) {
  const { across, deep, wire } = STAKE;
  for (const log of edging) {
    // Most were laid only a few years ago
    addLog(builder, log, roll, roll() < 0.3 ? 1 : 0, roll() ** 2.2);
    const [ax, ay, az, bx, by, bz, radius] = log;
    const long = Math.hypot(bx - ax, bz - az);
    const [middleX, middleZ] = [(ax + bx) / 2, (az + bz) / 2];
    const [nearX, nearZ] = path.reduce((best, at) =>
      Math.hypot(at[0] - middleX, at[1] - middleZ) < Math.hypot(best[0] - middleX, best[1] - middleZ)
        ? at
        : best
    );
    // Away from where people walk
    const side: Vec3 = [-(bz - az) / long, 0, (bx - ax) / long];
    const out = side[0] * (middleX - nearX) + side[2] * (middleZ - nearZ) > 0 ? 1 : -1;
    for (const s of long < 1.6 ? [0.5] : [0.32 / long, 1 - 0.32 / long]) {
      const t = s + (roll() - 0.5) * 0.06;
      const thick = radius * (1.12 - 0.42 * t);
      const heart: Vec3 = [ax + (bx - ax) * t, ay + (by - ay) * t, az + (bz - az) * t];
      const beside = (up: number, away: number): Vec3 => [
        heart[0] + side[0] * out * away,
        heart[1] + up,
        heart[2] + side[2] * out * away,
      ];
      const lean = (roll() - 0.3) * 0.05;
      const high = thick + 0.03 + 0.1 * roll();
      builder.kind('timber', 0.1 + 0.4 * roll(), roll());
      addBeam(
        builder,
        beside(-thick - 0.2, thick + deep),
        beside(high, thick + deep + lean),
        across * (0.8 + 0.5 * roll()),
        deep
      );
      const loop = Array.from({ length: 11 }, (_, k): Vec3 => {
        const angle = (k / 10) * Math.PI * 2;
        // Round the stake too, on that side of it
        const reach = thick * 1.07 + (Math.cos(angle) > 0.4 ? deep * 2 : 0);
        return beside(Math.sin(angle) * thick * 1.07, Math.cos(angle) * reach);
      });
      builder.kind('steel', 0.2);
      addRound(builder, loop, () => wire, 4);
    }
  }
}

/** What is left of a tree that was sawn off near the ground, with its roots going out from it. */
function addStump(builder: Builder, [x, y, z, radius]: WholeLand['stumps'][number], roll: Roll) {
  const SIDES = 18;
  const high = Math.min(0.42, 0.16 + radius * 0.4) * (0.8 + 0.4 * roll());
  const lobes = Array.from({ length: 5 }, () => ({ at: roll() * Math.PI * 2, much: roll() }));
  const swell = Array.from({ length: SIDES }, (_, k) => {
    const angle = (k / SIDES) * Math.PI * 2;
    return lobes.reduce(
      (sum, { at, much }) => sum + much * Math.max(0, Math.cos(angle - at)) ** 6,
      0
    );
  });
  const levels = [-0.25, 0, high * 0.35, high];
  builder.kind('bark', 0.3, 10 * roll());
  addRound(
    builder,
    levels.map((up): Vec3 => [x, y + up, z]),
    (t, k) => radius * (1 + (1 - t) ** 2 * (0.3 + 0.55 * swell[k]!)),
    SIDES
  );
  builder.kind('sawn', 0.1 + 0.3 * roll());
  addCut(builder, [x, y + high, z], [0, 1, 0], () => radius, SIDES);
}
