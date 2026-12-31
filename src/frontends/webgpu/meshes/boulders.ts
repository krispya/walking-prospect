import { vec3, type Vec3 } from 'math';
import type { WholeLand } from '../../../land/load.ts';
import type { Builder } from './builder.ts';

/** Rings from the foot of a boulder to the top of it, and corners to a ring. */
const RINGS = 6;
const SIDES = 12;
/** How much of it is in the ground, next to how high it stands. */
const SUNK = 0.35;
/** Flat faces that the ice left on it. */
const FACES = 5;

/**
 * A boulder that the ice brought here and the builders of the park put where it lies: rounded, with a few
 * flat sides to it, and sunk in the ground. `water` is how high it is wet. In the shade moss grows on some,
 * and those are gone over again for the nap of it.
 */
export function addBoulder(
  builder: Builder,
  moss: number[],
  [x, y, z, across, high, turn]: WholeLand['boulders'][number],
  water: number,
  roll: () => number
) {
  const [tint, holds] = [roll(), roll()];
  const hasMoss = holds < 0.45;
  builder.kind('rock', (hasMoss ? 0.5 : 0) + 0.49 * tint, water);
  const narrow = 0.66 + 0.3 * roll();
  // Where each flat side is, and how far in from the round it goes
  const faces = Array.from({ length: FACES }, () => {
    const angle = roll() * Math.PI * 2;
    const up = roll() * 1.1 - 0.15;
    const level = Math.sqrt(Math.max(0, 1 - up * up));
    return {
      way: [Math.cos(angle) * level, up, Math.sin(angle) * level] as Vec3,
      at: 0.7 + 0.22 * roll(),
    };
  });
  const [c, s] = [Math.cos(turn), -Math.sin(turn)];
  const whole = high * (1 + SUNK);
  const place = (up: number, angle: number, rough: number): Vec3 => {
    // A ball with its shoulders out, for a stone is not an egg
    const level = Math.cos(up) ** 0.72;
    const p: Vec3 = [
      Math.cos(angle) * level,
      Math.sign(up) * Math.abs(Math.sin(up)) ** 0.85,
      Math.sin(angle) * level,
    ];
    let long = rough;
    for (const { way, at } of faces) {
      const along = vec3.dot(way, p) * long;
      if (along > at) long *= at / along;
    }
    const [a, b, d] = [p[0] * long * across * 0.5, p[1] * long, p[2] * long * across * 0.5 * narrow];
    return [x + a * c - d * s, y + ((b + 1) / 2) * whole - high * SUNK, z + a * s + d * c];
  };
  const spots: Vec3[] = [];
  for (let ring = 0; ring < RINGS; ring++) {
    const up = -0.9 + (ring / RINGS) * (Math.PI / 2 + 0.9);
    for (let k = 0; k < SIDES; k++) {
      const angle = ((k + 0.5 * (ring % 2) + 0.35 * (roll() - 0.5)) / SIDES) * Math.PI * 2;
      spots.push(place(up, angle, 0.95 + 0.13 * roll()));
    }
  }
  spots.push(place(Math.PI / 2, 0, 0.98));
  const top = spots.length - 1;
  const triangles: [number, number, number][] = [];
  for (let ring = 0; ring < RINGS; ring++) {
    for (let k = 0; k < SIDES; k++) {
      const next = (k + 1) % SIDES;
      const [a, b] = [ring * SIDES + k, ring * SIDES + next];
      if (ring === RINGS - 1) {
        triangles.push([a, top, b]);
        continue;
      }
      // Each ring is half a step round from the one below it
      const [e, f] = [a + SIDES, b + SIDES];
      if (ring % 2) triangles.push([a, e, f], [a, f, b]);
      else triangles.push([a, e, b], [b, e, f]);
    }
  }
  const normals = spots.map(() => vec3.create());
  for (const corners of triangles) {
    const [a, b, d] = corners.map((i) => spots[i]!) as [Vec3, Vec3, Vec3];
    const n = vec3.cross(
      vec3.create(),
      vec3.subtract(vec3.create(), b, a),
      vec3.subtract(vec3.create(), d, a)
    );
    for (const i of corners) vec3.add(normals[i]!, normals[i]!, n);
  }
  const first = spots.map((p, i) =>
    builder.vertex(p, vec3.normalize(vec3.create(), normals[i]!))
  )[0]!;
  for (const [a, b, d] of triangles) {
    builder.triangle(first + a, first + b, first + d);
    if (hasMoss) moss.push(first + a, first + b, first + d);
  }
}
