/**
 * How long a piece of work may go on for, in milliseconds, before a frame gets a turn. Where frames are slow in
 * coming it is longer, for a share of the time that they take. Otherwise a phone with much to draw would plant a
 * few trees a second, and the picture would wait for them for ever.
 */
const SPELL = 4;
const LONGEST = 24;
const SHARE = 0.5;

/** Lets a frame be drawn in the middle of a long piece of work, whenever it is called often enough. */
export type Breathe = () => Promise<void>;

/** For whoever has no frames to draw. */
export const holdBreath: Breathe = () => Promise.resolve();

/**
 * One for all the work that goes on at a time: it shares the spell, and whoever is waiting when a frame
 * has had its turn goes on together. It goes by messages, for timers all but stop in a tab that is out
 * of sight.
 */
export function createBreather(): Breathe {
  const { port1, port2 } = new MessageChannel();
  let began = performance.now();
  let spell = SPELL;
  let turn: Promise<void> | undefined;
  return () => {
    const asked = performance.now();
    if (!turn && asked - began < spell) return Promise.resolve();
    turn ??= new Promise((resolve) => {
      port1.onmessage = () => {
        // Nobody to listen for keeps nothing running
        port1.onmessage = null;
        turn = undefined;
        began = performance.now();
        spell = Math.min(LONGEST, Math.max(SPELL, (began - asked) * SHARE));
        resolve();
      };
      port2.postMessage(0);
    });
    return turn;
  };
}

/** A long piece of work that can be put down at every yield. */
export type Spells<T> = Generator<void, T, void>;

/** Does it with a pause at every yield. */
export async function workInSpells<T>(work: Spells<T>, pause: Breathe) {
  let step = work.next();
  while (!step.done) {
    await pause();
    step = work.next();
  }
  return step.value;
}

/** Does all of it at once. */
export function finish<T>(work: Spells<T>) {
  let step = work.next();
  while (!step.done) step = work.next();
  return step.value;
}
