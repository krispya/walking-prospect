/**
 * The shapes that leaves and flowers are cut to. Each was drawn from photographs of the plant in the first week
 * of May. See references/README.md.
 */

/** A place on the edge of a leaf: how far along it from its foot, and how far out from its rib. */
export type Spot = readonly [along: number, out: number];

export type Cut = {
  /**
   * How its parts are set: by turns along a stem, across from each other, round the end of it, in a fan from the
   * foot, in a round bunch, in a spike, or hanging in a row. The last three are drawn in ways of their own: the
   * needles of a pine, the fronds of a fern, and tassels of thread.
   */
  set:
    | 'turns'
    | 'pairs'
    | 'whorl'
    | 'fan'
    | 'bunch'
    | 'spike'
    | 'hanging'
    | 'needles'
    | 'fronds'
    | 'tassel';
  many: number;
  /** How long each is next to the whole sprig, and how far its stalk is from the stem, next to that */
  long: number;
  stalk?: number;
  /** How far they stand out, in radians. In a bunch, how wide that is. */
  spread: number;
  /** Half of the edge of one, from its foot to its tip. The other half is the same, but for how much lower its foot is. */
  edge?: readonly Spot[];
  uneven?: number;
  /** Teeth along each side and how deep they are, and whether they have smaller ones on them */
  teeth?: readonly [many: number, deep: number, twice?: boolean];
  /** Pairs of veins that can be made out, or how far along it they all start and how many degrees apart they are */
  veins?: number;
  ribs?: readonly [along: number, apart: number];
  /** How many leaflets each leaf is made of */
  leaflets?: number;
  /** How many of them show their other side, or in what a vine has just put out, are still new */
  turned?: number;
  /** How far to either side of the middle of each there is a dark blot across it, next to how long it is */
  blot?: number;
  /** For a flower: how many petals, from notched at -1 to pointed at 1, and how much of it the eye is */
  petals?: readonly [many: number, point: number, eye: number];
};

/**
 * A leaf with points round the end of its stalk, and a rib to each. A point is so many degrees from the tip, so
 * far out, and so many degrees wide, and between one and the next there is a bay.
 */
function palm(
  bays: readonly number[],
  points: readonly (readonly [turn: number, reach: number, wide: number])[],
  notch = 0
): Required<Pick<Cut, 'edge' | 'ribs'>> {
  const at = (turn: number, reach: number): [number, number] => {
    const angle = (turn * Math.PI) / 180;
    return [Math.cos(angle) * reach, Math.max(0, Math.sin(angle) * reach)];
  };
  const spots: [number, number][] = [[-notch, 0]];
  for (const [i, [turn, reach, wide]] of points.entries()) {
    const before = points[i - 1];
    if (before) spots.push(at((turn + before[0]) / 2, bays[i - 1]!));
    if (turn + wide < 180) spots.push(at(turn + wide, reach * 0.72));
    spots.push(at(turn, reach));
    if (turn > 0) spots.push(at(turn - wide, reach * 0.74));
  }
  // From nothing to one along it
  const foot = Math.min(...spots.map(([along]) => along));
  const long = Math.max(...spots.map(([along]) => along)) - foot;
  return {
    edge: spots.map(([along, out]) => [(along - foot) / long, out / long]),
    ribs: [-foot / long, points.at(-2)![0]],
  };
}

/** The same by hand, in hundredths of how long it is. */
const trace = (spots: string): Spot[] =>
  spots.split(' ').map((spot) => {
    const [along, out] = spot.split(',').map((v) => Number(v) / 100);
    return [along!, out!];
  });

/** A plain one, so wide to either side of its rib and widest so far up it. */
const oval = (wide: number, low = 0.45): Spot[] => {
  const spots: Spot[] = [];
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    const bent = t ** (Math.log(0.5) / Math.log(low));
    spots.push([t, wide * Math.sqrt(Math.max(0, 4 * bent * (1 - bent))) ** 1.25]);
  }
  return spots;
};
const disc = Array.from({ length: 9 }, (_, i): Spot => {
  const turn = (i / 8) * Math.PI;
  return [0.5 - 0.5 * Math.cos(turn), i % 8 ? 0.5 * Math.sin(turn) : 0];
});

