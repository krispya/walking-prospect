import type { Vec3 } from 'math';
import { SPECIES, type Species } from '../../flora/species.ts';
import { FLOWERS, LEAVES, type Cut } from './cuts.ts';

/**
 * How each plant looks on the coast of New York in the first week of May. Maples, elms, cherries and tulip trees
 * are in leaf. The oaks are half out, yellow and bronze, and hung with catkins. Ash, locust and sycamore are
 * hardly begun, and the sky shows through them. The haws and the dogwood are white, and so is the garlic mustard.
 */
export type Foliage = {
  /** Two colors that a plant can be between, and that of the other side of its leaves, or of new ones among them */
  one: Vec3;
  two: Vec3;
  under: Vec3;
  /** How long a sprig is next to its clump */
  long: number;
  /** How far it hangs, how flat it lies, and how much of the crown it leaves bare */
  droop: number;
  level: number;
  bare: number;
  /** What keeps its leaves all winter lets little light through them. */
  isThick?: boolean;
  /**
   * How it stands, if it is not on twigs: a stem with leaves all the way up it, leaves that all come up from one
   * place, or level ones side by side.
   */
  habit?: 'stem' | 'rosette' | 'level';
  /** What is in flower on it, or in seed */
  bloom?: {
    cut: keyof typeof FLOWERS;
    petal: Vec3;
    eye: Vec3;
    /** How much of it all, and how long a sprig of that is next to one of leaves. */
    share: number;
    long: number;
    /** How far it hangs, whatever the leaves do. */
    droop?: number;
  };
};

