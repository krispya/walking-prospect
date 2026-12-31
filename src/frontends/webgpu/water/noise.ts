/** The noise of common.wgsl, for what is laid once and then has to match wherever it is looked at. */

function mixBits(v: number) {
  let h = v;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return (h ^ (h >>> 16)) >>> 0;
}

const hashCell = (x: number, y: number) =>
  (mixBits(Math.imul(x, 0x9e3779b1) ^ mixBits(y)) >>> 8) / 16777216;

/** Smooth noise from 0 to 1, on a grid of whole numbers. */
export function noise(x: number, y: number) {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const [u, v] = [x - i, y - j];
  const [s, t] = [u * u * (3 - 2 * u), v * v * (3 - 2 * v)];
  const top = hashCell(i, j) * (1 - s) + hashCell(i + 1, j) * s;
  const below = hashCell(i, j + 1) * (1 - s) + hashCell(i + 1, j + 1) * s;
  return top * (1 - t) + below * t;
}
