import { strict as assert } from 'node:assert';
import { before, test, type TestContext } from 'node:test';
import { describeWait, isHeld } from '../src/frontends/note.ts';
import { assetUrl, createLine, GoneError, LoadError, readAsset } from '../src/stream/assets.ts';
import { isMarked } from '../src/stream/cache.ts';

type Page = {
  document?: object;
  __MARKS__?: object;
  addEventListener?: object;
  removeEventListener?: object;
};

before(() => {
  // As much of a page as the loading needs
  const page = globalThis as Page;
  page.document = { baseURI: 'https://example.org/walk/' };
  page.__MARKS__ = { 'land/ground.bin': '1a2b3c4d', 'child/child-light.bin': '5e6f7a8b' };
  page.addEventListener ??= () => {};
  page.removeEventListener ??= () => {};
});

/** Has every file answered after so many milliseconds, unless whoever asked gives up before. */
function answerAfter(t: TestContext, ms: number, answer = () => new Response('leaves')) {
  return t.mock.method(globalThis, 'fetch', (_: string, { signal }: RequestInit) => {
    return new Promise<Response>((resolve, reject) => {
      const timer = setTimeout(() => resolve(answer()), ms);
      signal?.addEventListener('abort', () => {
        clearTimeout(timer);
        reject(new Error('given up'));
      });
    });
  });
}

await test('a published file has its mark in its name, where a server cannot overlook it', () => {
  assert.equal(assetUrl('land/ground.bin'), 'assets/land/ground-1a2b3c4d.bin');
  assert.equal(assetUrl('child/child-light.bin'), 'assets/child/child-light-5e6f7a8b.bin');
  assert.ok(isMarked(assetUrl('land/ground.bin')));
  assert.ok(isMarked('assets/tumble-Cbg3udav.wasm'));
  // One that is not has no mark, and may change at any time
  assert.equal(assetUrl('land/tone.webp'), 'assets/land/tone.webp');
  for (const path of ['land/tone.webp', 'child/child-light.bin', 'land/leaves-near.bin'])
    assert.ok(!isMarked(`assets/${path}`), path);
});

await test('a line that takes longer to answer than anyone would wait at first gets there in the end', async (t) => {
  // Half as long again as the first try has patience for, and then some
  const asked = answerAfter(t, 130);
  const file = await readAsset('land/ground.bin', { silence: 40 });
  assert.equal(new TextDecoder().decode(file), 'leaves');
  assert.equal(asked.mock.callCount(), 3);
});

await test('a line that is dead is given up in the end, where that is asked for', async (t) => {
  answerAfter(t, 60_000);
  await assert.rejects(readAsset('land/ground.bin', { silence: 10, tries: 2 }), LoadError);
});

await test('a file that is gone is not asked for over and over', async (t) => {
  const asked = answerAfter(t, 1, () => new Response('', { status: 404 }));
  const line = createLine(Promise.resolve());
  await assert.rejects(line.read('land/ground.bin'), GoneError);
  assert.equal(asked.mock.callCount(), 3);
});

await test('the line knows how much is here, and what is still to come', async (t) => {
  answerAfter(t, 1);
  const line = createLine(Promise.resolve());
  const both = [line.read('land/ground.bin'), line.read('land/tone.webp')];
  assert.deepEqual(line.report(), { left: 2, bytes: 0 });
  assert.match(describeWait(line.report()), /^Waiting/);
  await Promise.all(both);
  assert.deepEqual(line.report(), { left: 0, bytes: 12 });
  assert.match(describeWait(line.report()), /^Planting/);
});

await test('the picture is only held up once the child has walked past what there is of it', () => {
  assert.ok(!isHeld({ walked: 1, until: 0, isFading: false }), 'the paper is white for now anyway');
  assert.ok(isHeld({ walked: 2, until: 0, isFading: false }));
  assert.ok(isHeld({ walked: 6.5, until: 6.4, isFading: false }));
  assert.ok(!isHeld({ walked: 200, until: Infinity, isFading: false }));
});
