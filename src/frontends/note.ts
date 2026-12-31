import type { World } from 'koota';
import { LINES } from '../painting/config.ts';
import { Painting } from '../painting/traits.ts';

/** How long the picture can be held up before anything is said about it, in milliseconds. */
const UNEXPLAINED = 4000;
const EVERY = 500;

/** A button that loads the page again. One kept on the home screen of a phone has no other. */
export function createAgain() {
  const button = document.createElement('button');
  button.className = 'again';
  button.textContent = 'Try again';
  button.addEventListener('click', () => location.reload());
  return button;
}

/** Whether the child has walked far enough for more of the picture than there is to paint. */
export const isHeld = ({
  walked,
  until,
  isFading,
}: {
  walked: number;
  until: number;
  isFading: boolean;
}) => !isFading && walked >= Math.max(until, LINES[0]);

/** Says what the picture waits for. The trees are all but everything there is to fetch. */
export const describeWait = ({ left, bytes }: { left: number; bytes: number }) =>
  left ? `Waiting for the trees · ${(bytes / 1e6).toFixed(1)} MB so far` : 'Planting the trees';

/**
 * A line at the foot of the view that says what the picture waits for, once it has been held up for a
 * while. White paper looks the same whether the rest is on its way or never comes. On a good line nobody
 * gets to see it.
 */
export function attachNote(
  world: World,
  parent: HTMLElement,
  report: () => { left: number; bytes: number }
) {
  const element = document.createElement('div');
  element.className = 'note';
  element.setAttribute('role', 'status');
  let since: number | undefined;
  const timer = setInterval(() => {
    const isWaiting = isHeld(world.get(Painting)!);
    since = isWaiting ? (since ?? performance.now()) : undefined;
    if (since === undefined || performance.now() - since < UNEXPLAINED) return element.remove();
    element.textContent = describeWait(report());
    if (!element.isConnected) parent.append(element);
  }, EVERY);
  return {
    /** Says that the rest is not coming, and why. */
    fail(error: { message: string }) {
      clearInterval(timer);
      const message = document.createElement('span');
      message.textContent = `The rest of the picture did not come. ${error.message}`;
      element.replaceChildren(message, createAgain());
      parent.append(element);
    },
    remove() {
      clearInterval(timer);
      element.remove();
    },
  };
}
