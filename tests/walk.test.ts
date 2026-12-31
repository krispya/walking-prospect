/// <reference types="node" />
import { strict as assert } from 'node:assert';
import { test, type TestContext } from 'node:test';
import { FIRST_IDLE_DELAY, IDLE_DELAY, LINGER_DELAY } from '../src/actor/traits.ts';
import { partIndex, Pose } from '../src/body/traits.ts';
import { IsActive, View } from '../src/camera/traits.ts';
import { LIFETIME, MOST_FOOTPRINTS } from '../src/footprints/config.ts';
import { Footprint } from '../src/footprints/traits.ts';
import { Guidance, LookInput, MoveInput } from '../src/input/traits.ts';
import { paintingActions } from '../src/painting/actions.ts';
import { CHILD, LINES } from '../src/painting/config.ts';
import { Painting } from '../src/painting/traits.ts';
import { createPhysics } from '../src/physics/context.ts';
import { Gait, IsPlayer, Look } from '../src/player/traits.ts';
import { runSchedule } from '../src/schedule.ts';
import { Transform } from '../src/spatial/traits.ts';
import { Land } from '../src/land/traits.ts';
import type { WholeLand } from '../src/land/load.ts';
import { limitAt, soundWater, traceShore } from '../src/land/roam.ts';
import { finish } from '../src/stream/breather.ts';
import { walkActions } from '../src/walk/actions.ts';
import { PLACES, REST, START, TRAIL } from '../src/walk/config.ts';
import { Walk } from '../src/walk/traits.ts';
import { createWorld } from '../src/world.ts';
import { readLand } from './land.ts';

async function scene(t: TestContext) {
  const world = createWorld(await createPhysics(), await readLand());
  t.after(() => world.destroy());
  const player = world.queryFirst(IsPlayer)!;
  let now = 0;
  runSchedule(world, now);
  const run = (seconds: number, each?: () => void) => {
    for (let i = 0; i < Math.round(seconds * 60); i++) {
      runSchedule(world, (now += 1000 / 60));
      each?.();
    }
  };
  return { world, player, run };
}

await test('the walk is on the real ground from end to end', async () => {
  const land = await readLand();
  assert.ok(land.length > 238 && land.length < 246, `${land.length} m`);
  let last = land.floorHeight(...land.pointAt(0));
  for (let along = 0.5; along < land.length; along += 0.5) {
    const [x, z] = land.pointAt(along);
    const height = land.floorHeight(x, z);
    assert.ok(Math.abs(height - last) < 0.3, `a step of ${height - last} m at ${along} m`);
    assert.ok(land.nearest(x, z, along).across < 1e-6);
    last = height;
  }
  // The bridge is over the stream
  const over = Array.from({ length: 20 }, (_, i) => land.pointAt(PLACES.bridge - 10 + i));
  const drop = Math.max(...over.map(([x, z]) => land.floorHeight(x, z) - land.groundHeight(x, z)));
  assert.ok(drop > 0.6, `the bridge is ${drop} m up`);
});

await test('the picture is all there before the walk comes out of the trees', () => {
  assert.ok(START + CHILD[1] + 25 < PLACES.beach);
});

await test('the child waits a moment, then follows the walk with nobody steering', async (t) => {
  const { world, run } = await scene(t);
  run(FIRST_IDLE_DELAY / 1000 - 0.2);
  assert.ok(!world.has(Guidance));
  let furthest = 0;
  run(60, () => {
    furthest = Math.max(furthest, world.get(Walk)!.across);
  });
  assert.ok(world.get(Walk)!.along > START + 45);
  assert.ok(furthest < 0.9, `strayed ${furthest} m from the middle of the path`);
});