export const FOLIAGE: Record<Species, Foliage> = {
  // Folded, downy leaves the color of olives and old gold
  redOak: {
    one: [0.39, 0.53, 0.19],
    two: [0.55, 0.59, 0.27],
    under: [0.62, 0.66, 0.42],
    long: 0.27,
    droop: 0.55,
    level: 0,
    bare: 0.16,
    bloom: {
      cut: 'oakTassel',
      petal: [0.59, 0.58, 0.29],
      eye: [0.6, 0.5, 0.24],
      share: 0.2,
      long: 0.72,
      droop: 2.4,
    },
  },
  // Finer, and greener
  pinOak: {
    one: [0.42, 0.57, 0.2],
    two: [0.55, 0.63, 0.28],
    under: [0.56, 0.66, 0.36],
    long: 0.24,
    droop: 0.35,
    level: 0.1,
    bare: 0.2,
    bloom: {
      cut: 'oakTassel',
      petal: [0.57, 0.59, 0.28],
      eye: [0.58, 0.52, 0.24],
      share: 0.18,
      long: 0.72,
      droop: 2.4,
    },
  },
  // Swamp white oak: gold, with white felt beneath
  whiteOak: {
    one: [0.51, 0.58, 0.27],
    two: [0.64, 0.62, 0.36],
    under: [0.72, 0.75, 0.6],
    long: 0.25,
    droop: 0.45,
    level: 0,
    bare: 0.26,
    bloom: {
      cut: 'oakTassel',
      petal: [0.69, 0.67, 0.34],
      eye: [0.62, 0.55, 0.28],
      share: 0.2,
      long: 0.75,
      droop: 2.4,
    },
  },
  // One of the first, and the brightest
  tulipTree: {
    one: [0.36, 0.59, 0.19],
    two: [0.54, 0.71, 0.27],
    under: [0.6, 0.74, 0.42],
    long: 0.3,
    droop: 0.3,
    level: 0.1,
    bare: 0.06,
  },
  sweetgum: {
    one: [0.37, 0.58, 0.18],
    two: [0.54, 0.68, 0.25],
    under: [0.56, 0.7, 0.32],
    long: 0.27,
    droop: 0.35,
    level: 0.1,
    bare: 0.14,
    bloom: {
      cut: 'sweetgumFlower',
      petal: [0.7, 0.72, 0.36],
      eye: [0.6, 0.6, 0.26],
      share: 0.05,
      long: 0.6,
      droop: -1.6,
    },
  },
  // Shining, with the first of its white spikes
  blackCherry: {
    one: [0.27, 0.46, 0.14],
    two: [0.43, 0.55, 0.21],
    under: [0.5, 0.62, 0.32],
    long: 0.27,
    droop: 0.45,
    level: 0,
    bare: 0.05,
    bloom: {
      cut: 'cherryFlower',
      petal: [0.9, 0.91, 0.84],
      eye: [0.75, 0.75, 0.42],
      share: 0.1,
      long: 0.72,
      droop: 0.9,
    },
  },
  // Large rough leaves in rows, among bunches of pale seed
  elm: {
    one: [0.3, 0.5, 0.16],
    two: [0.48, 0.62, 0.23],
    under: [0.55, 0.66, 0.4],
    long: 0.27,
    droop: 0.35,
    level: 0.3,
    bare: 0.07,
    bloom: {
      cut: 'elmSeed',
      petal: [0.65, 0.72, 0.41],
      eye: [0.56, 0.5, 0.26],
      share: 0.09,
      long: 0.62,
    },
  },
  hackberry: {
    one: [0.4, 0.57, 0.2],
    two: [0.57, 0.67, 0.27],
    under: [0.58, 0.69, 0.36],
    long: 0.23,
    droop: 0.35,
    level: 0.35,
    bare: 0.17,
  },
  // Its keys hang red among leaves that are red themselves when they open, and white beneath
  redMaple: {
    one: [0.34, 0.52, 0.18],
    two: [0.56, 0.5, 0.27],
    under: [0.62, 0.69, 0.52],
    long: 0.28,
    droop: 0.4,
    level: 0.2,
    bare: 0.05,
    bloom: {
      cut: 'mapleKey',
      petal: [0.64, 0.33, 0.26],
      eye: [0.5, 0.22, 0.2],
      share: 0.1,
      long: 0.62,
      droop: 2.6,
    },
  },
  // Norway maple: full, flat and bright, with the last of its yellow flowers
  sugarMaple: {
    one: [0.32, 0.55, 0.16],
    two: [0.49, 0.66, 0.21],
    under: [0.52, 0.69, 0.3],
    long: 0.32,
    droop: 0.3,
    level: 0.4,
    bare: 0.02,
    bloom: {
      cut: 'norwayFlower',
      petal: [0.66, 0.73, 0.32],
      eye: [0.58, 0.64, 0.24],
      share: 0.09,
      long: 0.6,
    },
  },
  // Silk, in level sprays, with the light coming through it
  beech: {
    one: [0.38, 0.61, 0.18],
    two: [0.55, 0.71, 0.27],
    under: [0.6, 0.74, 0.38],
    long: 0.26,
    droop: 0.25,
    level: 0.7,
    bare: 0.03,
  },
  // Late, small, gray with down
  sycamore: {
    one: [0.48, 0.6, 0.32],
    two: [0.6, 0.66, 0.41],
    under: [0.72, 0.74, 0.58],
    long: 0.3,
    droop: 0.35,
    level: 0.1,
    bare: 0.36,
    bloom: {
      cut: 'planeBall',
      petal: [0.5, 0.38, 0.22],
      eye: [0.4, 0.3, 0.18],
      share: 0.05,
      long: 0.85,
      droop: 3,
    },
  },
  // Ash and hickory: only just open
  ash: {
    one: [0.42, 0.55, 0.23],
    two: [0.56, 0.57, 0.3],
    under: [0.58, 0.66, 0.38],
    long: 0.38,
    droop: 0.4,
    level: 0,
    bare: 0.38,
  },
  linden: {
    one: [0.35, 0.57, 0.18],
    two: [0.51, 0.68, 0.25],
    under: [0.57, 0.71, 0.36],
    long: 0.28,
    droop: 0.45,
    level: 0.2,
    bare: 0.06,
  },
  birch: {
    one: [0.39, 0.57, 0.2],
    two: [0.55, 0.67, 0.26],
    under: [0.62, 0.72, 0.44],
    long: 0.22,
    droop: 0.95,
    level: 0,
    bare: 0.1,
    bloom: {
      cut: 'catkin',
      petal: [0.7, 0.57, 0.3],
      eye: [0.5, 0.42, 0.2],
      share: 0.12,
      long: 0.9,
      droop: 2.8,
    },
  },
  cottonwood: {
    one: [0.38, 0.57, 0.21],
    two: [0.58, 0.67, 0.29],
    under: [0.62, 0.71, 0.42],
    long: 0.27,
    droop: 0.7,
    level: 0,
    bare: 0.1,
    bloom: {
      cut: 'cottonwoodBeads',
      petal: [0.55, 0.68, 0.32],
      eye: [0.5, 0.6, 0.26],
      share: 0.07,
      long: 0.85,
      droop: 2.8,
    },
  },
  // Pussy willow, which goes to wool as its leaves come
  willow: {
    one: [0.4, 0.55, 0.23],
    two: [0.55, 0.65, 0.31],
    under: [0.66, 0.73, 0.58],
    long: 0.25,
    droop: 0.05,
    level: 0,
    bare: 0.08,
    bloom: {
      cut: 'willowWool',
      petal: [0.88, 0.88, 0.82],
      eye: [0.7, 0.7, 0.5],
      share: 0.12,
      long: 0.8,
    },
  },
  // Black locust and pagoda tree: the last to wake
  locust: {
    one: [0.45, 0.58, 0.27],
    two: [0.6, 0.66, 0.36],
    under: [0.6, 0.68, 0.44],
    long: 0.34,
    droop: 0.4,
    level: 0.1,
    bare: 0.42,
  },
  hornbeam: {
    one: [0.32, 0.53, 0.17],
    two: [0.49, 0.65, 0.24],
    under: [0.52, 0.67, 0.32],
    long: 0.22,
    droop: 0.35,
    level: 0.35,
    bare: 0.03,
    bloom: {
      cut: 'catkin',
      petal: [0.62, 0.7, 0.34],
      eye: [0.5, 0.58, 0.26],
      share: 0.06,
      long: 0.6,
      droop: 2.4,
    },
  },
  // May itself
  hawthorn: {
    one: [0.26, 0.45, 0.14],
    two: [0.41, 0.57, 0.21],
    under: [0.46, 0.6, 0.28],
    long: 0.21,
    droop: 0.1,
    level: 0.2,
    bare: 0,
    bloom: { cut: 'may', petal: [0.94, 0.93, 0.89], eye: [0.85, 0.63, 0.58], share: 0.28, long: 0.8 },
  },
  // Dogwood and serviceberry: white, in level tiers, over leaves that are only starting
  dogwood: {
    one: [0.4, 0.57, 0.22],
    two: [0.55, 0.64, 0.29],
    under: [0.6, 0.7, 0.42],
    long: 0.25,
    droop: 0.05,
    level: 0.8,
    bare: 0.05,
    bloom: {
      cut: 'dogwoodFlower',
      petal: [0.95, 0.94, 0.89],
      eye: [0.6, 0.66, 0.3],
      share: 0.42,
      long: 0.85,
    },
  },
  // Pink, and coming down
  crabapple: {
    one: [0.32, 0.5, 0.18],
    two: [0.48, 0.58, 0.26],
    under: [0.54, 0.64, 0.38],
    long: 0.22,
    droop: 0.2,
    level: 0.1,
    bare: 0.03,
    bloom: {
      cut: 'crabFlower',
      petal: [0.95, 0.84, 0.86],
      eye: [0.88, 0.74, 0.42],
      share: 0.3,
      long: 0.8,
    },
  },
  // Soft, blue-green, in level boughs, with its new shoots on end
  whitePine: {
    one: [0.17, 0.31, 0.22],
    two: [0.31, 0.45, 0.31],
    under: [0.42, 0.54, 0.42],
    long: 0.46,
    droop: 0.1,
    level: 0.6,
    bare: 0,
    isThick: true,
    bloom: {
      cut: 'pineCandle',
      petal: [0.66, 0.7, 0.44],
      eye: [0.6, 0.5, 0.32],
      share: 0.06,
      long: 0.45,
      droop: -2.6,
    },
  },
  // Dark and shining
  holly: {
    one: [0.085, 0.2, 0.1],
    two: [0.19, 0.33, 0.15],
    under: [0.3, 0.42, 0.22],
    long: 0.21,
    droop: 0.15,
    level: 0.1,
    bare: 0,
    isThick: true,
  },
  // The first green in the woods
  spicebush: {
    one: [0.41, 0.61, 0.21],
    two: [0.57, 0.7, 0.29],
    under: [0.6, 0.72, 0.4],
    long: 0.27,
    droop: 0.2,
    level: 0.3,
    bare: 0.06,
  },
  // Blackhaw: small leaves that shine, and all over it domes of white
  viburnum: {
    one: [0.27, 0.47, 0.15],
    two: [0.42, 0.58, 0.22],
    under: [0.48, 0.62, 0.32],
    long: 0.23,
    droop: 0.1,
    level: 0.25,
    bare: 0.03,
    bloom: {
      cut: 'hawDome',
      petal: [0.93, 0.93, 0.86],
      eye: [0.86, 0.8, 0.45],
      share: 0.27,
      long: 0.66,
    },
  },
  // Pleated, with a white flower of four petals at the end of each twig
  jetbead: {
    one: [0.29, 0.51, 0.18],
    two: [0.46, 0.63, 0.25],
    under: [0.5, 0.66, 0.34],
    long: 0.24,
    droop: 0.15,
    level: 0.3,
    bare: 0.02,
    bloom: {
      cut: 'jetbeadFlower',
      petal: [0.95, 0.96, 0.93],
      eye: [0.62, 0.68, 0.32],
      share: 0.11,
      long: 0.6,
    },
  },
  // Dark all winter, in wheels. It is in bud, and will not be out before June
  rhododendron: {
    one: [0.13, 0.26, 0.11],
    two: [0.24, 0.38, 0.15],
    under: [0.4, 0.48, 0.26],
    long: 0.34,
    droop: 0.3,
    level: 0.35,
    bare: 0,
    isThick: true,
  },
  // Garlic mustard, up to the knee, white at the top
  mustard: {
    one: [0.28, 0.49, 0.16],
    two: [0.44, 0.62, 0.25],
    under: [0.5, 0.66, 0.34],
    long: 0.29,
    droop: 0,
    level: 0.3,
    bare: 0.2,
    habit: 'stem',
    bloom: {
      cut: 'mustardFlower',
      petal: [0.95, 0.96, 0.92],
      eye: [0.66, 0.74, 0.36],
      share: 0.85,
      long: 0.62,
    },
  },
  // Just unrolled, in a vase
  fern: {
    one: [0.34, 0.52, 0.2],
    two: [0.48, 0.63, 0.29],
    under: [0.5, 0.64, 0.34],
    long: 0.64,
    droop: 0,
    level: 0.75,
    bare: 0.35,
    habit: 'rosette',
  },
  // Last year's, dark, with new leaves on it
  ivy: {
    one: [0.1, 0.23, 0.11],
    two: [0.22, 0.36, 0.15],
    under: [0.42, 0.58, 0.22],
    long: 0.29,
    droop: 0.05,
    level: 1.3,
    bare: 0,
    isThick: true,
  },
  geranium: {
    one: [0.3, 0.5, 0.18],
    two: [0.44, 0.6, 0.26],
    under: [0.5, 0.64, 0.36],
    long: 0.62,
    droop: 0,
    level: 1.0,
    bare: 0.35,
    habit: 'rosette',
    bloom: {
      cut: 'geraniumFlower',
      petal: [0.78, 0.58, 0.77],
      eye: [0.9, 0.86, 0.88],
      share: 0.17,
      long: 1.2,
    },
  },
  // Virginia bluebells, on their way out
  bluebell: {
    one: [0.38, 0.56, 0.27],
    two: [0.51, 0.65, 0.35],
    under: [0.56, 0.68, 0.44],
    long: 0.34,
    droop: 0,
    level: 0.2,
    bare: 0.4,
    habit: 'stem',
    bloom: {
      cut: 'bluebellFlower',
      petal: [0.5, 0.61, 0.88],
      eye: [0.76, 0.58, 0.76],
      share: 0.8,
      long: 0.75,
      droop: 1.6,
    },
  },
  mugwort: {
    one: [0.3, 0.43, 0.22],
    two: [0.44, 0.55, 0.33],
    under: [0.6, 0.66, 0.54],
    long: 0.28,
    droop: 0,
    level: 0,
    bare: 0,
    habit: 'stem',
  },
  // Blades that stand in the water, and a few flowers
  flag: {
    one: [0.25, 0.45, 0.22],
    two: [0.41, 0.59, 0.31],
    under: [0.46, 0.62, 0.36],
    long: 0.62,
    droop: 0,
    level: 0.32,
    bare: 0.5,
    habit: 'rosette',
    bloom: {
      cut: 'flagFlower',
      petal: [0.42, 0.36, 0.76],
      eye: [0.9, 0.84, 0.5],
      share: 0.06,
      long: 0.24,
    },
  },
  // Pads at the top of the water, and yellow globes
  spatterdock: {
    one: [0.25, 0.42, 0.14],
    two: [0.43, 0.54, 0.22],
    under: [0.5, 0.5, 0.26],
    long: 0.26,
    droop: 0,
    level: 0.5,
    bare: 0.35,
    habit: 'level',
    bloom: {
      cut: 'spatterdockFlower',
      petal: [0.88, 0.76, 0.16],
      eye: [0.74, 0.7, 0.2],
      share: 0.05,
      long: 0.5,
      droop: -3,
    },
  },
  // The first of the vines to be out, pale and round, over whatever it has climbed
  bittersweet: {
    one: [0.32, 0.53, 0.16],
    two: [0.47, 0.65, 0.24],
    under: [0.57, 0.71, 0.32],
    long: 0.3,
    droop: 0.5,
    level: 0,
    bare: 0,
  },
  // Only just open, and pink at the edge
  porcelainBerry: {
    one: [0.34, 0.52, 0.2],
    two: [0.48, 0.61, 0.27],
    under: [0.6, 0.6, 0.38],
    long: 0.27,
    droop: 0.4,
    level: 0,
    bare: 0.2,
  },
  // No flowers on it before August
  goldenrod: {
    one: [0.32, 0.51, 0.19],
    two: [0.46, 0.62, 0.27],
    under: [0.5, 0.64, 0.34],
    long: 0.27,
    droop: 0,
    level: 0,
    bare: 0,
    habit: 'stem',
  },
  // Umbrellas. The flower is under them, where nobody sees it, and in place of that each has its stalk.
  mayapple: {
    one: [0.32, 0.54, 0.19],
    two: [0.46, 0.65, 0.27],
    under: [0.52, 0.67, 0.36],
    long: 0.27,
    droop: 0,
    level: 1,
    bare: 0,
    habit: 'level',
    bloom: {
      cut: 'mayappleStalk',
      petal: [0.5, 0.58, 0.32],
      eye: [0.5, 0.58, 0.32],
      share: 1,
      long: 1.2,
      droop: 4,
    },
  },
  starOfBethlehem: {
    one: [0.24, 0.42, 0.17],
    two: [0.36, 0.53, 0.24],
    under: [0.7, 0.78, 0.62],
    long: 0.66,
    droop: 0,
    level: 0.6,
    bare: 0.1,
    habit: 'rosette',
    bloom: {
      cut: 'starFlower',
      petal: [0.95, 0.96, 0.95],
      eye: [0.62, 0.7, 0.36],
      share: 0.28,
      long: 1.05,
    },
  },
  violet: {
    one: [0.24, 0.45, 0.15],
    two: [0.38, 0.57, 0.22],
    under: [0.45, 0.6, 0.3],
    long: 0.62,
    droop: 0,
    level: 1.5,
    bare: 0.05,
    habit: 'rosette',
    bloom: {
      cut: 'violetFlower',
      petal: [0.42, 0.3, 0.7],
      eye: [0.88, 0.86, 0.9],
      share: 0.18,
      long: 1.1,
    },
  },
  // Blue phlox at its best: more flower than leaf
  phlox: {
    one: [0.26, 0.46, 0.2],
    two: [0.38, 0.57, 0.28],
    under: [0.44, 0.6, 0.34],
    long: 0.24,
    droop: 0,
    level: 0.2,
    bare: 0.15,
    habit: 'stem',
    bloom: {
      cut: 'phloxFlower',
      petal: [0.68, 0.66, 0.87],
      eye: [0.47, 0.4, 0.72],
      share: 0.75,
      long: 0.62,
    },
  },
  columbine: {
    one: [0.31, 0.51, 0.26],
    two: [0.45, 0.63, 0.35],
    under: [0.62, 0.74, 0.32],
    long: 0.58,
    droop: 0,
    level: 0.9,
    bare: 0.1,
    habit: 'rosette',
    bloom: {
      cut: 'columbineFlower',
      petal: [0.75, 0.29, 0.23],
      eye: [0.9, 0.77, 0.38],
      share: 0.15,
      long: 1.05,
    },
  },
  // Under is what the blot on it is
  jumpseed: {
    one: [0.29, 0.5, 0.18],
    two: [0.42, 0.62, 0.26],
    under: [0.25, 0.22, 0.14],
    long: 0.36,
    droop: 0,
    level: 0.9,
    bare: 0,
    habit: 'stem',
  },
  // No flowers before September
  woodAster: {
    one: [0.33, 0.53, 0.19],
    two: [0.49, 0.66, 0.27],
    under: [0.52, 0.66, 0.36],
    long: 0.62,
    droop: 0,
    level: 1.3,
    bare: 0,
    habit: 'rosette',
  },
  goldenAlexanders: {
    one: [0.27, 0.48, 0.16],
    two: [0.41, 0.6, 0.23],
    under: [0.48, 0.63, 0.3],
    long: 0.34,
    droop: 0,
    level: 0.5,
    bare: 0.1,
    habit: 'stem',
    bloom: {
      cut: 'alexandersFlower',
      petal: [0.87, 0.82, 0.24],
      eye: [0.74, 0.72, 0.2],
      share: 0.75,
      long: 0.6,
    },
  },
  // Last year's fronds, dark and flat, with the new ones coming up pale in the middle
  christmasFern: {
    one: [0.17, 0.34, 0.14],
    two: [0.36, 0.55, 0.22],
    under: [0.4, 0.55, 0.28],
    long: 0.66,
    droop: 0,
    level: 0.95,
    bare: 0.2,
    isThick: true,
    habit: 'rosette',
  },
};

