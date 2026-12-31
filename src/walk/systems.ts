import { Global, R, system } from 'koota';
import { BoomState, Following, Shot } from '../camera/traits.ts';
import { limitAt } from '../land/roam.ts';
import { Land } from '../land/traits.ts';
import type { Beside } from '../land/way.ts';
import { Painting } from '../painting/traits.ts';
import { placeCharacter } from '../physics/context.ts';
import { Character, Physics } from '../physics/traits.ts';
import { Head, IsPlayer } from '../player/traits.ts';
import { Transform } from '../spatial/traits.ts';
import { walkActions } from './actions.ts';
import { BACK_ON_WALK, OFF_PATH, ON_PATH, REST, START } from './config.ts';
import { Walk } from './traits.ts';

/** The lowest a camera flies over the ground. */
const CLEARANCE = 0.9;
/** A bridge this far over the child's feet is one that they are beside, and not on. */
const BESIDE = 0.4;
/** And one this far over them is no floor for a camera to be kept above. */
const OVERHEAD = 1;

/**
 * Which of the ways somebody is on, by how near each is. Where two meet they are on both, and it stays the one they
 * were on until that is no longer underfoot.
 */
function wayUnder(now: number, places: readonly Beside[]) {
  if (now && places[0]!.across < BACK_ON_WALK) return 0;
  if (places[now]!.across <= OFF_PATH) return now;
  const other = places.findIndex(({ across }) => across < ON_PATH);
  return other === -1 ? now : other;
}

/** Keeps track of which way the child is on and how far along it, and does not let them wander off the map. */
export const trackWalk = system((world) => {
  world
    .query(Transform, R(Character), Global(Walk), R(Global(Land, Physics)), IsPlayer)
    .each((transform, body, walk, land, physics) => {
      const { $0: x, $1: y, $2: z } = transform.position;
      const places = land.ways.map((way, n) =>
        way.nearest(x, z, n === walk.way ? walk.along : undefined)
      );
      walk.way = wayUnder(walk.way, places);
      const { along, across } = places[walk.way]!;
      walk.along = along;
      walk.across = across;
      const [px, pz] = land.ways[walk.way]!.pointAt(along);
      // Beside a bridge the walk is near, but overhead
      const isBeside = land.floorHeight(px, pz) > y + BESIDE;
      walk.isOff = isBeside || across > (walk.isOff ? ON_PATH : OFF_PATH);
      // How far past the limits of each of them it is, and back to the one that is least far off
      const past = places.map((it, n) => it.across - limitAt(it.along, it.isLeft, n));
      const least = Math.min(...past);
      if (least <= 0) return;
      const nearest = past.indexOf(least);
      const { along: s, across: far } = places[nearest]!;
      const [fromX, fromZ] = land.ways[nearest]!.pointAt(s);
      const back = 1 - least / far;
      const [toX, toZ] = [fromX + (x - fromX) * back, fromZ + (z - fromZ) * back];
      transform.position.write([toX, y, toZ]);
      placeCharacter(physics, body, [toX, y, toZ]);
    });
});

/** At the end the rain washes the picture away, and the walk begins again on the white paper. */
export const endWalk = system((world) => {
  const { way, along } = world.get(Walk)!;
  const { child, color, lines, isFading } = world.get(Painting)!;
  if (!isFading) {
    if (child > 0.97 && !way && along > world.get(Land)!.length - REST - 0.6)
      world.set(Painting, { isFading: true });
    return;
  }
  if (Math.max(child, color, lines) > 0.008) return;
  world.set(Painting, { isFading: false, walked: 0, lines: 0, color: 0, child: 0 });
  walkActions(world).goTo(START);
});

/** Keeps every camera out of the banks, and over the grass on them. */
export const clearGround = system((world) => {
  const feet = world.queryFirst(IsPlayer)!.get(Transform)!.position[1];
  const heads = world.query(R(Head));
  world.query(Shot, BoomState, Following(Head), R(Global(Land))).each((shot, state, target, land) => {
    const [x, y, z] = shot.position;
    const lifted = Math.max(y, land.floorHeight(x, z, feet + OVERHEAD) + CLEARANCE);
    const head = heads.get(target).position;
    const away = Math.hypot(head.$0 - x, head.$2 - z);
    state.tip = Math.atan2(head.$1 - y, away) - Math.atan2(head.$1 - lifted, away);
    shot.position[1] = lifted;
  });
});