await test('the camera and the boy watch the ground until the color comes in', async (t) => {
  const { world, player, run } = await scene(t);
  // Vertical component of the view direction and of the head's local -Z axis.
  const camera = () => world.queryFirst(View, IsActive)!.get(View)!.viewProjection[7]!;
  const gaze = () => -player.get(Pose)!.matrices[partIndex('head') * 16 + 9]!;
  const opening = camera();
  assert.ok(opening < -0.35);
  /** Walks on until the picture has come so far. */
  const until = (isThere: () => boolean, each?: () => void) => {
    for (let frames = 0; !isThere(); frames++) {
      assert.ok(frames < 60 * 60, 'it never came so far');
      run(1 / 60, each);
    }
  };
  const painting = () => world.get(Painting)!;
  until(
    () => painting().color > 0,
    () => {
      assert.ok(Math.abs(camera() - opening) < 0.02);
      assert.ok(gaze() < -0.15);
    }
  );
  // The lines are well ahead of it
  assert.ok(painting().lines > 0.35, `${painting().lines} of the lines are there`);

  until(() => painting().color > 0.5);
  const midway = camera();
  assert.ok(midway > opening + 0.03 && midway < -0.2, `${midway} and not ${opening}`);
  // The painted sky comes into view above the trees before the boy's coat fills in.
  let highest = -1;
  until(
    () => painting().child > 0.5,
    () => (highest = Math.max(highest, camera()))
  );
  assert.ok(highest > 0 && gaze() > 0, `no higher than ${highest}`);
  run(20);
  assert.ok(camera() > -0.1 && camera() < 0.04);
});

await test('walking by hand keeps the lift until the player tilts the view', async (t) => {
  const { world, player, run } = await scene(t);
  const pitch = () => player.get(Look)!.pitch;
  const start = pitch();
  world.set(MoveInput, { y: 1 });
  paintingActions(world).showStage(2);
  run(0.7);
  assert.ok(pitch() > start + 0.1);
  world.set(LookInput, { dy: 60 });
  run(1 / 60);
  const aimed = pitch();
  run(3);
  assert.ok(world.get(Painting)!.color > 0.95);
  assert.equal(pitch(), aimed);
  paintingActions(world).showStage(3);
  run(3);
  assert.equal(pitch(), aimed);
  walkActions(world).goTo(PLACES.bridge);
  assert.equal(pitch(), aimed);
});

await test('the view leans toward the pool on the left where it is close by', async (t) => {
  const { world, player, run } = await scene(t);
  const land = world.get(Land)!;
  const leanAt = (along: number) => {
    walkActions(world).goTo(along);
    paintingActions(world).showStage(3);
    let sum = 0;
    let count = 0;
    run(12, () => {
      const ahead = land.yawAt(world.get(Walk)!.along + 5, 4);
      const lean = player.get(Look)!.yaw - ahead;
      sum += lean - Math.PI * 2 * Math.round(lean / (Math.PI * 2));
      count++;
    });
    return sum / count;
  };
  run(2);
  const [byPool, inWoods] = [leanAt(PLACES.shore), leanAt(207)];
  assert.ok(byPool > inWoods + 0.08 && byPool < 0.5, `${byPool} by it, ${inWoods} away from it`);
});

await test('nothing is in the way, all the way to the fork past the bridge', async (t) => {
  const { world, player, run } = await scene(t);
  const land = world.get(Land)!;
  let ahead = 0;
  let highest = 0;
  const watch = () => {
    ahead = Math.max(ahead, world.get(Walk)!.along);
    const [x, y, z] = player.get(Transform)!.position;
    highest = Math.max(highest, Math.abs(y - land.floorHeight(x, z)));
  };
  for (let from = START; from < land.length - REST - 1; from += 60) {
    walkActions(world).goTo(from);
    ahead = 0;
    run(80, watch);
    const goal = Math.min(from + 60, land.length - REST - 1);
    assert.ok(ahead > goal, `stuck at ${ahead} m on the way to ${goal} m`);
  }
  assert.ok(highest < 0.3, `${highest} m off the ground`);
});

