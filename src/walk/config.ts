/** Metres along the walk where it begins, and how far short of the end the child stops. */
export const START = 3;
export const REST = 9;
/**
 * How far from the middle of the walk the child is off the path, and how near is back on it. The second
 * is on the footbridge, and not beside it.
 */
export const OFF_PATH = 2.5;
export const ON_PATH = 1.2;

/**
 * Places along the walk to go straight to, in metres: the beach for dogs, where it comes out of the trees, where the paths meet, the shore
 * under the trees, and just short of the bridge over the Fallkill.
 */
export const PLACES = { beach: 83, junction: 117, shore: 155, bridge: 191 } as const;
