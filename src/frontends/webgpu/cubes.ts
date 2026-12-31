/**
 * Places to be found again by where they are and which tree they are of. They are kept by the cube of the
 * air that they are in. There are half a million of them on the wood, and a phone looks them up while the
 * child walks, so nothing here is made anew for any one of them.
 */
export type Cubes = ReturnType<typeof createCubes>;

/** Makes room for so many places, in cubes so many metres across. */
export function createCubes(room: number, across: number) {
  // Twice as many slots as there can be cubes, so that a cube is mostly in the first that is looked in
  const slots = 2 ** Math.ceil(Math.log2(Math.max(8, room * 2)));
  /** The place that each cube has first, in the slot of the cube or the next that was free. */
  const heads = new Int32Array(slots).fill(-1);
  const next = new Int32Array(room);
  const cells = new Int16Array(room * 3);
  const owners = new Uint16Array(room);
  const isKnown = new Uint8Array(1 << 16);
  let count = 0;

  const slotOf = (i: number, j: number, k: number, owner: number) => {
    const mixed =
      Math.imul(i, 73856093) ^
      Math.imul(j, 19349663) ^
      Math.imul(k, 83492791) ^
      Math.imul(owner, 40503);
    let slot = (mixed ^ (mixed >>> 15)) & (slots - 1);
    for (let head = heads[slot]!; head >= 0; head = heads[slot]!) {
      const at = head * 3;
      if (cells[at] === i && cells[at + 1] === j && cells[at + 2] === k && owners[head] === owner)
        break;
      slot = (slot + 1) & (slots - 1);
    }
    return slot;
  };

  return {
    /** Which cube a place is in along an axis. */
    cell: (v: number) => Math.floor(v / across),
    /** Whether there is anything at all of a tree. */
    has: (owner: number) => isKnown[owner] === 1,
    /** Takes in a place, and tells its number. They are numbered as they come. */
    add(x: number, y: number, z: number, owner: number) {
      const at = count * 3;
      const i = (cells[at] = Math.floor(x / across));
      const j = (cells[at + 1] = Math.floor(y / across));
      const k = (cells[at + 2] = Math.floor(z / across));
      owners[count] = owner;
      isKnown[owner] = 1;
      const slot = slotOf(i, j, k, owner);
      next[count] = heads[slot]!;
      heads[slot] = count;
      return count++;
    },
    /** The last place that came to a cube, or -1 for none, */
    first: (i: number, j: number, k: number, owner: number) => heads[slotOf(i, j, k, owner)]!,
    /** and the one that came there before it. */
    after: (index: number) => next[index]!,
  };
}
