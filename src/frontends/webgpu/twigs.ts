import { SPECIES, type Species } from '../../flora/species.ts';
import type { Spells } from '../../stream/breather.ts';
import { dot, followLimb, toward, type Way } from './boughs.ts';
import { LEAF_WORDS } from './crowns.ts';
import { createCubes } from './cubes.ts';
import { FOLIAGE } from './foliage.ts';
import { LIMB_WORDS } from './meshes/plants.ts';

/**
 * What the clumps of leaves are on. The survey has the boughs, and most clumps lie further from one than
 * they are large, so each is joined to the wood near by, or to a clump that already is, by a twig. They
 * fork as they go, and each is as thick as all it carries needs.
 *
 * The nearest wood is square to the side of the bough, and no twig grows like that. So one leaves from further
 * back, to go on much as the bough does, and bends from there to its leaves. The heaviest of those that leave
 * from a clump goes on from the twig that came to it, and the rest fork from that.
 */

/** The farthest a twig goes, in metres. The place it leaves from goes in a byte to an axis. */
const LONGEST = 4;
const STEPS = 127 / LONGEST;
/** How much of a detour is worth it for a shorter twig, and how much longer a twig may be to leave less squarely. */
const DETOUR = 0.55;
const TURNING = 2;
/** How much of the way of a bough, and of a twig, whatever leaves the side of it sets out with. */
const ALONG = [0.9, 0.7] as const;
/** How far a twig goes the way it set out before it turns to its leaves, for its length. In step with twigBend. */
export const TWIG_BOW = 0.42;
/** Pieces to a twig close by. Further off it has half as many. */
export const TWIG_PIECES = 4;
/** The radius that one ends at if nothing goes on from it, in meters. */
const POINT = 0.0015;
/** Metres across the cubes that wood and clumps are looked up in. */
const CUBE = 2;
/** Steps to a metre in LEAF_LAYOUT along the ground and up. */
const GROUND_STEPS = 64;
const HEIGHT_STEPS = 256;
/** The largest clump that is close enough to the walk for anybody to see what it is on. */
const NEARBY = 0.9;
/**
 * How low a clump of a bush has to be to stand on the ground, how far another can be under one that does not,
 * and how far apart those are that come up from one place.
 */
const LOW = 0.7;
const REACH = 1.6;
const ROOT = 0.55;
/** How high the highest clump of a bush can be. */
const HIGHEST = 2.8;
/** Steps of a radius to a metre. */
const GIRTH_STEPS = 4000;
/** The radius of a stem that a bush stands on, and of one further up it. No twig of a tree has just these. */
export const BUSH_STEMS = [0.013, 0.00625].map((radius) => Math.round(radius * GIRTH_STEPS));
/** What stands on stems of its own where the survey has no wood for it. Vines do not, or leaves that all come from the ground. */
const isBush = (kind: number) => {
  const { habit } = FOLIAGE[SPECIES[kind]!];
  return !VINES.includes(SPECIES[kind]!) && (!habit || habit === 'stem');
};
const VINES: readonly Species[] = ['ivy', 'bittersweet', 'porcelainBerry'];

/** How many clumps are joined between one breath and the next, and how many limbs are gone along. */
const AT_ONCE = 64;
const LIMBS_AT_ONCE = 1024;

/** The cubes along an axis up to so many away, the one something is in before those next to it. */
const NEAREST_FIRST = [[0], [0, -1, 1], [0, -1, 1, -2, 2]];

/** How far it is to a cube along an axis, which lies so many away. */
const gapTo = (v: number, cube: number, away: number) =>
  away < 0 ? v - (cube + 1) * CUBE : away > 0 ? cube * CUBE - v : 0;

type Place = readonly [number, number, number];

/** What a twig may leave from: no further off than this, so much longer to turn, and so far below for its length. */
type Bounds = { longest: number; turning: number; rise: number };
const TWIG: Bounds = { longest: LONGEST, turning: TURNING, rise: -2 };
/** A stem is not along the level, or it would be a bridge. */
const STEM: Bounds = { longest: REACH, turning: 0, rise: 0.4 };
const SHOOT: Bounds = { longest: ROOT, turning: 0, rise: -2 };