await test('the trail leaves the walk by the bridge, goes over the hill and is back where the paths meet', async () => {
  const land = await readLand();
  const { path, leaves, joins } = land.trails[TRAIL.way - 1]!;
  const [walk, trail] = [land.ways[0]!, land.ways[TRAIL.way]!];
  assert.ok(leaves > PLACES.junction && leaves < PLACES.bridge && joins > PLACES.junction);
  assert.ok(walk.nearest(...path[0]!).across < 0.6 && walk.nearest(...path.at(-1)!).across < 0.6);
  const heights = path.map(([x, z]) => land.floorHeight(x, z));
  assert.ok(Math.max(...heights) > heights[0]! + 6, 'it is no hill');
  for (let along = 0.5; along < trail.length; along += 0.5) {
    const step =
      land.floorHeight(...trail.pointAt(along)) - land.floorHeight(...trail.pointAt(along - 0.5));
    assert.ok(Math.abs(step) < 0.3, `a step of ${step} m at ${along} m`);
  }
});

await test('nothing is in the way on the trail, there or back, and the walk goes on from either end', async (t) => {
  const { world, player, run } = await scene(t);
  const land = world.get(Land)!;
  const { length, yawAt } = land.ways[TRAIL.way]!;
  for (const isBack of [false, true]) {
    for (let from = isBack ? length - 4 : 4; from > 0 && from < length; from += isBack ? -60 : 60) {
      walkActions(world).goTo(from, TRAIL.way);
      player.set(Look, { yaw: yawAt(from) + (isBack ? Math.PI : 0) });
      let gone = 0;
      let highest = 0;
      let furthest = 0;
      run(85, () => {
        const { way, along, across } = world.get(Walk)!;
        if (way !== TRAIL.way) return;
        gone = Math.max(gone, Math.abs(along - from));
        furthest = Math.max(furthest, across);
        const [x, y, z] = player.get(Transform)!.position;
        highest = Math.max(highest, Math.abs(y - land.floorHeight(x, z)));
      });
      const left = isBack ? from : length - from;
      const where = `from ${from.toFixed(0)} m ${isBack ? 'back' : 'on'}`;
      assert.ok(gone > Math.min(60, left - 3), `stuck after ${gone} m ${where}`);
      assert.ok(furthest < 0.9, `strayed ${furthest} m from the middle of it ${where}`);
      assert.ok(highest < 0.3, `${highest} m off the ground ${where}`);
      if (left < 60) assert.equal(world.get(Walk)!.way, 0, `not back on the walk ${where}`);
    }
  }
});

await test('the child can go in among the trees by the trail, and finds the way back to it', async (t) => {
  const walk = await scene(t);
  const { world, run } = walk;
  // Where there are gaps between the logs along it, and then out on the meadow
  for (const [along, isLeft] of [
    [10, false],
    [35, true],
    [58, false],
    [71, true],
    [98, false],
    [114, true],
    [135, false],
    [175, true],
  ] as const) {
    leave(walk, along, isLeft ? Math.PI / 2 : -Math.PI / 2, TRAIL.way);
    assert.ok(world.get(Walk)!.isOff, `still on the trail at ${along} m`);
    run(LINGER_DELAY / 1000 - 1);
    let seconds = 0;
    while (world.get(Walk)!.across > 1.2 || world.get(Walk)!.isOff) {
      run(1);
      assert.ok(++seconds < 120, `lost on the way back to ${along} m of the trail`);
    }
  }
});

/** Runs straight off to one side of the walk, for so many seconds, or of another of the ways. */
function leave(
  { world, player, run }: Awaited<ReturnType<typeof scene>>,
  along: number,
  turn: number,
  way = 0
) {
  walkActions(world).goTo(along, way);
  player.set(Look, { yaw: world.get(Land)!.ways[way]!.yawAt(along) + turn });
  world.set(MoveInput, { x: 0, y: 1, sprint: true });
  run(20);
  world.set(MoveInput, { x: 0, y: 0, sprint: false });
  return player.get(Transform)!.position;
}

await test('the child can go down the beach to the pool, and stops at the water', async (t) => {
  const walk = await scene(t);
  const land = walk.world.get(Land) as WholeLand;
  const shore = finish(traceShore(land, soundWater(land)));
  for (const along of [89, 93, 97, 101]) {
    const [x, y, z] = leave(walk, along, Math.PI / 2);
    const away = Math.min(...shore.map(([a]) => Math.hypot(a[0] - x, a[2] - z)));
    assert.ok(away < 1.2, `${away} m from the water at ${along} m`);
    assert.ok(land.groundHeight(x, z) > land.pools[0]!.level - 0.05, `in the water at ${along} m`);
    assert.ok(Math.abs(y - land.groundHeight(x, z)) < 0.15, `off the ground at ${along} m`);
  }
});

