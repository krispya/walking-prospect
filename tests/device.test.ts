import { strict as assert } from 'node:assert';
import { beforeEach, test } from 'node:test';
import { isRestarted, restart, settle, takeUpWalk } from '../src/frontends/restart.ts';
import { createGpu, DeviceError } from '../src/frontends/webgpu/gpu.ts';
import { createTurns } from '../src/frontends/webgpu/pipelines.ts';

let page: EventTarget;
let store: Map<string, string>;
let reloads: number;
let isDestroyed: boolean;

/** Has the browser hand out a device with room for so many buffers. Safari gives the rest none at all. */
function offer(room: number) {
  const device = Object.assign(new EventTarget(), {
    createBuffer: ({ size, label = '' }: GPUBufferDescriptor) => {
      const bytes = room-- > 0 ? size : 0;
      return { size, label, getMappedRange: () => new ArrayBuffer(bytes), destroy() {} };
    },
    destroy: () => (isDestroyed = true),
  });
  const adapter = { features: new Set(), requestDevice: async () => device };
  const gpu = {
    getPreferredCanvasFormat: () => 'bgra8unorm',
    requestAdapter: async () => adapter,
  };
  Object.defineProperty(globalThis, 'navigator', { value: { gpu }, configurable: true });
}

class OutOfMemory {
  message = 'out of memory';
}

const canvas = { getContext: () => ({ configure() {} }) } as unknown as HTMLCanvasElement;

beforeEach(() => {
  page = new EventTarget();
  store = new Map();
  reloads = 0;
  isDestroyed = false;
  Object.assign(globalThis, {
    window: page,
    document: Object.assign(new EventTarget(), { visibilityState: 'visible' }),
    location: { reload: () => reloads++ },
    sessionStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
      removeItem: (key: string) => store.delete(key),
    },
    GPUBufferUsage: { VERTEX: 32 },
    GPUOutOfMemoryError: OutOfMemory,
  });
});

await test('a device that is dead, or runs out of room, is told from a mistake', async (t) => {
  offer(0);
  await assert.rejects(createGpu(canvas), DeviceError);
  offer(1);
  const { device } = await createGpu(canvas);
  const report = (error: object) =>
    device.dispatchEvent(Object.assign(new Event('uncapturederror'), { error }));
  t.mock.method(console, 'error', () => {});
  report({ message: 'a mistake' });
  assert.equal(isDestroyed, false);
  report(new OutOfMemory());
  assert.equal(isDestroyed, true);
});

await test('one thing is compiled at a time, for as long as the device does nothing else meanwhile', async () => {
  const compileAll = async (isInLine: boolean) => {
    let [busy, most, line] = [0, 0, Promise.resolve()];
    const compile = () => {
      busy++;
      most = Math.max(most, busy);
      const done = (isInLine ? line : Promise.resolve())
        .then(() => new Promise((resolve) => setTimeout(resolve, 5)))
        .then(() => {
          busy--;
        });
      if (isInLine) line = done;
      return done;
    };
    // As Safari has it, or as Chrome does
    const device = { pushErrorScope: () => undefined, popErrorScope: () => line.then(() => null) };
    const inTurn = createTurns(device);
    const made = await Promise.allSettled([
      ...Array.from({ length: 8 }, (_, i) => inTurn(() => compile().then(() => i))),
      inTurn(() => compile().then(() => Promise.reject(new Error('no')))),
      inTurn(() => compile().then(() => 9)),
    ]);
    const values = made.map((one) => (one.status === 'fulfilled' ? one.value : one.reason.message));
    assert.deepEqual(values, [0, 1, 2, 3, 4, 5, 6, 7, 'no', 9]);
    return most;
  };
  assert.equal(await compileAll(true), 1);
  assert.ok((await compileAll(false)) > 5);
});

await test('a page that is left gives back all it had on the device', async () => {
  offer(Infinity);
  await createGpu(canvas);
  assert.equal(isDestroyed, false);
  page.dispatchEvent(new Event('pagehide'));
  assert.equal(isDestroyed, true);
});

await test('the walk goes on from where it was, once', async () => {
  assert.equal(isRestarted(), false);
  const from = { way: 1, along: 400, walked: 90 };
  assert.equal(await restart(from), true);
  assert.equal(reloads, 1);
  assert.equal(isRestarted(), true);
  assert.deepEqual(takeUpWalk(), from);
  // Whoever reloads the page after that wants a new walk
  assert.equal(takeUpWalk(), undefined);
});

await test('a page that cannot be helped stops loading itself again', async (t) => {
  t.mock.timers.enable({ apis: ['Date'] });
  for (let i = 0; i < 3; i++) {
    assert.equal(await restart(), true);
    // However long each of them took to fail
    t.mock.timers.tick(90_000);
  }
  assert.equal(await restart(), false);
  assert.equal(reloads, 3);
  // And one with no way to keep count never begins to
  Object.assign(globalThis, {
    sessionStorage: {
      getItem: () => null,
      setItem() {
        throw new Error('full');
      },
    },
  });
  assert.equal(await restart(), false);
  assert.equal(reloads, 3);
});

await test('a page that was whole for a while can load itself again as often as before', async (t) => {
  t.mock.timers.enable({ apis: ['Date'] });
  for (let i = 0; i < 6; i++) {
    assert.equal(await restart(), true);
    assert.equal(isRestarted(), true);
    settle();
    t.mock.timers.tick(61_000);
    assert.equal(isRestarted(), false);
  }
});