/** Places that a twig can leave from, and which way whatever is there goes. */
function createNet(room: number) {
  const cubes = createCubes(room, CUBE);
  const spots = new Float32Array(room * 3);
  const ways = new Float32Array(room * 3);
  const costs = new Float32Array(room);
  const found = { index: -1, far: Infinity };
  /** Takes in the place that is next in `spots` and `ways`. */
  const take = (owner: number, cost: number) => {
    const at = taken * 3;
    costs[taken++] = cost;
    // By the place as it is kept, for whoever looks to find it in the same cube
    return cubes.add(spots[at]!, spots[at + 1]!, spots[at + 2]!, owner);
  };
  let taken = 0;
  return {
    spots,
    ways,
    has: cubes.has,
    take,
    /** A twig from it counts as so much longer as it costs. */
    add(spot: Place, way: Place, owner: number, cost = 0) {
      spots.set(spot, taken * 3);
      ways.set(way, taken * 3);
      return take(owner, cost);
    },
    /**
     * Finds where on a tree the twig to a place counts as shortest, among the cubes up to so many away, if
     * any does as less than `far`. Whatever it finds rules out most of the cubes that are left.
     */
    nearest(
      x: number,
      y: number,
      z: number,
      owner: number,
      away: number,
      far: number,
      { longest, turning, rise }: Bounds
    ) {
      found.index = -1;
      const [west, foot, north] = [cubes.cell(x), cubes.cell(y), cubes.cell(z)];
      const turns = NEAREST_FIRST[away]!;
      let reach = Math.min(longest, far) ** 2;
      for (const di of turns) {
        const across = gapTo(x, west + di, di) ** 2;
        if (across > reach) continue;
        for (const dj of turns) {
          const up = across + gapTo(y, foot + dj, dj) ** 2;
          if (up > reach) continue;
          for (const dk of turns) {
            if (up + gapTo(z, north + dk, dk) ** 2 > reach) continue;
            let index = cubes.first(west + di, foot + dj, north + dk, owner);
            for (; index >= 0; index = cubes.after(index)) {
              const at = index * 3;
              const [a, b, c] = [x - spots[at]!, y - spots[at + 1]!, z - spots[at + 2]!];
              const square = a * a + b * b + c * c;
              if (square > reach) continue;
              const gap = Math.sqrt(square);
              if (b < rise * gap) continue;
              // The cosine of how far the twig turns from the way of the wood
              const along = a * ways[at]! + b * ways[at + 1]! + c * ways[at + 2]!;
              const turn = along / Math.max(gap, 1e-6);
              const length = gap * (1 + turning * (1 - turn)) + costs[index]!;
              if (length >= far) continue;
              [found.index, far] = [index, length];
              reach = Math.min(longest, far) ** 2;
            }
          }
        }
      }
      found.far = far;
      return found;
    },
  };
}

export type Wood = ReturnType<typeof createNet>;

/** Which tree a limb or a clump is of. Its number comes round again, but not for one of the same kind near by. */
export const ownerOf = (kind: number, tree: number) => kind | (tree << 8);

/** Points along every limb as it is drawn, for the twigs to leave from. Takes them as bendLimbs leaves them. */
export function* gatherWood(words: Uint16Array, owners: ArrayLike<number>): Spells<Wood> {
  const steps = new Uint16Array(owners.length);
  let room = 0;
  const limbs: ReturnType<typeof followLimb>[] = [];
  for (let i = 0; i < owners.length; i++) {
    if (i % LIMBS_AT_ONCE === 0) yield;
    const limb = followLimb(words, i * LIMB_WORDS);
    limbs.push(limb);
    room += steps[i] = 1 + Math.ceil(limb.long / 0.25);
  }
  const net = createNet(room);
  let to = 0;
  for (const [i, limb] of limbs.entries()) {
    if (i % LIMBS_AT_ONCE === 0) yield;
    for (let k = 0; k < steps[i]!; k++, to += 3) {
      const t = (k + 0.5) / steps[i]!;
      limb.at(t, net.spots, to);
      limb.way(t, net.ways, to);
      net.take(owners[i]!, 0);
    }
  }
  return net;
}

