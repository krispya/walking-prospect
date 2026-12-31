import type { Spells } from '../../stream/breather.ts';
import { GIRTH_BITS, LIMB_WORDS } from './meshes/plants.ts';

/**
 * The survey has the wood in straight lengths, and drawn like that every joint is an elbow. So each is told
 * which way it goes at either end, and bends from the one to the other. A length and the next go the same way
 * where they meet, and a bough leaves the wood it grows on a little along it, and swells there.
 */

/** The cosine of the sharpest turn that one length goes on from another at. Past it one comes out of the side of the other. */
const TURN = 0.4;
/** How much of the way where two meet is the shorter one's at the most. A very short one may point anywhere. */
const MOSTLY = 0.7;
/** How far beside a bough whatever grows on it may start, and how far apart the places to look for it are, in meters. */
const BESIDE = 0.3;
const APART = 0.35;
/** How much of the way of the wood it grows on a bough sets out with. */
const ALONG = 0.7;
/** How far from straight on a bough is at its other end when it sets out with none of that, as one less the cosine. */
const SHARPEST = 0.25;
/** How much thicker a bough is where it leaves, and how much of what it is on it may be at the most. */
const SWELLS = 1.6;
const MOST = 0.85;
/** Added to the species of a bough that swells. In step with limbVertex. */
export const SWELLING = 128;
/** How many lengths are seen to between one breath and the next. */
const AT_ONCE = 1024;

const GIRTH = (1 << GIRTH_BITS) - 1;

export type Way = [number, number, number];
export const dot = (a: ArrayLike<number>, b: ArrayLike<number>) =>
  a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
export function toward(x: number, y: number, z: number): Way {
  const length = Math.hypot(x, y, z) || 1;
  return [x / length, y / length, z / length];
}

/** A direction in twelve bits. In step with wayOf in plants.wgsl. */
function packWay([x, y, z]: Way) {
  const size = Math.abs(x) + Math.abs(y) + Math.abs(z);
  let [u, v] = [x / size, z / size];
  if (y < 0) [u, v] = [(1 - Math.abs(v)) * (u < 0 ? -1 : 1), (1 - Math.abs(u)) * (v < 0 ? -1 : 1)];
  // Never nought, which is for an end that goes straight on
  const step = (share: number) => 1 + Math.round((share * 0.5 + 0.5) * 62);
  return step(u) | (step(v) << 6);
}

function unpackWay(bits: number): Way {
  let [x, z] = [((bits & 63) - 1) / 31 - 1, ((bits >> 6) - 1) / 31 - 1];
  const y = 1 - Math.abs(x) - Math.abs(z);
  if (y < 0) [x, z] = [(1 - Math.abs(z)) * (x < 0 ? -1 : 1), (1 - Math.abs(x)) * (z < 0 ? -1 : 1)];
  return toward(x, y, z);
}

/** Where one of the limbs begins, for 0, or ends, for 4, in meters. */
const endOf = (words: Uint16Array, at: number, end: 0 | 4): Way => [
  words[at + end]! / 64,
  words[at + end + 1]! / 256,
  words[at + end + 2]! / 64,
];

/** A limb as limbVertex bends it: where it is so far along, and which way it goes there. */
export function followLimb(words: Uint16Array, at: number) {
  const [a, b] = [endOf(words, at, 0), endOf(words, at, 4)];
  const run: Way = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const long = Math.hypot(...run);
  const straight = toward(...run);
  const bits = (words[at + 8]! >> 8) | (words[at + 9]! << 8);
  const [from, into] = [bits & 0xfff, bits >> 12].map((way) => (way ? unpackWay(way) : straight));
  return {
    long,
    at(t: number) {
      const [u, v, w] = [t * t * (3 - 2 * t), t * (1 - t) * (1 - t) * long, t * t * (t - 1) * long];
      return a.map((k, i) => k + run[i]! * u + from![i]! * v + into![i]! * w) as Way;
    },
    way(t: number) {
      const [u, v, w] = [6 * t * (1 - t), (1 - t) * (1 - 3 * t) * long, t * (3 * t - 2) * long];
      return toward(...(run.map((k, i) => k * u + from![i]! * v + into![i]! * w) as Way));
    },
  };
}

/** What is about whatever place, of the wood of each tree. */
function createLookup() {
  const cells = new Map<number, number[]>();
  const cell = (v: number) => Math.floor(v / BESIDE);
  const key = (i: number, j: number, k: number, owner: number) =>
    (((i & 0x1fff) * 0x400 + (j & 0x3ff)) * 0x2000 + (k & 0x1fff)) * 0x10000 + owner;
  return {
    add([x, y, z]: Way, owner: number, what: number) {
      const at = key(cell(x), cell(y), cell(z), owner);
      const list = cells.get(at);
      if (list) list.push(what);
      else cells.set(at, [what]);
    },
    *near([x, y, z]: Way, owner: number) {
      for (let n = 0; n < 27; n++) {
        const [i, j, k] = [
          cell(x) + (n % 3) - 1,
          cell(y) + (((n / 3) | 0) % 3) - 1,
          cell(z) + ((n / 9) | 0) - 1,
        ];
        yield* cells.get(key(i, j, k, owner)) ?? [];
      }
    },
  };
}

