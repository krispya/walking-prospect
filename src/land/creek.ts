import type { Survey } from './load.ts';

type Height = (x: number, z: number) => number;

/** Measure the bed and both banks perpendicular to the current, at the given waterline. */
export function creekProfile(creek: Survey['creek'], groundHeight: Height) {
  let along = 0;
  return creek.map(([x, y, z, half], i) => {
    const before = creek[Math.max(0, i - 1)]!;
    const after = creek[Math.min(creek.length - 1, i + 1)]!;
    const dx = after[0] - before[0];
    const dz = after[2] - before[2];
    const length = Math.hypot(dx, dz) || 1;
    along += Math.hypot(x - before[0], z - before[2]);
    const tx = dx / length;
    const tz = dz / length;
    const floor = (side: number) => groundHeight(x - tz * side, z + tx * side);
    const bank = (hand: number) => {
      let d = 0;
      while (d < half && floor(d * hand) < y) d += 0.2;
      return d;
    };
    // Average the central three metres so a single pothole cannot make a riffle.
    let bed = 0;
    for (let j = -3; j <= 3; j++) bed += floor(j * 0.5) / 7;
    return { x, y, z, half, along, tx, tz, bed, left: bank(-1), right: bank(1) };
  });
}

export type Section = ReturnType<typeof creekProfile>[number];