await test('the child can go up to the fence along the pool, and not behind it', async (t) => {
  const walk = await scene(t);
  const { fences } = walk.world.get(Land)!;
  for (let along = 127; along <= 171; along += 11) {
    const [x, , z] = leave(walk, along, Math.PI / 2);
    let away = Infinity;
    for (const { points } of fences) {
      for (let i = 0; i < points.length - 1; i++) {
        const [[ax, , az], [bx, , bz]] = [points[i]!, points[i + 1]!];
        const [dx, dz] = [bx - ax, bz - az];
        const s = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
        away = Math.min(away, Math.hypot(x - ax - dx * s, z - az - dz * s));
      }
    }
    assert.ok(away > 0.1 && away < 0.4, `${away} m from the fence at ${along} m`);
  }
});

await test('left alone off the path the child looks around for a while, then finds the way back', async (t) => {
  const walk = await scene(t);
  const { world, run } = walk;
  // On the beach, and then among the trees on the other side
  for (const [along, turn] of [
    [93, Math.PI / 2],
    [101, Math.PI / 2],
    [138, -Math.PI / 2],
    [222, -Math.PI / 2],
  ] as const) {
    leave(walk, along, turn);
    assert.ok(world.get(Walk)!.isOff, `still on the path at ${along} m`);
    run(LINGER_DELAY / 1000 - 1);
    assert.ok(!world.has(Guidance), 'the child did not wait');
    let seconds = 0;
    while (world.get(Walk)!.across > 1.2 || world.get(Walk)!.isOff) {
      run(1);
      assert.ok(++seconds < 120, `lost on the way back to ${along} m`);
    }
  }
});

await test('the child can go out on the Long Meadow, and no further than there is ground for', async (t) => {
  const walk = await scene(t);
  const { world, player, run } = walk;
  const land = world.get(Land)!;
  const [x, , z] = leave(walk, PLACES.junction, -Math.PI / 2);
  const { across } = land.nearest(x, z, PLACES.junction);
  assert.ok(across > 25, `only ${across} m out`);
  const past = land.ways.map((way, n) => {
    const it = way.nearest(x, z);
    return it.across - limitAt(it.along, it.isLeft, n);
  });
  assert.ok(Math.min(...past) < 0.1, `${Math.min(...past)} m past where the ground is built for it`);
  assert.ok(Math.abs(player.get(Transform)!.position[1] - land.groundHeight(x, z)) < 0.15);
  let seconds = 0;
  while (world.get(Walk)!.across > 1.2) {
    run(1);
    assert.ok(++seconds < 240, 'lost on the way back from the meadow');
  }
});

await test('a key takes the walk over, and the child goes on alone after a rest', async (t) => {
  const { world, run } = await scene(t);
  run(4);
  assert.ok(world.has(Guidance));
  world.set(MoveInput, { y: -1 });
  run(0.1);
  assert.ok(!world.has(Guidance));
  world.set(MoveInput, { y: 0 });
  run(IDLE_DELAY / 1000 - 0.2);
  assert.ok(!world.has(Guidance));
  run(0.4);
  assert.ok(world.has(Guidance));
});

await test('a foot stays where it lands until it is lifted, and leaves its print there', async (t) => {
  const { world, player, run } = await scene(t);
  run(12);
  let steps = player.get(Gait)!.steps;
  let landed: number[] | undefined;
  let checked = 0;
  run(8, () => {
    const gait = player.get(Gait)!;
    const { soles } = player.get(Pose)!;
    if (gait.steps !== steps) {
      steps = gait.steps;
      landed = [...soles[steps % 2]!];
      const prints = world.query(Footprint).toArray();
      const newest = prints.map((print) => print.get(Footprint)!).sort((a, b) => a.age - b.age)[0]!;
      assert.ok(Math.hypot(newest.position[0] - landed[0]!, newest.position[2] - landed[2]!) < 1e-3);
      assert.equal(newest.isLeft, steps % 2 === 0);
      return;
    }
    if (!landed) return;
    const [x, , z] = soles[steps % 2]!;
    const slid = Math.hypot(x - landed[0]!, z - landed[2]!);
    assert.ok(slid < 0.035, `a foot slid ${slid} m`);
    checked++;
  });
  assert.ok(checked > 300);
});

