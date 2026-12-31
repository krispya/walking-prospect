import { createActions } from 'koota';
import type { Survey } from '../land/load.ts';
import { readPlanting } from './load.ts';
import { Flora } from './traits.ts';

export const floraActions = createActions((world) => ({
  /** Plants what the survey found. */
  plant: (survey: Survey) => {
    world.add(Flora(readPlanting(survey)));
  },
  /** The trunks that are in the way of a body, and how far out each goes. */
  listTrunks: () => world.get(Flora)!.trunks,
}));
