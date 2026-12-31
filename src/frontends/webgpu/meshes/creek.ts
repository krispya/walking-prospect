import { mulberry32 } from 'math/random';
import type { LandMap, WholeLand } from '../../../land/load.ts';
import type { Builder } from './builder.ts';
import { stoneBeds } from './riffles.ts';
import { seedRings } from './rings.ts';
import { findTrodden, seedShore } from './shore.ts';

/** Number of shells, from the tips of the moss down to the wet stone. */
export const mossLayers = (samples: number) => (samples === 1 ? 5 : 10);

/** Lays the stones that stand in the stream, the gravel along it and the stretches of it that rain falls on. */
export function* addCreek(builder: Builder, land: WholeLand, heightAt: LandMap['groundHeight']) {
  const { channel: sections, groundHeight, floorHeight } = land;
  const shapes = mulberry32.create(931);
  const shape = () => mulberry32.sample(shapes);
  const moss: number[] = [];
  for (const { x, y, z, radius, top, depth } of stoneBeds(sections, groundHeight)) {
    yield;
    rock(builder, shape, moss, x, y, z, radius, top, depth);
  }
  const shore = yield* seedShore(sections, heightAt, findTrodden(land));
  const rings = seedRings(sections, floorHeight);
  return { moss, shore, rings };
}

/** A water-worn stone with a broad tilted face and an uneven shoulder, rooted in the bed. */
function rock(
  builder: Builder,
  roll: () => number,
  moss: number[],
  x: number,
  y: number,
  z: number,
  radius: number,
  top: number,
  depth: number
) {
  // Use size as a proxy for stability. Leave loose cobbles and dry gravel bare.
  // The upper half of the share marks a colonised stone. Both halves keep its tint.
  const tint = roll();
  const turn = roll();
  const settled = radius >= 0.23 && depth >= 0.035 && top > 0.015;
  const holdsMoss = settled && turn < Math.min(0.72, radius * 1.16);
  builder.kind('rock', (holdsMoss ? 0.5 : 0) + 0.49 * tint, y);
  const sides = radius > 0.3 ? 9 : 5;
  const angle = turn * 2 * Math.PI;
  const narrow = 0.62 + roll() * 0.38;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const lean = 0.4 * (roll() - 0.5);
  const slope = 0.09 + 0.094 * roll();
  const cap = builder.vertex([x + lean * radius, y + top, z], [0, 1, 0]);
  for (let j = 0; j < sides; j++) {
    const t = (j + 0.45 * roll()) * ((2 * Math.PI) / sides);
    const c = Math.cos(t);
    const s = Math.sin(t);
    const dx = c * cos - s * sin * narrow;
    const dz = c * sin + s * cos * narrow;
    const r = radius * (0.82 + 0.23 * roll());
    const shoulder = 0.41 + roll() * 0.21;
    builder.vertex([x + dx * r, y - depth - radius * 0.65, z + dz * r], [dx, 0, dz]);
    const bevel = 0.42 + roll() * 0.18;
    builder.vertex([x + dx * r, y + top - r * bevel, z + dz * r], [dx, 0.22, dz]);
    builder.vertex(
      [
        x + (dx * 0.84 + lean * 0.45) * r,
        y + top - r * (bevel * 0.54 + lean * dx * 0.65),
        z + dz * 0.84 * r,
      ],
      [dx, 0.89, dz]
    );
    builder.vertex(
      [
        x + (dx * shoulder + lean) * r,
        y + top - r * (slope + lean * dx + 0.085 * dz),
        z + dz * shoulder * r,
      ],
      [dx * 0.5, 1, dz * 0.5]
    );
  }
  const face = (a: number, b: number, c: number) => {
    builder.triangle(a, b, c);
    // Near the eye we draw the nap over these same triangles, right up to the waterline.
    if (holdsMoss) moss.push(a, b, c);
  };
  for (let j = 0; j < sides; j++) {
    const a = cap + 1 + 4 * j;
    const b = cap + 1 + 4 * ((j + 1) % sides);
    for (let k = 0; k < 3; k++) {
      face(a + k, a + k + 1, b + k);
      face(a + k + 1, b + k + 1, b + k);
    }
    face(a + 3, cap, b + 3);
  }
}
