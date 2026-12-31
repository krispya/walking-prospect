import { trait } from 'koota';

/**
 * How far along the walk the child is, in metres, how far from the middle of it, and whether that is off
 * the path. If they have turned onto a trail it is all of that instead, and way is which of the ways of the land it
 * is. The walk is 0. A world trait.
 */
export const Walk = trait({ way: 0, along: 0, across: 0, isOff: false });
