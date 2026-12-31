/// <reference types="node" />
import { cameraState } from '@pmndrs/klipp';
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { cameraActions } from '../src/camera/actions.ts';
import { IN_THE_WAY } from '../src/frontends/webgpu/detail.ts';
import { IsActive, Lens, LensState, NoiseOf, ShakenShot, Shot, View } from '../src/camera/traits.ts';
import { MoveInput } from '../src/input/traits.ts';
import { Land } from '../src/land/traits.ts';
import { paintingActions } from '../src/painting/actions.ts';
import { createPhysics } from '../src/physics/context.ts';
import { playerActions } from '../src/player/actions.ts';
import { Head, IsPlayer } from '../src/player/traits.ts';
import { runSchedule } from '../src/schedule.ts';
import { Transform } from '../src/spatial/traits.ts';
import { walkActions } from '../src/walk/actions.ts';
import { PLACES } from '../src/walk/config.ts';
import { createWorld } from '../src/world.ts';
import { readLand } from './land.ts';

async function walkingWorld() {
  const world = createWorld(await createPhysics(), await readLand());
  world.set(MoveInput, { y: 1 });
  let frame = 0;
  const run = (frames: number) => {
    for (let i = 0; i < frames; i++) runSchedule(world, (frame++ * 1000) / 60);
  };
  return { world, run };
}

await test('a camera is moved only by the pieces it was built with', async () => {
  const { world, run } = await walkingWorld();
  try {
    const shot = cameraState.create();
    shot.position = [3, 20, 1];
    const fixed = world.spawn(Shot(shot), ShakenShot, View, Lens({ fov: 40 }), LensState);
    run(120);

    const view = fixed.get(View)!;
    assert.deepEqual([...view.position], [3, 20, 1]);
    assert.deepEqual([...view.rotation], [0, 0, 0, 1]);
    assert.equal(view.fov, (40 * Math.PI) / 180);

    const head = world.queryFirst(IsPlayer)!.get(Head)!.position;
    const eyes = world.queryFirst(View, IsActive)!.get(View)!.position;
    const away = Math.hypot(eyes[0] - head[0], eyes[1] - head[1], eyes[2] - head[2]);
    assert.ok(away > 3.8 && away < 4.8, `the camera is ${away} m from the child`);
  } finally {
    world.destroy();
  }
});

await test('a camera stays on the near side of the rails of the bridge, and goes back out past them', async () => {
  const { world, run } = await walkingWorld();
  try {
    const player = world.queryFirst(IsPlayer)!;
    const away = () => {
      const head = player.get(Head)!.position;
      const eyes = world.queryFirst(View, IsActive)!.get(View)!.position;
      return Math.hypot(eyes[0] - head[0], eyes[1] - head[1], eyes[2] - head[2]);
    };
    const turn = (yaw: number) => {
      playerActions(world).teleport(player.get(Transform)!.position, yaw);
      cameraActions(world).face(player, yaw);
      run(150);
    };
    run(1);
    world.set(MoveInput, { y: 0 });
    // While there is only paper it looks down from over the rails, so wait until it looks ahead
    paintingActions(world).showStage(3);
    const across = (along: number, side: number) => {
      walkActions(world).goTo(along);
      turn(world.get(Land)!.yawAt(along) + (side * Math.PI) / 2);
      return away();
    };
    for (const side of [-1, 1]) {
      const near = across(PLACES.bridge + 6, side);
      assert.ok(near > 0.8 && near < 3, `the rails let the camera ${near} m from the child`);
      const far = across(PLACES.junction, side);
      assert.ok(far > 3.8 && far < 4.8, `the path lets the camera ${far} m from the child`);
    }
  } finally {
    world.destroy();
  }
});

await test('nothing is as far off as the child and not looked at for being in the way of them', async (t) => {
  const { world, run } = await walkingWorld();
  t.after(() => world.destroy());
  const player = world.queryFirst(IsPlayer)!;
  let furthest = 0;
  for (let i = 0; i < 40; i++) {
    // At a run, when the camera falls behind
    world.set(MoveInput, { y: 1, sprint: true });
    run(15);
    const [x, , z] = player.get(Transform)!.position;
    const [u, , w] = world.queryFirst(View)!.get(View)!.position;
    furthest = Math.max(furthest, Math.hypot(u - x, w - z));
  }
  assert.ok(furthest > 3 && furthest < IN_THE_WAY, `the child is ${furthest} m off`);
});

await test('activating a camera takes the screen from the one that had it', async () => {
  const { world, run } = await walkingWorld();
  try {
    const first = world.queryFirst(IsActive)!;
    const second = cameraActions(world).spawnBehind(world.queryFirst(IsPlayer)!);
    run(30);
    // A camera that joins later starts at the head it follows.
    const a = first.get(View)!.position;
    const b = second.get(View)!.position;
    assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 0.4);

    cameraActions(world).activate(second);
    assert.deepEqual([...world.query(IsActive)], [second]);
  } finally {
    world.destroy();
  }
});

await test('the noise of a camera goes with it', async () => {
  const { world, run } = await walkingWorld();
  try {
    const camera = world.queryFirst(IsActive)!;
    run(2);
    assert.equal(world.query(NoiseOf(camera)).length, 1);
    camera.destroy();
    assert.equal(world.query(NoiseOf('*')).length, 0);
  } finally {
    world.destroy();
  }
});
