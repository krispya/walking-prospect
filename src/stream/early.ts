/**
 * The name of the store. Changing it leaves everything kept under the old one behind. Walking in the Rain has one
 * of its own: published next to each other they share an address, and each lets go of what it does not know.
 */
export const STORE = 'walking-prospect-1';

export type Early = { answer: Promise<Response>; stop: AbortController };

declare global {
  /** What the page asked for before there was any code, by its address: kept from before, or on its way. */
  // oxlint-disable-next-line no-var
  var early: Map<string, Promise<{ kept?: Response; sent?: Early }>> | undefined;
}

/**
 * The path of a published file, which has a mark in its name that changes when the file does, as in
 * land/ground-1a2b3c4d.bin. It is not in a question after the name: the servers of GitHub Pages take no
 * notice of that, and for minutes after a change hand out the old file under the new address.
 */
export const markPath = (path: string, mark?: string) =>
  mark ? path.replace(/(?=\.\w+$)/, `-${mark}`) : path;

export type EarlyFile = {
  url: string;
  /** Only for a device that this holds for. */
  media?: string;
  priority: RequestPriority;
};

/**
 * Asks for the files of the first picture. vite.config.ts writes this into index.html as it stands, where
 * it runs long before the script is here, so it can use nothing from outside of itself.
 */
export function fetchEarly(name: string, files: EarlyFile[]) {
  const store =
    'caches' in globalThis ? caches.open(name).catch(() => undefined) : Promise.resolve(undefined);
  const ask = async ({ url, priority }: EarlyFile) => {
    const kept = await (await store)?.match(url);
    if (kept) return { kept };
    const stop = new AbortController();
    const answer = fetch(url, { priority, signal: stop.signal });
    // Whoever takes it over sees to it that it failed
    answer.catch(() => {});
    return { sent: { answer, stop } };
  };
  globalThis.early = new Map(
    files
      .filter(({ media }) => !media || matchMedia(media).matches)
      .map((file) => [new URL(file.url, document.baseURI).href, ask(file).catch(() => ({}))])
  );
}
