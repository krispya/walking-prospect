import type { LandMap } from '../../land/load.ts';
import { ease, makeFilter, makeGain, type Desk } from './rig.ts';

/** How far off the stream can still be heard, and the falls, in metres. */
const CREEK_REACH = 45;
const FALLS_REACH = 90;
/** Points of the creek between the two places it is heard from. */
const CREEK_SPREAD = 7;

/** How steep the stream has to be to be white, in metres down to a metre along. */
const STEEP = 0.2;

export type Scape = ReturnType<typeof createScape>;

/** Six phrases of birds that sing in the park in May, with so many seconds for each. See scripts/sound.py. */
const CALLS = [0, 1, 2, 3, 4, 5];
const CALL_SECONDS = 4;

/** Keep the opening close to the child. Once outside, leave long, uneven stretches of rain alone. */
export function createCalls() {
  const recent: number[] = [];
  let next: number | undefined;
  return (now: number, color: number, random = Math.random) => {
    if (color < 0.2) {
      next = undefined;
      return;
    }
    next ??= now + 14 + 22 * random();
    if (now < next) return;
    next = now + 38 + 46 * random();
    const available = CALLS.filter((i) => !recent.includes(i));
    const take = available[Math.floor(random() * available.length)]!;
    recent.push(take);
    if (recent.length > 3) recent.shift();
    return take;
  };
}

function makePanner(context: BaseAudioContext, near: number, rolloff: number) {
  const panner = context.createPanner();
  panner.panningModel = 'HRTF';
  panner.distanceModel = 'inverse';
  panner.refDistance = near;
  panner.rolloffFactor = rolloff;
  return panner;
}

/** Where the stream comes down over the rocks, or nowhere if it never does. */
export function findFalls({ creek }: Pick<LandMap, 'creek'>) {
  const steep = creek.filter(([x, y, z], i) => {
    const next = creek[i + 1];
    return next && y - next[1] > STEEP * Math.hypot(next[0] - x, next[2] - z);
  });
  if (!steep.length) return;
  const mean = (axis: 0 | 1 | 2) => steep.reduce((sum, p) => sum + p[axis], 0) / steep.length;
  return [mean(0), mean(1), mean(2)] as const;
}

/** What there is to hear in the place besides the rain: the stream and its falls, the wind, and the city beyond the trees. */
export function createScape({ context, world, hiss }: Desk) {
  const makeWater = (near: number, rolloff: number) => {
    const panner = makePanner(context, near, rolloff);
    const level = makeGain(context);
    panner.connect(level).connect(world);
    return { panner, level };
  };
  const creek = [0, 1].map(() => makeWater(7, 1.2));
  const falls = makeWater(9, 1.1);

  const air = context.createBufferSource();
  air.buffer = hiss;
  air.loop = true;
  const wind = makeGain(context);
  air
    .connect(makeFilter(context, 'lowpass', 420))
    .connect(wind)
    .connect(world);
  // Leaves hiss as they rub. The streets round the park are only a hum that never quite stops
  const rustle = makeGain(context);
  air
    .connect(makeFilter(context, 'bandpass', 3300, 0.45))
    .connect(rustle)
    .connect(world);
  const city = makeGain(context);
  air
    .connect(makeFilter(context, 'lowpass', 110))
    .connect(city)
    .connect(world);
  air.start();

  // White water is all hiss, over the stream that goes on under it
  air
    .connect(makeFilter(context, 'bandpass', 1500, 0.35))
    .connect(makeGain(context, 0.5))
    .connect(falls.panner);

  return { creek, falls, wind, rustle, city, calls: createCalls() };
}

/** Each phrase comes from one place for its whole length. */
export function hearCalls(
  { context, samples, scape, world }: Desk & { scape: Scape },
  color: number
) {
  const buffer = samples.calls;
  if (!buffer) return;
  const now = context.currentTime;
  const take = scape.calls(now, color);
  if (take === undefined) return;
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.playbackRate.value = 0.96 + 0.08 * Math.random();
  const side = context.createStereoPanner();
  side.pan.value = 1.5 * Math.random() - 0.75;
  const level = makeGain(context, color * (0.011 + 0.009 * Math.random()));
  source.connect(side).connect(level).connect(world);
  const padding = Math.max(0, buffer.duration - CALL_SECONDS * CALLS.length) / 2;
  source.start(now, padding + take * CALL_SECONDS, CALL_SECONDS);
}

const place3d = (panner: PannerNode, x: number, y: number, z: number, now: number) => {
  ease(panner.positionX, x, now, 0.1);
  ease(panner.positionY, y, now, 0.1);
  ease(panner.positionZ, z, now, 0.1);
};

/** Moves the stream to the water nearest the child, a little upstream and a little down. The falls stay where they are. */
export function hearCreek(
  { context, scape }: Desk & { scape: Scape },
  land: LandMap,
  x: number,
  z: number,
  color: number
) {
  const { creek } = land;
  let nearest = 0;
  let away = Infinity;
  for (const [i, [cx, , cz]] of creek.entries()) {
    const distance = Math.hypot(cx - x, cz - z);
    if (distance < away) [nearest, away] = [i, distance];
  }
  const now = context.currentTime;
  for (const [i, { panner, level }] of scape.creek.entries()) {
    const at = nearest + (i === 0 ? -1 : 1) * CREEK_SPREAD;
    const [cx, cy, cz] = creek[Math.min(creek.length - 1, Math.max(0, at))]!;
    place3d(panner, cx, cy, cz, now);
    ease(level.gain, 0.16 * color * Math.max(0, 1 - away / CREEK_REACH), now, 0.4);
  }
  const white = findFalls(land);
  if (!white) return;
  const { panner, level } = scape.falls;
  place3d(panner, ...white, now);
  const far = Math.hypot(white[0] - x, white[2] - z);
  ease(level.gain, 0.3 * color * Math.max(0, 1 - far / FALLS_REACH), now, 0.4);
}

/** Blows the wind through whatever is near. Gust goes from 0 to 1. */
export function hearWind(
  { context, scape }: Desk & { scape: Scape },
  { gust, canopy, color }: { gust: number; canopy: number; color: number }
) {
  const now = context.currentTime;
  const strength = gust * gust * color;
  // Most of the air in the trees is already in the rain recordings.
  ease(scape.wind.gain, 0.005 * color + 0.024 * strength, now, 0.55);
  ease(scape.rustle.gain, 0.012 * strength * canopy, now, 0.4);
  ease(scape.city.gain, 0.02 * color, now, 0.8);
}
