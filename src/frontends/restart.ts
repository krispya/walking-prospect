// Once Safari has lost the graphics process, as it does on a phone short of memory, a page never gets
// another device out of it. Only a new page does. So the page loads itself again, and the walk goes on
// from where it was.
const STORE = 'restart';

/**
 * How many times in a row until it says so instead. They are in a row until the page has been whole for so many
 * milliseconds. One that never gets that far on a slow phone can take minutes to fail, and is soon left alone.
 */
const MOST = 3;
const WELL = 60_000;
const LEFT = 600_000;
/** Milliseconds to leave the phone in peace before the first of them. It doubles each time. */
const PAUSE = 400;

/** Which way the child was on and how many metres along it, and how many the picture had been painted for. */
export type Whereabouts = { way: number; along: number; walked: number };
type Restart = { count: number; until: number; from?: Whereabouts };

function read(): Restart | undefined {
  try {
    const restart = JSON.parse(sessionStorage.getItem(STORE) ?? 'null') as Restart | null;
    if (restart && Date.now() < restart.until) return restart;
  } catch {
    // No store in this browser, and so no restart either
  }
  return undefined;
}

/** Whether the page has only just loaded itself again. */
export const isRestarted = () => !!read();

/** Where the walk goes on from, if it does. Told once, for whoever reloads the page wants a new walk. */
export function takeUpWalk() {
  const restart = read();
  if (!restart?.from) return undefined;
  const { from, ...rest } = restart;
  sessionStorage.setItem(STORE, JSON.stringify(rest));
  return from;
}

/** Notes that all of the page is there. If it stays so for a while, it has not just loaded itself again. */
export function settle() {
  const restart = read();
  if (restart)
    sessionStorage.setItem(STORE, JSON.stringify({ ...restart, until: Date.now() + WELL }));
}

/** Waits a moment, and for as long after it as the page is out of sight. A page that was left waits for good. */
async function pause(ms: number) {
  await new Promise((resolve) => setTimeout(resolve, ms));
  if (document.visibilityState === 'visible') return;
  await new Promise<void>((resolve) => {
    const see = () => {
      if (document.visibilityState !== 'visible') return;
      document.removeEventListener('visibilitychange', see);
      resolve();
    };
    document.addEventListener('visibilitychange', see);
  });
}

/** Loads the page again. Returns false when that has not helped, or there is no way to keep count. */
export async function restart(from?: Whereabouts) {
  const count = (read()?.count ?? 0) + 1;
  try {
    if (count > MOST) {
      sessionStorage.removeItem(STORE);
      return false;
    }
    await pause(PAUSE * 2 ** (count - 1));
    sessionStorage.setItem(STORE, JSON.stringify({ count, until: Date.now() + LEFT, from }));
  } catch {
    return false;
  }
  location.reload();
  return true;
}
