/** Metres along the walk where it begins, and how far short of the end the child stops. */
export const START = 3;
export const REST = 9;
/**
 * How far from the middle of the walk the child is off the path, and how near is back on it. The second
 * is on the footbridge, and not beside it.
 */
export const OFF_PATH = 2.5;
export const ON_PATH = 1.2;
/** How near the middle of the walk whoever comes to the end of a trail is back on it. */
export const BACK_ON_WALK = 0.6;

/**
 * Places along the walk to go straight to, in metres: the beach for dogs, where it comes out of the trees, where the paths meet, the shore
 * under the trees, and just short of the bridge over the Fallkill.
 */
export const PLACES = { beach: 83, junction: 117, shore: 155, bridge: 191 } as const;
/** The Fallkill Trail, by where it is among the ways of the land, and how far along it to go straight to. */
export const TRAIL = { way: 1, along: 5 } as const;
