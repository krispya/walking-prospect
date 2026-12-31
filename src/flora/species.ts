/**
 * What grows along the walk, in step with SPECIES in scripts/flora/species.py. The trees are those that the
 * keepers of the park have counted, and some of their names stand for a few that are hard to tell apart from
 * the path. Under them come the shrubs, and then what comes up out of the leaf litter every spring: garlic
 * mustard, ferns, ivy, wild geranium, bluebells and mugwort, with blue flag and spatterdock at the edge of
 * the pool. The vines are on the fences, goldenrod is in the open, and mayapple, star-of-Bethlehem and violets
 * are low down in the shade. The last of them are those that were sown along the trail into the woods.
 */
export const SPECIES = [
  'redOak',
  'pinOak',
  'whiteOak',
  'tulipTree',
  'sweetgum',
  'blackCherry',
  'elm',
  'hackberry',
  'redMaple',
  'sugarMaple',
  'beech',
  'sycamore',
  'ash',
  'linden',
  'birch',
  'cottonwood',
  'willow',
  'locust',
  'hornbeam',
  'hawthorn',
  'dogwood',
  'crabapple',
  'whitePine',
  'holly',
  'spicebush',
  'viburnum',
  'jetbead',
  'rhododendron',
  'mustard',
  'fern',
  'ivy',
  'geranium',
  'bluebell',
  'mugwort',
  'flag',
  'spatterdock',
  'bittersweet',
  'porcelainBerry',
  'goldenrod',
  'mayapple',
  'starOfBethlehem',
  'violet',
  'phlox',
  'columbine',
  'jumpseed',
  'woodAster',
  'goldenAlexanders',
  'christmasFern',
] as const;
export type Species = (typeof SPECIES)[number];
