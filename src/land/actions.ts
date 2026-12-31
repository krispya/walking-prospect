import { createActions, type World } from 'koota';
import type { Vec3 } from 'math';
import { BlocksView, BoxCollider, MeshCollider } from '../physics/traits.ts';
import { Transform } from '../spatial/traits.ts';
import type { Spells } from '../stream/breather.ts';
import { findOpening, type LandMap, type WholeLand } from './load.ts';
import { createWaysBack, markWithin, soundWater, traceShore } from './roam.ts';
import { Homeward, IsEdge, Land } from './traits.ts';

/** How far past where anyone can go there is still something to stand on, and to bump into. */
const MARGIN = 4;
const RAIL_HEIGHT = 1.2;
/** How high whatever keeps a child out of the water goes, and how far down into it. */
const SHORE_HEIGHT = 1.5;
/** How far down it is from any bridge to the ground, at the most. */
const UNDER_BRIDGE = 8;
/** A boulder lower than this is stepped over, and how much of its width is in the way of the others. */
const LOW_BOULDER = 0.42;
const STOUT = 0.42;
/** Where along a bench there is something in the way, from the middle of it, and how far round each. */
const BENCH = { at: [-0.65, 0, 0.65], radius: 0.34 };
const BASKET = 0.32;
/** How high a log is to whoever would climb over it. */
const LOG_HEIGHT = 0.7;
/** How far from the middle of the walk whatever stands by it has to be, or it is not in the way, and of a trail. */
const ROOM = 1.2;
const TRAIL_ROOM = 0.9;
/** How far in from where the ground stops nobody gets any further, and how high and deep that goes. */
const EDGE = 1;
const EDGE_HEIGHT = 60;

/** Gathers triangles that stop a body from either side. */
function createSolid() {
  const positions: number[] = [];
  const indices: number[] = [];
  return {
    triangle(a: Vec3, b: Vec3, c: Vec3) {
      const first = positions.length / 3;
      positions.push(...a, ...b, ...c);
      indices.push(first, first + 1, first + 2, first, first + 2, first + 1);
    },
    wall(a: Vec3, b: Vec3, height: number) {
      const up = (p: Vec3): Vec3 => [p[0], p[1] + height, p[2]];
      this.triangle(a, b, up(b));
      this.triangle(a, up(b), up(a));
    },
    build: () => ({
      positions: new Float32Array(positions),
      indices: new Uint32Array(indices),
    }),
  };
}

/** Lays the squares of ground that are asked for, each a metre across, over so many rows of them. */
function layGround(
  { area, heights }: LandMap,
  isWanted: (i: number, j: number) => boolean,
  from = 0,
  to = area.rows - 1
) {
  const { columns, west, north } = area;
  const names = new Int32Array(columns * (to - from + 1)).fill(-1);
  const positions: number[] = [];
  const indices: number[] = [];
  const corner = (i: number, j: number) => {
    const at = (j - from) * columns + i;
    if (names[at] === -1) {
      names[at] = positions.length / 3;
      positions.push(west + i, heights[j * columns + i]!, north + j);
    }
    return names[at]!;
  };
  for (let j = from; j < to; j++) {
    for (let i = 0; i < columns - 1; i++) {
      if (!isWanted(i, j)) continue;
      const a = corner(i, j);
      const b = corner(i, j + 1);
      const c = corner(i + 1, j);
      const d = corner(i + 1, j + 1);
      indices.push(a, b, c, c, b, d);
    }
  }
  return { positions: new Float32Array(positions), indices: new Uint32Array(indices) };
}

/** Rows of ground laid in one go, and things stood on it. */
const ROWS = 60;
const THINGS = 150;

/** What was put or left by the way that is about as wide as it is deep: where each is, and how far out it goes. */
export function listObstacles({ benches, baskets, boulders, stumps }: LandMap) {
  return [
    ...boulders
      .filter(([, , , , height]) => height >= LOW_BOULDER)
      .map(([x, , z, across]) => [x, z, across * STOUT]),
    ...benches.flatMap(([x, , z, turn]) =>
      BENCH.at.map((s) => [x + Math.sin(turn) * s, z + Math.cos(turn) * s, BENCH.radius])
    ),
    ...baskets.map(([x, , z]) => [x, z, BASKET]),
    ...stumps.map(([x, , z, radius]) => [x, z, radius]),
  ] as [x: number, z: number, radius: number][];
}

/**
 * Lays the rest of the ground, and puts whatever near the walk a body cannot go through on it. Somebody
 * is walking already, so it goes a little at a time, with a frame between one yield and the next. The `trunks` are
 * those of the trees on it, and how far out each goes.
 */
