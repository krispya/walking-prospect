import { fetchKept, isMarked, SILENCE, tidy, type Asking } from './cache.ts';
import { markPath } from './early.ts';

/** How many times to ask for what nothing can start without, before saying that something is wrong. */
const TRIES = 5;
/** The same for a file that the server says it does not have. */
const TRIES_WHEN_GONE = 3;
/** Milliseconds to wait before asking again. It doubles each time, up to the longest. */
const PATIENCE = 500;
const LONGEST_WAIT = 30_000;
/**
 * How many times as long a silence can come to be put up with. It doubles with each try, for a line can be
 * so poor that nothing is heard of a file for longer than it would take to tell that a better one is dead.
 */
const MOST_PATIENT = 8;

/** Says that a file did not come, and nothing is wrong with what did. */
export class LoadError extends Error {}
/** Says that it is not there any more, as when the app has changed since the page was opened. */
export class GoneError extends LoadError {}

/** Where a file of public/assets is. Its name has a mark that changes when the file does. */
export const assetUrl = (path: string) =>
  // There are none while developing, when a file may change at any time
  `assets/${markPath(path, __MARKS__[path])}`;

/** Waits a while, or until the browser says that the line is back. */
const rest = (ms: number) =>
  new Promise<void>((resolve) => {
    const done = () => {
      clearTimeout(timer);
      removeEventListener('online', done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    addEventListener('online', done);
  });

/** Reads a file whole. A phone out walking loses its signal now and then, so it is asked for again. */
export async function readFile(
  url: string,
  { tries = TRIES, silence = SILENCE, ...asking }: Asking & { tries?: number } = {}
) {
  for (let tried = 1; ; tried++) {
    try {
      const patience = Math.min(MOST_PATIENT, 2 ** (tried - 1));
      const response = await fetchKept(url, { ...asking, silence: silence * patience });
      if (response.ok) return await response.arrayBuffer();
      if (response.status === 404 && isMarked(url)) throw new GoneError(`${url} is gone.`);
      throw new Error(`HTTP ${response.status}`);
    } catch (error) {
      if (error instanceof GoneError && tried >= TRIES_WHEN_GONE) throw error;
      if (tried >= tries) throw new LoadError(`${url} did not load.`, { cause: error });
      await rest(Math.min(LONGEST_WAIT, PATIENCE * 2 ** tried));
    }
  }
}

/** Reads a file of public/assets. */
export const readAsset = (path: string, options?: Parameters<typeof readFile>[1]) =>
  readFile(assetUrl(path), options);

/** Lets go of the files of earlier versions. The engine is not one of public/assets, and is named here. */
export const tidyAssets = (...others: string[]) =>
  tidy([...Object.keys(__MARKS__).map(assetUrl), ...others]);

/**
 * Reads files of public/assets in the order they are asked for, a few at a time, so that what is wanted
 * soonest has the line to itself. None is sent for before what is under way is here, and none is ever
 * given up on while there is such a file: whoever waits for these has something to do meanwhile.
 */
export function createLine(underWay: Promise<unknown>, lanes = 3) {
  const waiting: (() => Promise<void>)[] = [];
  /** Bytes of each that are here. */
  const here = new Map<string, number>();
  let left = 0;
  let free = 0;
  const next = () => {
    while (free && waiting.length) {
      free--;
      void waiting.shift()!().then(() => {
        free++;
        next();
      });
    }
  };
  void underWay.then(
    () => {
      free = lanes;
      next();
    },
    // Whoever started those hears of it
    () => {}
  );
  return {
    read: (path: string) =>
      new Promise<ArrayBuffer>((resolve, reject) => {
        left++;
        const hearOf = (bytes: number) => here.set(path, bytes);
        waiting.push(() =>
          readAsset(path, { tries: Infinity, hearOf }).then((file) => {
            left--;
            resolve(file);
          }, reject)
        );
        next();
      }),
    /** How many of those asked for are still to come, and how many bytes of them all are here. */
    report: () => ({ left, bytes: [...here.values()].reduce((sum, bytes) => sum + bytes, 0) }),
  };
}
