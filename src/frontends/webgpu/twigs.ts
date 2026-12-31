import { SPECIES, type Species } from '../../flora/species.ts';
import type { Spells } from '../../stream/breather.ts';
import { dot, followLimb, toward, type Way } from './boughs.ts';
import { LEAF_WORDS } from './crowns.ts';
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

/**
 * Points to be found by where they are and which tree they are of. Those of several places may share a
 * list, so whoever looks makes sure.
 */
function createNet(room: number) {
  const SLOTS = 1 << 16;
  const heads = new Int32Array(SLOTS).fill(-1);
  const next = new Int32Array(room);
  const spots = new Float32Array(room * 3);
  const ways = new Float32Array(room * 3);
  const cells = new Int16Array(room * 3);
  const owners = new Uint16Array(room);
  const cell = (v: number) => Math.floor(v / CUBE);
  const slot = (i: number, j: number, k: number, owner: number) =>
    (Math.imul(i, 73856093) ^
      Math.imul(j, 19349663) ^
      Math.imul(k, 83492791) ^
      Math.imul(owner, 40503)) &
    (SLOTS - 1);
  let count = 0;
  return {
    spots,
    /** Which way the wood goes at each place. */
    ways,
    add([x, y, z]: Place, way: Place, owner: number) {
      const at = count * 3;
      ways.set(way, at);
      spots[at] = x;
      spots[at + 1] = y;
      spots[at + 2] = z;
      // By the place as it is kept, for whoever looks to find it in the same cube
      for (let axis = 0; axis < 3; axis++) cells[at + axis] = cell(spots[at + axis]!);
      owners[count] = owner;
      const list = slot(cells[at]!, cells[at + 1]!, cells[at + 2]!, owner);
      next[count] = heads[list]!;
      heads[list] = count;
      return count++;
    },
    /**
     * Visits what is of a tree in the cubes up to so many away, with how far off it is. Each visit
     * tells how near anything else has to be to matter, which leaves most of the cubes out.
     */
    near(
      [x, y, z]: Place,
      owner: number,
      cubes: number,
      reach: number,
      visit: (index: number, gap: number) => number
    ) {
      const [west, foot, north] = [cell(x), cell(y), cell(z)];
      const turns = NEAREST_FIRST[cubes]!;
      for (const di of turns) {
        const i = west + di;
        const across = gapTo(x, i, di) ** 2;
        if (across > reach * reach) continue;
        for (const dj of turns) {
          const j = foot + dj;
          const up = across + gapTo(y, j, dj) ** 2;
          if (up > reach * reach) continue;
          for (const dk of turns) {
            const k = north + dk;
            if (up + gapTo(z, k, dk) ** 2 > reach * reach) continue;
            for (let index = heads[slot(i, j, k, owner)]!; index >= 0; index = next[index]!) {
              const at = index * 3;
              if (owners[index] !== owner) continue;
              if (cells[at] !== i || cells[at + 1] !== j || cells[at + 2] !== k) continue;
              const [a, b, c] = [spots[at]! - x, spots[at + 1]! - y, spots[at + 2]! - z];
              reach = visit(index, Math.sqrt(a * a + b * b + c * c));
            }
          }
        }
      }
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
  for (const [i, limb] of limbs.entries()) {
    if (i % LIMBS_AT_ONCE === 0) yield;
    for (let k = 0; k < steps[i]!; k++) {
      const t = (k + 0.5) / steps[i]!;
      net.add(limb.at(t), limb.way(t), owners[i]!);
    }
  }
  return net;
}

/** How long a twig counts as, for its length and how far it turns from the way of the wood that it leaves. */
const lengthOf = (gap: number, turn: number) => gap * (1 + TURNING * (1 - turn));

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
    const spot = place(i);
    for (let cubes = 1; cubes <= 2 && from[i]! < 0; cubes++) {
      wood.near(spot, owner, cubes, LONGEST, (index, gap) => {
        if (gap > LONGEST) return Math.min(LONGEST, gaps[i]!);
        const far = lengthOf(gap, turnAt(wood, index, spot, gap));
        if (far < gaps[i]!) [gaps[i], from[i]] = [far, index];
        return Math.min(LONGEST, gaps[i]!);
      });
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
    let best = from[i]! < 0 ? Infinity : gaps[i]!;
    joined.near(spot, owner, 1, Math.min(LONGEST, best), (index, gap) => {
      const far = lengthOf(gap, turnAt(joined, index, spot, gap)) + DETOUR * paths[others[index]!]!;
      if (gap <= LONGEST && far < best) [best, parents[i]] = [far, others[index]!];
      return Math.min(LONGEST, best);
    });
    if (best === Infinity) continue;
    const start =
      parents[i]! < 0 ? wood.spots.subarray(from[i]! * 3, from[i]! * 3 + 3) : place(parents[i]!);
    const way = [spot[0] - start[0]!, spot[1] - start[1]!, spot[2] - start[2]!] as const;
    const gap = Math.hypot(...way);
    paths[i] = gap + (parents[i]! < 0 ? 0 : paths[parents[i]!]!);
    others[joined.add(spot, toward(...way), owner)] = i;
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
      let best = REACH;
      stood.near([x, y, z], owner, 1, REACH, (index, gap) => {
        const [a, b, c] = stood.spots.subarray(index * 3, index * 3 + 3);
        // Not along the level, or it would be a bridge
        if (gap >= best || y - b! < 0.4 * gap) return best;
        below = [a!, b!, c!];
        before = [...stood.ways.subarray(index * 3, index * 3 + 3)] as Way;
        return (best = gap);
      });
    }
    if (!below) {
      // No bush is as high as that, so these are of a tree with its wood further off
      if (y - foot > HIGHEST) continue;
      // Those near one another come up from one place, and lean apart from there
      let best = ROOT;
      roots.near([x, foot, z], owner, 1, ROOT, (index, gap) => {
        if (gap >= best) return best;
        below = [...roots.spots.subarray(index * 3, index * 3 + 3)] as Way;
        return (best = gap);
      });
      if (!below) {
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

/** The cosine of how far a twig turns from the way of the wood, from one of the places on it to a clump. */
function turnAt({ spots, ways }: Wood, index: number, [x, y, z]: Place, gap: number) {
  const at = index * 3;
  const along =
    (x - spots[at]!) * ways[at]! +
    (y - spots[at + 1]!) * ways[at + 1]! +
    (z - spots[at + 2]!) * ways[at + 2]!;
  return along / Math.max(gap, 1e-6);
}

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
