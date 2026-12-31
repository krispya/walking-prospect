import { LEAF_WORDS } from '../crowns.ts';
import type { IndexRange } from './ground.ts';

/**
 * As leaves.bin has a clump of leaves: place, species and size, then which way it faces and its tree.
 * How far down the block it is, and the twig it is on, are filled in by growLeaves.
 */
export const LEAF_LAYOUT: GPUVertexBufferLayout = {
  arrayStride: LEAF_WORDS * 2,
  stepMode: 'instance',
  attributes: [
    { shaderLocation: 0, offset: 0, format: 'uint16x4' },
    { shaderLocation: 1, offset: 8, format: 'uint32' },
    { shaderLocation: 2, offset: 12, format: 'uint32' },
    { shaderLocation: 3, offset: 16, format: 'uint32' },
  ],
};

/**
 * As limbs.bin has a length of wood: either end with its radius, then the species, and which way each
 * end is cut. See joinLimbs.
 */
export const LIMB_LAYOUT: GPUVertexBufferLayout = {
  arrayStride: 20,
  stepMode: 'instance',
  attributes: [
    { shaderLocation: 0, offset: 0, format: 'uint16x4' },
    { shaderLocation: 1, offset: 8, format: 'uint16x4' },
    { shaderLocation: 2, offset: 16, format: 'uint32' },
  ],
};

/** A tile of grass, counted in tiles from the origin. */
export const TILE_LAYOUT: GPUVertexBufferLayout = {
  arrayStride: 4,
  stepMode: 'instance',
  attributes: [{ shaderLocation: 0, offset: 0, format: 'sint16x2' }],
};

/** Sides of a limb, in step with limbVertex. */
export const LIMB_SIDES = 7;

/** Indices for quads with four corners each: a foot, either side, and a tip. */
export function indexQuads(count: number) {
  const corners = [0, 1, 2, 2, 1, 3];
  return Uint16Array.from({ length: count * 6 }, (_, i) => Math.floor(i / 6) * 4 + corners[i % 6]!);
}

/** Which corners of the rings a limb of fewer sides is made with. */
const CORNERS: Record<number, number[]> = { 7: [0, 1, 2, 3, 4, 5, 6], 4: [0, 2, 4, 5], 3: [0, 2, 5] };

/** Indices for the skin between two rings, for a limb of as many sides as each range is under. */
export function indexLimbs() {
  const indices: number[] = [];
  const ranges: Record<number, IndexRange> = {};
  for (const [sides, corners] of Object.entries(CORNERS)) {
    ranges[Number(sides)] = [indices.length, corners.length * 6];
    for (const [k, side] of corners.entries()) {
      const next = corners[(k + 1) % corners.length]!;
      const [above, nextAbove] = [side + LIMB_SIDES, next + LIMB_SIDES];
      indices.push(side, above, next, next, above, nextAbove);
    }
  }
  return { indices: new Uint16Array(indices), ranges };
}

/** A direction in twelve bits. In step with cutOf in plants.wgsl. */
function packWay(x: number, y: number, z: number) {
  const size = Math.abs(x) + Math.abs(y) + Math.abs(z);
  let [u, v] = [x / size, z / size];
  if (y < 0) [u, v] = [(1 - Math.abs(v)) * (u < 0 ? -1 : 1), (1 - Math.abs(u)) * (v < 0 ? -1 : 1)];
  // Never nought, which is for an end that is cut square
  const step = (share: number) => 1 + Math.round((share * 0.5 + 0.5) * 62);
  return step(u) | (step(v) << 6);
}

/** Limbs as LIMB_LAYOUT has them, in numbers of two bytes. */
export const LIMB_WORDS = 10;
/**
 * No trunk is so thick that its radius fills its number. What is over is how much thicker a limb counts as
 * when some are left out. See countedAs in detail.ts.
 */
export const GIRTH_BITS = 13;
/** The thinnest limb whose joints anybody sees, in the units of LIMB_LAYOUT. */
const JOINED = 0.025 * 8192;
/** The cosine of the sharpest turn that two limbs are joined at. Past it one comes out of the side of the other. */
const TURN = 0.2;

/**
 * Cuts the ends of limbs that go on from one another halfway between the ways they go, so that they
 * meet all the way round and a trunk bends with no notch in it. The cuts go in what is left of the
 * last two words of each, twelve bits to an end.
 */
export function joinLimbs(words: Uint16Array) {
  const count = words.length / LIMB_WORDS;
  const spot = (at: number) => (words[at]! * 65536 + words[at + 1]!) * 65536 + words[at + 2]!;
  // The thickest that begins at each place
  const begins = new Map<number, number>();
  for (let at = 0; at < words.length; at += LIMB_WORDS) {
    if (words[at + 3]! < JOINED) continue;
    const other = begins.get(spot(at));
    if (other === undefined || words[other + 3]! < words[at + 3]!) begins.set(spot(at), at);
  }
  const way = (at: number): [number, number, number] => {
    const x = (words[at + 4]! - words[at]!) / 64;
    const y = (words[at + 5]! - words[at + 1]!) / 256;
    const z = (words[at + 6]! - words[at + 2]!) / 64;
    const length = Math.hypot(x, y, z) || 1;
    return [x / length, y / length, z / length];
  };
  for (let i = 0; i < count; i++) {
    const at = i * LIMB_WORDS;
    const next = begins.get(spot(at + 4));
    if (next === undefined || next === at) continue;
    const [a, b] = [way(at), way(next)];
    if (a[0] * b[0] + a[1] * b[1] + a[2] * b[2] < TURN) continue;
    const cut = packWay(a[0] + b[0], a[1] + b[1], a[2] + b[2]);
    // The far end of one is in the upper twelve of the 24 bits over its species, the near end of the other in the lower
    words[at + 9] = (words[at + 9]! & 0x000f) | (cut << 4);
    words[next + 8] = (words[next + 8]! & 0x00ff) | ((cut & 0xff) << 8);
    words[next + 9] = (words[next + 9]! & 0xfff0) | (cut >> 8);
  }
}

/** Indices for blades of grass of five corners: two at the foot, two halfway and one at the tip. */
export function indexBlades(count: number) {
  const indices = new Uint16Array(count * 9);
  for (let i = 0; i < count; i++) {
    const a = i * 5;
    indices.set([a, a + 1, a + 2, a + 2, a + 1, a + 3, a + 2, a + 3, a + 4], i * 9);
  }
  return indices;
}