/** Of leaves. */
export const LEAVES = {
  // Points that reach forward, with bays that go a third of the way in
  redOak: {
    set: 'whorl',
    many: 7,
    long: 0.5,
    stalk: 0.06,
    spread: 1.0,
    veins: 5,
    turned: 0.1,
    edge: trace(
      '0,0 5,2 13,8 23,20 25,13 31,14 44,33 47,22 53,19 70,32 71,19 77,15 88,18 89,7 100,0'
    ),
  },
  // and nearly to the rib
  pinOak: {
    set: 'whorl',
    many: 8,
    long: 0.44,
    stalk: 0.1,
    spread: 1.1,
    turned: 0.1,
    edge: trace(
      '0,0 8,1.2 18,4 26,20 29,5 37,3 44,10 55,41 55,20 61,24 56,6 63,3.5 70,10 85,30 80,9 87,3 92,7 100,0'
    ),
  },
  // Swamp white oak: blunt, and widest far out
  whiteOak: {
    set: 'whorl',
    many: 8,
    long: 0.44,
    spread: 1.0,
    veins: 7,
    turned: 0.22,
    edge: trace('0,0 14,3.5 25,12 32,11 41,22 48,19 57,31 65,26 74,31 81,22 90,20 94,9 100,0'),
  },
  // As if the end of it had been cut off
  tulipTree: {
    set: 'turns',
    many: 7,
    long: 0.37,
    stalk: 0.45,
    spread: 1.05,
    veins: 4,
    edge: trace('5,0 0,12 3,31 22,53 30,39 45,30 56,30 73,37 100,45 94,19 88,0'),
  },
  sweetgum: {
    set: 'turns',
    many: 8,
    long: 0.4,
    stalk: 0.35,
    spread: 1.05,
    teeth: [30, 0.012],
    ...palm(
      [0.3, 0.27],
      [
        [128, 0.62, 13],
        [62, 0.8, 11],
        [0, 0.86, 11],
      ],
      0.12
    ),
  },
  blackCherry: {
    set: 'turns',
    many: 9,
    long: 0.36,
    stalk: 0.12,
    spread: 0.9,
    edge: oval(0.225, 0.45),
    teeth: [34, 0.012],
    veins: 9,
  },
  // Slippery elm: saws with saws on them, in two rows, and one half goes further down than the other
  elm: {
    set: 'turns',
    many: 8,
    long: 0.4,
    stalk: 0.02,
    spread: 1.0,
    uneven: 0.3,
    teeth: [22, 0.035, true],
    veins: 13,
    turned: 0.12,
    edge: trace('0,0 2,11 12,21 35,28 58,27 76,18 88,7 100,0'),
  },
  hackberry: {
    set: 'turns',
    many: 9,
    long: 0.35,
    stalk: 0.1,
    spread: 0.95,
    uneven: 0.35,
    teeth: [12, 0.025],
    veins: 4,
    edge: trace('0,0 3,13 15,22 33,23 54,16 77,6 100,0'),
  },
  // Three points, and two small ones behind them
  redMaple: {
    set: 'pairs',
    many: 9,
    long: 0.36,
    stalk: 0.45,
    spread: 1.05,
    teeth: [22, 0.03, true],
    turned: 0.16,
    ...palm(
      [0.36, 0.42],
      [
        [118, 0.44, 16],
        [48, 0.74, 17],
        [0, 0.86, 16],
      ],
      0.16
    ),
  },
  // Norway maple: as wide as it is long, with a few long teeth
  sugarMaple: {
    set: 'pairs',
    many: 9,
    long: 0.39,
    stalk: 0.4,
    spread: 1.1,
    teeth: [8, 0.03],
    ...palm(
      [0.42, 0.45],
      [
        [128, 0.58, 16],
        [60, 0.8, 18],
        [0, 0.82, 19],
      ],
      0.1
    ),
  },
  // Every vein goes straight to a tooth
  beech: {
    set: 'turns',
    many: 8,
    long: 0.38,
    stalk: 0.03,
    spread: 0.95,
    edge: oval(0.25, 0.44),
    teeth: [12, 0.018],
    veins: 12,
  },
  sycamore: {
    set: 'turns',
    many: 6,
    long: 0.45,
    stalk: 0.3,
    spread: 1.0,
    teeth: [13, 0.045],
    turned: 0.22,
    ...palm(
      [0.5, 0.52],
      [
        [122, 0.6, 20],
        [52, 0.8, 20],
        [0, 0.8, 20],
      ],
      0.06
    ),
  },
  ash: {
    set: 'pairs',
    many: 5,
    long: 0.54,
    spread: 0.8,
    leaflets: 7,
    edge: oval(0.2, 0.45),
    veins: 6,
  },
  linden: {
    set: 'turns',
    many: 8,
    long: 0.36,
    stalk: 0.4,
    spread: 1.0,
    uneven: 0.18,
    teeth: [24, 0.022],
    veins: 6,
    turned: 0.15,
    edge: trace('9,0 0,12 3,29 18,43 40,42 62,28 80,12 90,4 100,0'),
  },
  // River birch: a diamond
  birch: {
    set: 'turns',
    many: 10,
    long: 0.31,
    stalk: 0.22,
    spread: 1.0,
    teeth: [16, 0.035, true],
    veins: 7,
    turned: 0.12,
    edge: trace('0,0 17,17 34,31 50,28 72,14 88,4 100,0'),
  },
  // A triangle on a long flat stalk
  cottonwood: {
    set: 'turns',
    many: 8,
    long: 0.33,
    stalk: 0.65,
    spread: 1.1,
    teeth: [15, 0.025],
    veins: 5,
    edge: trace('2,0 0,20 5,40 18,47 38,38 62,20 82,7 100,0'),
  },
  // Pussy willow: gray beneath
  willow: {
    set: 'turns',
    many: 9,
    long: 0.34,
    stalk: 0.08,
    spread: 0.85,
    edge: oval(0.17, 0.56),
    teeth: [11, 0.008],
    veins: 7,
    turned: 0.22,
  },
  locust: { set: 'turns', many: 5, long: 0.56, spread: 0.9, leaflets: 15, edge: oval(0.24, 0.5) },
  hornbeam: {
    set: 'turns',
    many: 9,
    long: 0.33,
    stalk: 0.06,
    spread: 0.95,
    edge: oval(0.21, 0.42),
    teeth: [20, 0.025, true],
    veins: 12,
  },
  // Washington hawthorn and its like: cut into, and sharp all round
  hawthorn: {
    set: 'turns',
    many: 10,
    long: 0.33,
    stalk: 0.25,
    spread: 1.0,
    teeth: [17, 0.03],
    edge: trace('0,0 12,5 27,27 33,21 47,37 53,27 65,31 70,20 82,17 100,0'),
  },
  // The veins bend round and run to the tip
  dogwood: {
    set: 'pairs',
    many: 5,
    long: 0.45,
    stalk: 0.06,
    spread: 1.0,
    edge: oval(0.29, 0.45),
    veins: 5,
    turned: 0.2,
  },
  crabapple: {
    set: 'turns',
    many: 10,
    long: 0.31,
    stalk: 0.28,
    spread: 1.0,
    edge: oval(0.26, 0.45),
    teeth: [20, 0.02],
    veins: 6,
  },
  whitePine: { set: 'needles', many: 13, long: 0.5, spread: 0.9 },
  // A few long spines to each side
  holly: {
    set: 'turns',
    many: 10,
    long: 0.34,
    stalk: 0.06,
    spread: 1.0,
    edge: trace('0,0 7,10 13,29 22,19 30,20 40,33 48,20 56,19 66,29 73,14 80,11 88,17 91,5 100,0'),
  },
  spicebush: {
    set: 'turns',
    many: 7,
    long: 0.41,
    stalk: 0.08,
    spread: 0.9,
    edge: oval(0.22, 0.56),
    veins: 6,
  },
  // Blackhaw: small, shining and close together, in pairs
  viburnum: {
    set: 'pairs',
    many: 9,
    long: 0.34,
    stalk: 0.14,
    spread: 1.05,
    edge: oval(0.29, 0.48),
    teeth: [30, 0.012],
    veins: 5,
  },
  // Pleated
  jetbead: {
    set: 'pairs',
    many: 7,
    long: 0.37,
    stalk: 0.03,
    spread: 1.0,
    teeth: [16, 0.04, true],
    veins: 9,
    edge: trace('0,0 3,13 14,24 36,28 58,20 80,7 100,0'),
  },
  // Long and leathery, in a wheel round the end of each twig
  rhododendron: {
    set: 'whorl',
    many: 9,
    long: 0.47,
    stalk: 0.1,
    spread: 1.35,
    edge: oval(0.165, 0.58),
  },
  // Garlic mustard: triangles with large round teeth
  mustard: {
    set: 'fan',
    many: 1,
    long: 0.76,
    stalk: 0.26,
    spread: 0,
    teeth: [9, 0.04],
    veins: 4,
    edge: trace('10,0 0,16 5,38 18,46 42,34 68,18 88,6 100,0'),
  },
  // Nineteen leaflets to a side, with teeth, and how far out the longest go
  fern: { set: 'fronds', many: 19, long: 1, spread: 0.37, teeth: [0, 0.18] },
  ivy: {
    set: 'turns',
    many: 8,
    long: 0.36,
    stalk: 0.4,
    spread: 1.1,
    turned: 0.16,
    ...palm(
      [0.5, 0.52],
      [
        [118, 0.56, 24],
        [56, 0.72, 20],
        [0, 0.86, 20],
      ],
      0.2
    ),
  },
  // Cut nearly to the middle, and each part cut again
  geranium: {
    set: 'fan',
    many: 3,
    long: 0.52,
    stalk: 0.85,
    spread: 0.75,
    teeth: [20, 0.03],
    ...palm(
      [0.16, 0.17, 0.18],
      [
        [142, 0.66, 16],
        [92, 0.78, 14],
        [45, 0.84, 13],
        [0, 0.86, 13],
      ],
      0.06
    ),
  },
  bluebell: { set: 'fan', many: 1, long: 0.96, spread: 0, edge: oval(0.24, 0.52), veins: 5 },
  // As fine as a feather
  mugwort: {
    set: 'fan',
    many: 1,
    long: 0.98,
    spread: 0,
    edge: trace(
      '0,0 12,1.5 10,9 18,5 20,2 30,2 33,10 40,27 43,13 50,15 44,4.5 54,3.5 58,13 71,33 70,16 77,17 69,6 77,4 81,9 92,19 89,6 100,0'
    ),
  },
  // Blue flag: swords
  flag: {
    set: 'fan',
    many: 5,
    long: 0.98,
    spread: 0.2,
    edge: trace('0,0 1,1.8 50,2.6 85,1.6 100,0'),
  },
  // Spatterdock: a heart as large as a plate, open to its stalk
  spatterdock: {
    set: 'fan',
    many: 1,
    long: 0.96,
    spread: 0,
    veins: 11,
    edge: trace('30,0 24,2 0,11 1,24 14,36 40,42 68,37 88,22 100,0'),
  },
  // Oriental bittersweet: round, with a small point
  bittersweet: {
    set: 'turns',
    many: 10,
    long: 0.33,
    stalk: 0.2,
    spread: 1.05,
    teeth: [22, 0.016],
    veins: 4,
    turned: 0.15,
    edge: trace('0,0 5,16 18,34 40,44 64,40 82,24 91,8 100,0'),
  },
  // Porcelain berry, and the wild grape that is so like it
  porcelainBerry: {
    set: 'turns',
    many: 8,
    long: 0.36,
    stalk: 0.42,
    spread: 1.1,
    teeth: [12, 0.045],
    turned: 0.3,
    ...palm(
      [0.5, 0.42],
      [
        [124, 0.62, 24],
        [50, 0.76, 20],
        [0, 0.86, 20],
      ],
      0.04
    ),
  },
  goldenrod: {
    set: 'fan',
    many: 1,
    long: 0.98,
    spread: 0,
    edge: oval(0.11, 0.55),
    teeth: [12, 0.012],
    veins: 2,
  },
  // An umbrella, with the stalk in the middle of it
  mayapple: {
    set: 'fan',
    many: 1,
    long: 0.97,
    spread: 0,
    ...palm(
      [0.38, 0.38, 0.38],
      [
        [156, 0.92, 19],
        [106, 1, 22],
        [53, 1, 22],
        [0, 1, 22],
      ],
      0.26
    ),
  },
  // Star-of-Bethlehem: grass with a white line down it
  starOfBethlehem: {
    set: 'fan',
    many: 9,
    long: 0.96,
    spread: 0.75,
    edge: trace('0,0 2,1.1 60,1.2 100,0'),
  },
  violet: {
    set: 'fan',
    many: 3,
    long: 0.46,
    stalk: 1.0,
    spread: 0.7,
    teeth: [14, 0.02],
    veins: 4,
    edge: trace('14,0 0,14 2,32 17,46 42,45 70,27 88,10 100,0'),
  },
  // Blue phlox: narrow, two and two up a thin stem
  phlox: { set: 'fan', many: 2, long: 0.8, stalk: 0.04, spread: 0.55, edge: oval(0.12, 0.38) },
  // In threes, each round and cut into three again
  columbine: {
    set: 'fan',
    many: 3,
    long: 0.5,
    stalk: 0.95,
    spread: 0.95,
    turned: 0.12,
    ...palm(
      [0.56, 0.6],
      [
        [84, 0.66, 27],
        [40, 0.88, 21],
        [0, 0.92, 20],
      ],
      0.02
    ),
  },
  // Each with a dark blot across the middle of it, as if somebody had put a thumb there
  jumpseed: {
    set: 'fan',
    many: 2,
    long: 0.84,
    stalk: 0.08,
    spread: 0.5,
    veins: 8,
    blot: 0.15,
    edge: trace('0,0 6,7 16,17 32,25 48,26 66,20 82,11 93,4 100,0'),
  },
  // White wood aster: hearts with saws round them and a long tip
  woodAster: {
    set: 'fan',
    many: 3,
    long: 0.55,
    stalk: 0.75,
    spread: 0.75,
    teeth: [13, 0.045],
    veins: 5,
    edge: trace('9,0 0,9 1,22 12,32 30,33 50,25 70,13 86,5 100,0'),
  },
  goldenAlexanders: {
    set: 'fan',
    many: 1,
    long: 0.98,
    spread: 0,
    leaflets: 5,
    edge: trace('0,0 8,12 22,22 30,20 45,24 52,19 68,18 76,10 90,7 100,0'),
  },
  // Christmas fern: whole leaflets, and a narrow frond of them
  christmasFern: { set: 'fronds', many: 23, long: 1, spread: 0.16, teeth: [0, 0.03] },
} as const satisfies Record<string, Cut>;

