/// <reference types="node" />
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { PARTS } from '../src/body/traits.ts';
import { FRAME_FLOATS, SUN_VIEWS, writeFrame } from '../src/frontends/webgpu/frame.ts';
import { readChild } from '../src/frontends/webgpu/meshes/child.ts';
import { CLOSE_VIEW } from '../src/frontends/webgpu/sun.ts';
import { MoveInput } from '../src/input/traits.ts';
import { paintingActions } from '../src/painting/actions.ts';
import { createPhysics } from '../src/physics/context.ts';
import { IsPlayer } from '../src/player/traits.ts';
import { runSchedule } from '../src/schedule.ts';
import { Transform } from '../src/spatial/traits.ts';
import { walkActions } from '../src/walk/actions.ts';
import { createWorld } from '../src/world.ts';
import { readLand } from './land.ts';

const BODY = FRAME_FLOATS - PARTS.length * 32;

await test('the shadow map of the child holds all of them, however they step', async (t) => {
  const world = createWorld(await createPhysics(), await readLand());
  t.after(() => world.destroy());
  const packed = readFileSync(new URL('../public/assets/child/child-light.bin', import.meta.url));
  const { vertices } = readChild(new Uint8Array(packed).buffer);
  const skin = new Uint8Array(vertices.buffer);
  const frame = new Float32Array(FRAME_FLOATS);
  const size = {
    renderWidth: 1,
    renderHeight: 1,
    width: 1,
    height: 1,
    shadeSize: 1024,
    sparse: 40,
    coarse: 1,
  };
  const view = frame.subarray(SUN_VIEWS + CLOSE_VIEW * 16);
  let furthest = 0;
  runSchedule(world, 0);
  paintingActions(world).showStage(3);
  walkActions(world).goTo(80);
  const start = [...world.queryFirst(IsPlayer)!.get(Transform)!.position];
  for (let i = 0; i < 60 * 40; i++) {
    runSchedule(world, ((i + 1) * 1000) / 60);
    if (i === 1200) world.set(MoveInput, { x: 0, y: 1, sprint: true });
    // It takes a frame for them to get to where they are put
    if (i % 7 || !i) continue;
    writeFrame(frame, world, { ...size, isShadeDue: () => false });
    for (let v = 0; v < vertices.length / 6; v += 3) {
      const at = [0, 0, 0];
      const share = skin[v * 24 + 22]! / 255;
      for (const [part, much] of [
        [skin[v * 24 + 20]!, share],
        [skin[v * 24 + 21]!, 1 - share],
      ] as const) {
        const m = BODY + part * 16;
        for (let k = 0; k < 3; k++) {
          let sum = frame[m + 12 + k]!;
          for (let c = 0; c < 3; c++) sum += frame[m + c * 4 + k]! * vertices[v * 6 + c]!;
          at[k]! += sum * much;
        }
      }
      for (let k = 0; k < 2; k++) {
        let sum = view[12 + k]!;
        for (let c = 0; c < 3; c++) sum += view[c * 4 + k]! * at[c]!;
        furthest = Math.max(furthest, Math.abs(sum));
      }
    }
  }
  const end = world.queryFirst(IsPlayer)!.get(Transform)!.position;
  assert.ok(Math.hypot(end[0] - start[0]!, end[2] - start[2]!) > 15, 'they stood still');
  // With room for the softness of it, and not so much that its pixels are wasted
  assert.ok(furthest < 0.9, `${furthest} of the way to the edge`);
  assert.ok(furthest > 0.5, `only ${furthest} of the way to the edge`);
});