/** Which way a twig comes to its leaves, that goes so far and set out so. */
const arrive = (way: Place, out: Place) => {
  const bow = Math.hypot(...way) * TWIG_BOW;
  return toward(way[0] - out[0] * bow, way[1] - out[1] * bow, way[2] - out[2] * bow);
};

/** Between the way of the wood and the way to the leaves. */
function setOut(wood: ArrayLike<number>, way: Place, share: number): Way {
  const [x, y, z] = toward(...way);
  return toward(x + wood[0]! * share, y + wood[1]! * share, z + wood[2]! * share);
}

/** Joins the clumps of a block to the wood, in the last four words of each. See LEAF_LAYOUT. */
export function* growTwigs(
  words: Uint16Array,
  first: number,
  count: number,
  wood: Wood,
  groundAt: (x: number, z: number) => number
): Spells<void> {
  const near: number[] = [];
  for (let i = 0; i < count; i++) {
    if ((words[(first + i) * LEAF_WORDS + 3]! >> 8) * 0.02 < NEARBY) near.push(i);
  }
  if (!near.length) return;
  const place = (i: number): Place => {
    const at = (first + i) * LEAF_WORDS;
    return [words[at]! / GROUND_STEPS, words[at + 1]! / HEIGHT_STEPS, words[at + 2]! / GROUND_STEPS];
  };
  const ownerAt = (i: number) => {
    const at = (first + i) * LEAF_WORDS;
    return ownerOf(words[at + 3]! & 255, words[at + 6]! & 255);
  };
  // How long a twig to the wood of its own tree counts as, and where on that it leaves from
  const from = new Int32Array(count).fill(-1);
  const gaps = new Float32Array(count).fill(Infinity);
  for (const [turn, i] of near.entries()) {
    if (turn % AT_ONCE === 0) yield;
    const owner = ownerAt(i);
    if (!wood.has(owner)) continue;
    const [x, y, z] = place(i);
    for (let away = 1; away <= 2 && from[i]! < 0; away++) {
      const { index, far } = wood.nearest(x, y, z, owner, away, Infinity, TWIG);
      [from[i], gaps[i]] = [index, far];
    }
  }
  near.sort((a, b) => gaps[a]! - gaps[b]!);
  const joined = createNet(near.length);
  const others = new Int32Array(near.length);
  const paths = new Float32Array(count);
  const parents = new Int32Array(count).fill(-1);
  const carries = new Uint16Array(count).fill(1);
  const order: number[] = [];
  const runs = new Map<number, Place>();
  for (const [turn, i] of near.entries()) {
    if (turn % AT_ONCE === 0) yield;
    const owner = ownerAt(i);
    const spot = place(i);
    const { index, far } = joined.nearest(...spot, owner, 1, gaps[i]!, TWIG);
    if (far === Infinity) continue;
    if (index >= 0) parents[i] = others[index]!;
    const start =
      parents[i]! < 0 ? wood.spots.subarray(from[i]! * 3, from[i]! * 3 + 3) : place(parents[i]!);
    const way = [spot[0] - start[0]!, spot[1] - start[1]!, spot[2] - start[2]!] as const;
    const gap = Math.hypot(...way);
    paths[i] = gap + (parents[i]! < 0 ? 0 : paths[parents[i]!]!);
    others[joined.add(spot, toward(...way), owner, DETOUR * paths[i]!)] = i;
    order.push(i);
    runs.set(i, way);
  }
  // From the ends of the twigs back to the wood: what each carries, and which of those on it carries the most
  const leads = new Int32Array(count).fill(-1);
  for (const i of order.toReversed()) {
    const parent = parents[i]!;
    if (parent < 0) continue;
    carries[parent] = carries[parent]! + carries[i]!;
    if (leads[parent]! < 0 || carries[i]! > carries[leads[parent]!]!) leads[parent] = i;
  }
  const radiusOf = (i: number) => 0.0045 * Math.min(carries[i]!, 40) ** 0.42;
  // and from the wood out again, each going on from the way of what it is on
  const comes = new Map<number, Way>();
  for (const i of order) {
    const [way, parent] = [runs.get(i)!, parents[i]!];
    let out: Way;
    if (parent < 0) out = setOut(wood.ways.subarray(from[i]! * 3, from[i]! * 3 + 3), way, ALONG[0]);
    else {
      const before = comes.get(parent)!;
      const goesOn = leads[parent] === i && dot(before, toward(...way)) > 0.2;
      out = goesOn ? before : setOut(before, way, ALONG[1]);
    }
    comes.set(i, arrive(way, out));
    const tip = leads[i]! < 0 ? POINT : radiusOf(leads[i]!);
    write(words, (first + i) * LEAF_WORDS, way, radiusOf(i), out, tip);
  }
  // A bush that the survey has no wood for stands on stems of its own, the lowest of it on the ground
  // and the rest on what is under them
  const loose = near.filter((i) => {
    const at = (first + i) * LEAF_WORDS;
    return words[at + 9]! >> 8 === 0 && isBush(words[at + 3]! & 255);
  });
  loose.sort((a, b) => words[(first + a) * LEAF_WORDS + 1]! - words[(first + b) * LEAF_WORDS + 1]!);
  const stood = createNet(loose.length);
  const roots = createNet(loose.length);
  const lean = (byte: number) => (((byte << 24) >> 24) / 127) * 0.2;
  for (const i of loose) {
    const at = (first + i) * LEAF_WORDS;
    const owner = ownerAt(i);
    const [x, y, z] = place(i);
    const foot = groundAt(x, z);
    let below: Place | undefined;
    let before: Place = [0, 1, 0];
    if (y - foot > LOW) {
      const { index } = stood.nearest(x, y, z, owner, 1, REACH, STEM);
      if (index >= 0) [below, before] = [kept(stood.spots, index), kept(stood.ways, index)];
    }
    if (!below) {
      // No bush is as high as that, so these are of a tree with its wood further off
      if (y - foot > HIGHEST) continue;
      // Those near one another come up from one place, and lean apart from there
      const { index } = roots.nearest(x, foot, z, owner, 1, ROOT, SHOOT);
      if (index >= 0) below = kept(roots.spots, index);
      else {
        below = [x - lean(words[at + 4]! & 255), foot, z - lean(words[at + 5]! & 255)];
        roots.add(below, [0, 1, 0], owner);
      }
    }
    const way: Place = [x - below[0], Math.max(0.3, y - below[1]), z - below[2]];
    const out = setOut(before, way, 1);
    const [stem, next] = BUSH_STEMS.map((steps) => steps / GIRTH_STEPS) as [number, number];
    write(words, at, way, y - foot > LOW ? next : stem, out, y - foot > LOW ? POINT * 2 : next);
    stood.add([x, y, z], arrive(way, out), owner);
  }
}

const kept = (values: Float32Array, index: number) =>
  [values[index * 3]!, values[index * 3 + 1]!, values[index * 3 + 2]!] as const;

/** Puts down which way a twig came and how far, how thick it is at either end, and which way it set out. */
function write(words: Uint16Array, at: number, way: Place, foot: number, out: Place, tip: number) {
  const bytes = (values: Place, steps: number) =>
    values.map((v) => Math.max(-127, Math.min(127, Math.round(v * steps))) & 255) as Way;
  const [x, y, z] = bytes(way, STEPS);
  const [u, v, w] = bytes(out, 127);
  words[at + 8] = x | (y << 8);
  words[at + 9] = z | (Math.round(foot * GIRTH_STEPS) << 8);
  words[at + 10] = u | (v << 8);
  words[at + 11] = w | (Math.round(tip * GIRTH_STEPS) << 8);
}