/** Of what is in flower among them, or has gone to seed already. */
export const FLOWERS = {
  oakTassel: { set: 'tassel', many: 19, long: 1, spread: 1 },
  // Knobs on a stalk that stands up
  sweetgumFlower: { set: 'spike', many: 11, long: 0.17, spread: 1.0, edge: disc, teeth: [9, 0.09] },
  cherryFlower: { set: 'spike', many: 34, long: 0.13, spread: 1.25, petals: [5, 0, 0.3] },
  // A seed in the middle of a round of paper
  elmSeed: { set: 'bunch', many: 15, long: 0.24, spread: 0.32, edge: disc, petals: [0, 0, 0.3] },
  // Keys, two and two
  mapleKey: {
    set: 'hanging',
    many: 6,
    long: 0.42,
    stalk: 0.9,
    spread: 0.5,
    edge: trace('0,0 4,7 16,11 40,30 72,42 96,40 100,32 86,24 50,14 20,2 12,0'),
  },
  norwayFlower: { set: 'bunch', many: 14, long: 0.17, spread: 0.36, petals: [5, 0.4, 0.4] },
  // Last year's, on strings
  planeBall: {
    set: 'fan',
    many: 2,
    long: 0.2,
    stalk: 3.4,
    spread: 0.3,
    edge: disc,
    teeth: [16, 0.07],
  },
  catkin: {
    set: 'fan',
    many: 3,
    long: 0.86,
    stalk: 0.04,
    spread: 0.3,
    edge: oval(0.05, 0.4),
    teeth: [44, 0.022],
  },
  // Green beads that have not opened yet
  cottonwoodBeads: { set: 'spike', many: 26, long: 0.09, spread: 1.1, edge: disc },
  // Pussy willow gone to seed: tufts of wool
  willowWool: {
    set: 'turns',
    many: 8,
    long: 0.32,
    spread: 0.8,
    edge: oval(0.19, 0.5),
    teeth: [34, 0.05, true],
  },
  may: { set: 'bunch', many: 12, long: 0.24, spread: 0.36, petals: [5, 0, 0.24] },
  // Four white leaves round a green button, with a bite out of each
  dogwoodFlower: { set: 'bunch', many: 3, long: 0.44, spread: 0.3, petals: [4, -1, 0.17] },
  crabFlower: { set: 'bunch', many: 8, long: 0.31, spread: 0.34, petals: [5, 0.2, 0.18] },
  // New shoots that stand up like candles
  pineCandle: {
    set: 'fan',
    many: 4,
    long: 0.72,
    stalk: 0.1,
    spread: 0.5,
    edge: oval(0.04, 0.4),
    teeth: [30, 0.012],
  },
  // Blackhaw: a dome of forty flowers
  hawDome: { set: 'bunch', many: 60, long: 0.12, spread: 0.36, petals: [5, 0, 0.26] },
  jetbeadFlower: { set: 'bunch', many: 2, long: 0.46, spread: 0.26, petals: [4, 0, 0.18] },
  mustardFlower: { set: 'bunch', many: 11, long: 0.22, spread: 0.3, petals: [4, 0.3, 0.3] },
  // On long stalks, over the leaves
  geraniumFlower: { set: 'fan', many: 2, long: 0.23, stalk: 2.9, spread: 0.24, petals: [5, 0, 0.16] },
  // Bells, pink before they open
  bluebellFlower: {
    set: 'hanging',
    many: 9,
    long: 0.4,
    stalk: 0.3,
    spread: 0.6,
    turned: 0.2,
    edge: trace('0,0 2,5 12,7.5 55,7.5 68,12 86,24 100,27 95,12 98,0'),
  },
  // Three that fall and three that stand
  flagFlower: {
    set: 'bunch',
    many: 6,
    long: 0.42,
    spread: 0.24,
    petals: [0, 0, 0.2],
    edge: trace('0,0 20,6 45,20 72,29 92,20 100,0'),
  },
  spatterdockFlower: {
    set: 'fan',
    many: 1,
    long: 0.42,
    stalk: 1.2,
    spread: 0,
    edge: disc,
    petals: [0, 0, 0.2],
  },
  starFlower: { set: 'fan', many: 5, long: 0.24, stalk: 2.5, spread: 0.5, petals: [6, 1, 0.2] },
  violetFlower: { set: 'fan', many: 2, long: 0.24, stalk: 2.7, spread: 0.35, petals: [5, 0.1, 0.24] },
  // Like small wheels, with a gap between one petal and the next and a dark spot in the middle
  phloxFlower: { set: 'bunch', many: 9, long: 0.36, spread: 0.36, petals: [5, -0.4, 0.13] },
  // Lanterns that hang with their five red horns up, and yellow below
  columbineFlower: {
    set: 'fan',
    many: 2,
    long: 0.24,
    stalk: 2.9,
    spread: 0.3,
    petals: [0, 0, 0.34],
    edge: trace('0,0 5,20 22,29 44,27 62,17 80,20 97,27 100,20 86,9 78,0'),
  },
  // A flat head of small ones, each as fine as a pin
  alexandersFlower: { set: 'bunch', many: 46, long: 0.1, spread: 0.36, petals: [5, 0.2, 0.3] },
  // What holds each of the umbrellas up
  mayappleStalk: {
    set: 'fan',
    many: 1,
    long: 0.98,
    spread: 0,
    edge: trace('0,0 1,1.4 98,1.1 100,0'),
    teeth: [40, 0],
  },
} as const satisfies Record<string, Cut>;