await test('footprints wash out before there are too many to draw', async (t) => {
  const { world, run } = await scene(t);
  world.set(MoveInput, { y: 1, sprint: true });
  run(LIFETIME * 1.4);
  const count = world.query(Footprint).length;
  assert.ok(count > 20 && count <= MOST_FOOTPRINTS, `${count} footprints`);
});

await test('the rain washes the picture out at the end, and it begins again', async (t) => {
  const { world, run } = await scene(t);
  run(3);
  const { length } = world.get(Land)!;
  walkActions(world).goTo(length - REST - 4);
  paintingActions(world).showStage(3);
  let washed = false;
  let before = length;
  run(40, () => {
    const { along } = world.get(Walk)!;
    const { color, child } = world.get(Painting)!;
    if (along < before - 100) {
      washed = true;
      assert.ok(color < 0.01 && child < 0.01, 'the walk began again before the paper was white');
    }
    before = along;
  });
  assert.ok(washed);
  const eyes = world.queryFirst(View, IsActive)!.get(View)!.position;
  const [x, z] = world.get(Land)!.pointAt(world.get(Walk)!.along);
  assert.ok(Math.hypot(eyes[0] - x, eyes[2] - z) < 6);
});

await test('walking draws the lines, then the color, and paints the child last', async (t) => {
  const { world, run } = await scene(t);
  const seen: Record<'lines' | 'color' | 'child', number> = { lines: 0, color: 0, child: 0 };
  run(FIRST_IDLE_DELAY / 1000);
  const start = world.get(Painting)!;
  assert.ok(start.lines === 0 && start.color === 0 && start.child === 0);
  run(60, () => {
    const painting = world.get(Painting)!;
    for (const key of ['lines', 'color', 'child'] as const) {
      if (!seen[key] && painting[key] > 0.5) seen[key] = painting.walked;
    }
  });
  assert.ok(seen.lines < seen.color && seen.color < seen.child);
  assert.ok(world.get(Painting)!.child > 0.98);

  // Back on the white paper, for as long as it is held there
  paintingActions(world).showStage(0);
  paintingActions(world).hold(0);
  run(5);
  const { lines, color, child } = world.get(Painting)!;
  assert.ok(lines < 0.05 && color < 0.01 && child < 0.01);
});

await test('the paper is white for ten seconds with nobody steering, and not for much longer', async (t) => {
  const { world, run } = await scene(t);
  const painting = () => world.get(Painting)!;
  run(9);
  assert.ok(painting().color < 0.01, `${painting().color} of the color is there after 9 s`);
  assert.ok(painting().lines > 0.5, `only ${painting().lines} of the lines are there after 9 s`);
  run(2);
  assert.ok(painting().color > 0.02, 'there is no color after 11 s');
  run(12);
  assert.ok(painting().color > 0.97, 'the picture is not there after 23 s');
  run(6);
  assert.ok(painting().child > 0.97, 'the child is not painted after 29 s');
});

await test('the paper stays white until there are trees to paint, however far the child has gone', async (t) => {
  const { world, run } = await scene(t);
  paintingActions(world).hold(0);
  run(30);
  const { along } = world.get(Walk)!;
  const waiting = world.get(Painting)!;
  assert.ok(along > START + LINES[0] + 5, `the child has only gone ${along - START} m`);
  assert.ok(waiting.lines === 0 && waiting.color === 0);

  // It begins with the first lines then, and does not rush to catch up
  paintingActions(world).hold(Infinity);
  run(1);
  const { lines, color } = world.get(Painting)!;
  assert.ok(lines > 0.01 && lines < 0.35, `${lines} of the lines are there`);
  assert.equal(color, 0);
});
