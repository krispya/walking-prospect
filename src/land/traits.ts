import { required, trait } from 'koota';
import type { LandMap } from './load.ts';
import type { WayBack } from './roam.ts';

/** The real ground the walk is on: the south-west shore of the Upper Pool in Prospect Park. A world trait. */
export const Land = trait(required<LandMap>());

/**
 * Tells which way to go to get back to the walk, or to a trail, from wherever one has wandered off to. There is
 * one for each of the ways of the land, in their order. A world trait, there once the land is whole.
 */
export const Homeward = trait(required<{ waysBack: WayBack[] }>());

/** Marks what keeps the child on the ground there is until the rest of it has come. */
export const IsEdge = trait();
