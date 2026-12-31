/** How near something is to a way: how far along it, how far from the middle of it, and on which side. */
export type Beside = { along: number; across: number; isLeft: boolean };
export type Way = ReturnType<typeof layWay>;

/** A line that people go along, with a point for every metre of it. */
export function layWay(path: readonly (readonly [x: number, z: number])[]) {
  const length = path.length - 1;

  /** Where it is after so many metres. */
  function pointAt(along: number): [x: number, z: number] {
    const s = Math.min(length - 0.001, Math.max(0, along));
    const i = Math.floor(s);
    const [ax, az] = path[i]!;
    const [bx, bz] = path[i + 1]!;
    return [ax + (bx - ax) * (s - i), az + (bz - az) * (s - i)];
  }

  /** The yaw that faces along it, taken over a few metres so that it turns smoothly. */
  function yawAt(along: number, over = 2) {
    const middle = Math.min(length - over, Math.max(over, along));
    const [ax, az] = pointAt(middle - over);
    const [bx, bz] = pointAt(middle + over);
    return Math.atan2(ax - bx, az - bz);
  }

  /** Which point of it is nearest, looking near a guess when there is one, and on which side of it this is. */
  function nearest(x: number, z: number, guess?: number): Beside {
    const from = guess === undefined ? 0 : Math.max(0, Math.floor(guess) - 12);
    const to = guess === undefined ? length : Math.min(length, Math.ceil(guess) + 12);
    let along = from;
    let across = Infinity;
    let isLeft = false;
    for (let i = from; i < to; i++) {
      const [ax, az] = path[i]!;
      const [bx, bz] = path[i + 1]!;
      const dx = bx - ax;
      const dz = bz - az;
      const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
      const away = Math.hypot(x - ax - dx * t, z - az - dz * t);
      if (away < across) {
        across = away;
        along = i + t;
        isLeft = (x - ax - dx * t) * dz > (z - az - dz * t) * dx;
      }
    }
    return { along, across, isLeft };
  }

  return { path, length, pointAt, yawAt, nearest };
}