export function* settle(
  world: World,
  land: WholeLand,
  trunks: readonly [x: number, z: number, radius: number][]
): Spells<void> {
  const { area } = land;
  const within = yield* markWithin(land, MARGIN);
  const { i, j, wide, deep } = findOpening(land);
  const isOpen = (u: number, v: number) => u >= i && u < i + wide - 1 && v >= j && v < j + deep - 1;
  const isLeft = (u: number, v: number) => within[v * area.columns + u]! > 0 && !isOpen(u, v);
  for (let row = 0; row < area.rows - 1; row += ROWS) {
    const piece = layGround(land, isLeft, row, Math.min(area.rows - 1, row + ROWS));
    if (piece.indices.length) world.spawn(MeshCollider(piece));
    yield;
  }

  const solid = createSolid();
  const isNear = (x: number, z: number) =>
    within[Math.round(z - area.north) * area.columns + Math.round(x - area.west)]! > 0;
  const walls: [Vec3, Vec3][] = [];
  // Nobody sees much from the wrong side of the rails of a bridge
  const rails = createSolid();
  for (const { points, width } of land.decks) {
    for (let i = 0; i < points.length - 1; i++) {
      const [a, b] = [points[i]!, points[i + 1]!];
      const length = Math.hypot(b[0] - a[0], b[2] - a[2]);
      const x = ((b[2] - a[2]) / length) * (width / 2);
      const z = (-(b[0] - a[0]) / length) * (width / 2);
      const edge = (p: Vec3, side: number): Vec3 => [p[0] + x * side, p[1], p[2] + z * side];
      solid.triangle(edge(a, -1), edge(a, 1), edge(b, 1));
      solid.triangle(edge(a, -1), edge(b, 1), edge(b, -1));
      for (const side of [-1, 1]) {
        const [from, to] = [edge(a, side), edge(b, side)];
        rails.wall(from, to, RAIL_HEIGHT);
        // Nobody gets in under a bridge
        solid.wall(from, to, -UNDER_BRIDGE);
        walls.push([from, to]);
      }
    }
  }
  for (const { kind, points } of land.fences) {
    // The cables are out where nobody gets to
    if (kind === 'cable') continue;
    for (let i = 0; i < points.length - 1; i++) {
      solid.wall(points[i]!, points[i + 1]!, RAIL_HEIGHT);
      walls.push([points[i]!, points[i + 1]!]);
    }
  }
  for (const [ax, ay, az, bx, by, bz] of [...land.logs, ...land.trails.flatMap((it) => it.edging)]) {
    if (!isNear(ax, az)) continue;
    const [a, b]: Vec3[] = [
      [ax, ay - LOG_HEIGHT / 2, az],
      [bx, by - LOG_HEIGHT / 2, bz],
    ];
    solid.wall(a!, b!, LOG_HEIGHT);
    walls.push([a!, b!]);
  }
  yield;
  const depths = soundWater(land);
  // The boards are so low that what keeps a child out of the water would stand up through them
  const isUnderDeck = ([x, , z]: Vec3) => land.floorHeight(x, z) > land.groundHeight(x, z) + 0.05;
  for (const [a, b] of yield* traceShore(land, depths)) {
    if (!isNear(a[0], a[2]) || isUnderDeck(a) || isUnderDeck(b)) continue;
    const deep = (p: Vec3): Vec3 => [p[0], p[1] - SHORE_HEIGHT, p[2]];
    solid.wall(deep(a), deep(b), SHORE_HEIGHT * 2);
  }
  yield;
  world.spawn(MeshCollider(solid.build()));
  world.spawn(BlocksView, MeshCollider(rails.build()));
  yield;
  // Some trees lean over the path, and what the lidar took for the middle of one is in the way
  const standing = [...trunks, ...listObstacles(land)].filter(
    ([x, z, radius]) =>
      isNear(x, z) &&
      land.ways.every((way, n) => way.nearest(x, z).across >= (n ? TRAIL_ROOM : ROOM) + radius)
  );
  for (const [n, [x, z, radius]] of standing.entries()) {
    if (n % THINGS === 0) yield;
    world.spawn(
      Transform({ position: [x, land.groundHeight(x, z) + 1, z] }),
      BoxCollider({ halfExtents: [radius, 1.5, radius] })
    );
  }
  yield;
  world.add(Homeward({ waysBack: yield* createWaysBack(land, within, depths, standing, walls) }));
  world.query(IsEdge).destroyAll();
}

export const landActions = createActions((world) => ({
  /** Puts the ground underfoot where the walk begins, and keeps whoever is on it from leaving that. */
  open: (land: LandMap) => {
    world.add(Land(land));
    const { i, j, wide, deep } = findOpening(land);
    const isOpen = (u: number, v: number) => u >= i && u < i + wide - 1 && v >= j && v < j + deep - 1;
    world.spawn(MeshCollider(layGround(land, isOpen)));
    const edge = createSolid();
    const [west, north] = [land.area.west + i + EDGE, land.area.north + j + EDGE];
    const [east, south] = [west + wide - 1 - 2 * EDGE, north + deep - 1 - 2 * EDGE];
    const corners = [
      [west, -EDGE_HEIGHT, north],
      [east, -EDGE_HEIGHT, north],
      [east, -EDGE_HEIGHT, south],
      [west, -EDGE_HEIGHT, south],
    ] as [Vec3, Vec3, Vec3, Vec3];
    for (const [n, corner] of corners.entries())
      edge.wall(corner, corners[(n + 1) % 4]!, 2 * EDGE_HEIGHT);
    world.spawn(IsEdge, MeshCollider(edge.build()));
  },
}));