/**
 * Tells each limb which way it goes at either end, in what is left of its last two words: twelve bits to an
 * end. `owners` says which tree each is of.
 */
export function* bendLimbs(words: Uint16Array, owners: ArrayLike<number>): Spells<void> {
  const count = words.length / LIMB_WORDS;
  const spot = (at: number) => (words[at]! * 65536 + words[at + 1]!) * 65536 + words[at + 2]!;
  const girths = new Uint16Array(count);
  const girthOf = (i: number) => girths[i]!;
  const longs = new Float32Array(count);
  const ways: Way[] = [];
  // The thickest that begins at each place, and whatever ends there
  const [begins, ends] = [new Map<number, number>(), new Map<number, number>()];
  for (let i = 0; i < count; i++) {
    if (i % AT_ONCE === 0) yield;
    const at = i * LIMB_WORDS;
    const [a, b] = [endOf(words, at, 0), endOf(words, at, 4)];
    const run: Way = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    girths[i] = words[at + 3]! & GIRTH;
    longs[i] = Math.hypot(...run);
    ways.push(toward(...run));
    const other = begins.get(spot(at));
    if (other === undefined || girthOf(other) < girthOf(i)) begins.set(spot(at), i);
    ends.set(spot(at + 4), i);
  }
  const lookup = createLookup();
  for (let i = 0; i < count; i++) {
    if (i % AT_ONCE === 0) yield;
    const [a, b] = [endOf(words, i * LIMB_WORDS, 0), endOf(words, i * LIMB_WORDS, 4)];
    const pieces = Math.ceil(longs[i]! / APART);
    for (let k = 0; k <= pieces; k++) {
      const t = k / Math.max(pieces, 1);
      const place = a.map((v, axis) => v + (b[axis]! - v) * t) as Way;
      lookup.add(place, owners[i]!, i);
    }
  }
  /** What a limb grows out of the side of, if anything. The foot of a trunk is close to much that grows on it. */
  const findBough = (i: number) => {
    const from = endOf(words, i * LIMB_WORDS, 0);
    const ending = ends.get(spot(i * LIMB_WORDS));
    if (ending !== undefined && ending !== i) return ending;
    let [found, least] = [-1, Infinity];
    for (const j of lookup.near(from, owners[i]!)) {
      if (j === i || girthOf(j) <= girthOf(i)) continue;
      const a = endOf(words, j * LIMB_WORDS, 0);
      const long = dot([from[0] - a[0], from[1] - a[1], from[2] - a[2]], ways[j]!);
      const off = Math.hypot(...from.map((v, k) => a[k]! + ways[j]![k]! * Math.max(long, 0) - v));
      if (off < least) [found, least] = [j, off];
    }
    return least < BESIDE ? found : -1;
  };
  // Where each goes on from another, both go between the two: nearer to the way of the shorter, which has less
  // room to bend in
  const from: (Way | undefined)[] = Array.from({ length: count });
  const into: (Way | undefined)[] = Array.from({ length: count });
  for (let i = 0; i < count; i++) {
    if (i % AT_ONCE === 0) yield;
    const next = begins.get(spot(i * LIMB_WORDS + 4));
    if (next === undefined || next === i || dot(ways[i]!, ways[next]!) < TURN) continue;
    const [a, b] = [ways[i]!, ways[next]!];
    const share = longs[next]! / (longs[i]! + longs[next]!);
    const own = Math.min(MOSTLY, Math.max(1 - MOSTLY, share));
    const mixed = a.map((v, k) => v * own + b[k]! * (1 - own)) as Way;
    into[i] = from[next] = toward(...mixed);
  }
  for (let i = 0; i < count; i++) {
    if (i % AT_ONCE === 0) yield;
    if (from[i]) continue;
    const bough = findBough(i);
    if (bough < 0) continue;
    const [own, other] = [ways[i]!, into[bough] ?? ways[bough]!];
    // One that turns at its other end too has less of a turn to make at this one
    const turned = into[i] ? Math.max(0, 1 - (1 - dot(own, into[i]!)) / SHARPEST) : 1;
    // One that turns back sets out straight, or it would go round in a hook
    if (dot(own, other) > 0)
      from[i] = toward(...(own.map((v, k) => v + ALONG * turned * other[k]!) as Way));
    const at = i * LIMB_WORDS;
    const most = Math.max(girthOf(i), MOST * girthOf(bough));
    words[at + 3] = Math.min(GIRTH, SWELLS * girthOf(i), most);
    words[at + 8]! |= SWELLING;
  }
  for (let i = 0; i < count; i++) {
    if (i % AT_ONCE === 0) yield;
    // Far off some are so short that they went to a single point
    if (!longs[i]) continue;
    const [own, one, two] = [ways[i]!, from[i], into[i]];
    // An end that is free straightens out
    const freely = (other: Way) => toward(...(own.map((v, k) => 1.5 * v - 0.5 * other[k]!) as Way));
    const start = one ? packWay(one) : two ? packWay(freely(two)) : 0;
    const end = two ? packWay(two) : one ? packWay(freely(one)) : 0;
    const bits = start | (end << 12);
    words[i * LIMB_WORDS + 8]! |= (bits & 0xff) << 8;
    words[i * LIMB_WORDS + 9] = bits >> 8;
  }
}