/** How many different sprigs there are of the leaves of each. */
export const SPRIGS = 2;
/** The cuts in the order they are kept in: the leaves of each kind, and then the flowers. */
const flowers = Object.keys(FLOWERS) as (keyof typeof FLOWERS)[];
export const CUTS: readonly { cut: Cut; seed: number }[] = [
  ...SPECIES.flatMap((name) =>
    Array.from({ length: SPRIGS }, (_, own) => ({ cut: LEAVES[name] as Cut, seed: own }))
  ),
  ...flowers.map((name) => ({ cut: FLOWERS[name] as Cut, seed: 0 })),
];

const HABITS = { twigs: 0, stem: 1, rosette: 2, level: 3 };

/** The table above as the shaders have it. */
export function writeFoliage() {
  const number = (v: number) => v.toFixed(3);
  const color = (v: Vec3 | undefined) => (v ? `srgb(${v.map(number).join(', ')})` : 'vec3f(0.0)');
  const cases = SPECIES.map((name, kind) => {
    const { one, two, under, long, droop, level, bare, isThick, habit, bloom } = FOLIAGE[name];
    const cut: Cut = LEAVES[name];
    const wide = Math.max(0.1, 2 * Math.max(0, ...(cut.edge ?? []).map(([, out]) => out)));
    const looks = [
      color(one),
      color(two),
      color(under),
      ...[long, droop, level, bare, isThick ? 0.24 : 0.62, Math.min(1, wide)].map(number),
      `${HABITS[habit ?? 'twigs']}u`,
      color(bloom?.petal),
      color(bloom?.eye),
      `${bloom ? SPECIES.length * SPRIGS + flowers.indexOf(bloom.cut) : 0}u`,
      ...[bloom?.share ?? 0, bloom?.long ?? 1, bloom?.droop ?? droop].map(number),
    ];
    return `    ${kind === SPECIES.length - 1 ? 'default' : `case ${kind}u`}: { return Foliage(${looks.join(', ')}); }`;
  });
  return [
    `const STEM_HABIT = ${HABITS.stem}u;`,
    `const ROSETTE_HABIT = ${HABITS.rosette}u;`,
    `const LEVEL_HABIT = ${HABITS.level}u;`,
    'fn foliage(kind: u32) -> Foliage {',
    '  switch kind {',
    ...cases,
    '  }',
    '}',
  ].join('\n');
}
