// Keeps what has been fetched from one visit to the next. A file's address carries a mark that changes
// when the file does, so a copy kept under an address is that file for good, and nothing is ever asked
// of the server about it again. Where the browser offers no such store, as in a private window or off a
// plain http address, everything is simply fetched.
import { STORE, type Early } from './early.ts';

let opened: Promise<Cache | undefined> | undefined;

function open() {
  opened ??= (async () => {
    try {
      return await caches.open(STORE);
    } catch {
      return undefined;
    }
  })();
  return opened;
}

/** Milliseconds without a byte of anything after which the line is taken for dead. */
export const SILENCE = 10_000;
/** How many times as long one file gets while others still arrive. It may only be waiting its turn. */
const IN_TURN = 3;
/** When anything last came down the line. */
let lastHeard = 0;
/**
 * The longest the line has taken to answer yet. Twice that is no silence, but how it is. Up to a point, or
 * a page that was put aside for an hour would have learned to wait for two.
 */
let slowest = 0;
const SLOWEST = 20_000;

/**
 * Takes in a file whole. A phone that loses its signal is seldom told so: the connection stays open and
 * nothing comes. One that has gone silent fails here, and whoever asked can ask again.
 */
function receive(
  url: string,
  { answer, stop }: Early,
  asked: number,
  hearOf: (bytes: number) => void
) {
  const silence = Math.max(asked, 2 * slowest);
  const began = performance.now();
  return new Promise<Response>((resolve, reject) => {
    let timer: ReturnType<typeof setTimeout>;
    let mine = performance.now();
    const wait = (ms: number) => {
      const due = performance.now() + ms;
      timer = setTimeout(() => {
        const now = performance.now();
        // A page that was put aside wakes to timers long overdue. The line gets its time again.
        if (now - due > 2000) return wait(silence);
        if (now - lastHeard < silence && now - mine < silence * IN_TURN) return wait(silence / 10);
        const error = new Error(`${url}: the line went silent.`);
        stop.abort(error);
        reject(error);
      }, ms);
    };
    const hear = () => {
      mine = lastHeard = performance.now();
      clearTimeout(timer);
      wait(silence);
    };
    wait(silence);
    const takeIn = async () => {
      const response = await answer;
      hear();
      slowest = Math.min(SLOWEST, Math.max(slowest, lastHeard - began));
      const parts: Uint8Array<ArrayBuffer>[] = [];
      let bytes = 0;
      const reader = response.body?.getReader();
      while (reader) {
        const { done, value } = await reader.read();
        if (done) break;
        parts.push(value);
        hear();
        if (response.ok) hearOf((bytes += value.length));
      }
      const type = response.headers.get('content-type');
      return new Response(new Blob(parts), {
        status: response.status,
        headers: type ? { 'content-type': type } : {},
      });
    };
    void takeIn()
      .then(resolve, reject)
      .finally(() => clearTimeout(timer));
  });
}

function send(url: string, priority: RequestPriority): Early {
  const stop = new AbortController();
  return { answer: fetch(url, { priority, signal: stop.signal }), stop };
}

/** Whether an address names one version of a file and no other. None does while developing. */
export const isMarked = (url: string) => /-[\w-]{8}\.\w+$/.test(url);

export type Asking = {
  priority?: RequestPriority;
  /** How long to put up with hearing nothing. */
  silence?: number;
  /** Told how much of it is here, whenever that is more. */
  hearOf?: (bytes: number) => void;
};

/**
 * Fetches a file, from the store if it is there, and keeps what the server sends. The page itself has
 * asked for the first of them already. See early.ts.
 */
export async function fetchKept(
  path: string,
  { priority = 'auto', silence = SILENCE, hearOf = () => {} }: Asking = {}
) {
  const url = new URL(path, document.baseURI).href;
  const store = isMarked(url) ? await open() : undefined;
  const early = await globalThis.early?.get(url);
  globalThis.early?.delete(url);
  if (early?.kept) return early.kept;
  if (store && !early) {
    const kept = await store.match(url).catch(() => undefined);
    if (kept) return kept;
  }
  const response = await receive(url, early?.sent ?? send(url, priority), silence, hearOf);
  // One too many for the room the browser gives is not kept, and only fetched again another time.
  if (store && response.ok) void store.put(url, response.clone()).catch(() => {});
  return response;
}

/** Lets go of everything, for when something that was kept may be what is wrong. */
export async function forget() {
  try {
    await caches.delete(STORE);
  } catch {
    // There was nothing kept
  }
}

/** Lets go of whatever an earlier version of the app kept and this one has no use for. */
export async function tidy(paths: readonly string[]) {
  const store = await open();
  if (!store) return;
  const current = new Set(paths.map((path) => new URL(path, document.baseURI).href));
  try {
    for (const request of await store.keys())
      if (!current.has(request.url)) await store.delete(request);
  } catch {
    // A store that cannot be read is as good as an empty one.
  }
}
