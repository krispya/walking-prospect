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
    { shaderLocation: 3, offset: 16, format: 'uint32x2' },
  ],
};

/**
 * As limbs.bin has a length of wood: either end with its radius, then the species, and which way it goes
 * at each end. See bendLimbs.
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

/** Sides of a limb, and how many pieces there are to it from one end to the other, in step with limbVertex. */
export const LIMB_SIDES = 7;
export const LIMB_PIECES = 4;

/** Indices for quads with four corners each: a foot, either side, and a tip. */
export function indexQuads(count: number) {
  const corners = [0, 1, 2, 2, 1, 3];
  return Uint16Array.from({ length: count * 6 }, (_, i) => Math.floor(i / 6) * 4 + corners[i % 6]!);
}

/** Which corners of the rings a limb of fewer sides is made with. */
const CORNERS: Record<number, number[]> = { 7: [0, 1, 2, 3, 4, 5, 6], 4: [0, 2, 4, 5], 3: [0, 2, 5] };
/** What limbs are drawn with, from close by to far off: how many sides, and in how many pieces. See limbShape. */
export const LIMB_SHAPES = [
  { sides: 7, pieces: 4 },
  { sides: 7, pieces: 2 },
  { sides: 7, pieces: 1 },
  { sides: 4, pieces: 2 },
  { sides: 3, pieces: 1 },
] as const;

/** Indices for the skin from ring to ring, for a limb of each of the shapes. */
export function indexLimbs() {
  const indices: number[] = [];
  const ranges = LIMB_SHAPES.map(({ sides, pieces }): IndexRange => {
    const corners = CORNERS[sides]!;
    const first = indices.length;
    const step = (LIMB_PIECES / pieces) * LIMB_SIDES;
    for (let ring = 0; ring < LIMB_PIECES * LIMB_SIDES; ring += step) {
      for (const [k, side] of corners.entries()) {
        const next = corners[(k + 1) % corners.length]!;
        const [a, b] = [ring + side, ring + next];
        indices.push(a, a + step, b, b, a + step, b + step);
      }
    }
    return [first, indices.length - first];
  });
  return { indices: new Uint16Array(indices), ranges };
}

/** Limbs as LIMB_LAYOUT has them, in numbers of two bytes. */
export const LIMB_WORDS = 10;
/**
 * No trunk is so thick that its radius fills its number. What is over is how much thicker a limb counts as
 * when some are left out. See countedAs in detail.ts.
 */
export const GIRTH_BITS = 13;

/** Indices for blades of grass of five corners: two at the foot, two halfway and one at the tip. */
export function indexBlades(count: number) {
  const indices = new Uint16Array(count * 9);
  for (let i = 0; i < count; i++) {
    const a = i * 5;
    indices.set([a, a + 1, a + 2, a + 2, a + 1, a + 3, a + 2, a + 3, a + 4], i * 9);
  }
  return indices;
}
