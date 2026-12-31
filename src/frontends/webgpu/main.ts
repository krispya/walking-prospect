import wasm from 'tumble.js/tumble.wasm?url';
import { loadOpening, loadSurvey, loadWhole, type ReadAsset } from '../../land/load.ts';
import { paintingActions } from '../../painting/actions.ts';
import { Painting } from '../../painting/traits.ts';
import { createPhysics } from '../../physics/context.ts';
import {
  createLine,
  GoneError,
  LoadError,
  readAsset,
  readFile,
  tidyAssets,
} from '../../stream/assets.ts';
import { createBreather, finish, workInSpells } from '../../stream/breather.ts';
import { forget } from '../../stream/cache.ts';
import { walkActions } from '../../walk/actions.ts';
import { START, TRAIL } from '../../walk/config.ts';
import { Walk } from '../../walk/traits.ts';
import { fillWorld, openWorld } from '../../world.ts';
import { attachSound } from '../audio/attach.ts';
import { keepAwake } from '../awake.ts';
import { attachControls } from '../controls.ts';
import { showLoading } from '../loading.ts';
import { attachNote, createAgain } from '../note.ts';
import { createPacer } from '../pace.ts';
import { isRestarted, restart, settle, takeUpWalk } from '../restart.ts';
import { fillScreen } from '../screen.ts';
import { attachStages } from '../stages.ts';
import { holdStill } from '../still.ts';
import { createGovernor } from './governor.ts';
import { DeviceError, LOST } from './gpu.ts';
import { keepPlaying } from './hot.ts';
import { getStepCost, pickQuality } from './quality.ts';
import { createRenderer, destroyRenderer, type Sources } from './renderer.ts';
import { renderFrame } from './schedule.ts';
import { createStats } from './stats.ts';
import { FramePacer, ResolutionGovernor, WebGPURenderer } from './traits.ts';

const app = document.getElementById('app')!;
/** Where the walk was when the page had to load itself again. */
const from = takeUpWalk();

/** About how much there is to do before the walk can begin. Nearly all of it is shaders. */
const PIECES = 60;
/** How many times the device can say that something is wrong before anybody is told. */
const REFUSED = 100;

/** Whether the device is gone, which may come out a little after what fails for it. */
const isLost = ({ lost }: GPUDevice) =>
  Promise.race([
    lost.then(() => true),
    new Promise<false>((resolve) => setTimeout(() => resolve(false), 500)),
  ]);

async function start() {
  const canvas = document.createElement('canvas');
  // Safari shows it in black until there is something on it
  canvas.style.visibility = 'hidden';
  // Whatever was here goes, but for the spinner, which would start again if it was moved
  for (const old of app.querySelectorAll(':scope > :not(.loading)')) old.remove();
  app.prepend(canvas);
  // Before anything is sized by the canvas
  const leaveScreen = fillScreen();
  const letGo = holdStill();
  const loading = showLoading(app, PIECES);
  const { track } = loading;
  const params = new URLSearchParams(location.search);
  const quality = pickQuality();

  // Where the walk begins, the child and what holds them up. The rest is sent for when these are here.
  const survey = loadSurvey((name) => readAsset(`land/${name}`, { priority: 'high' }));
  const land = loadOpening((name) => readAsset(`land/${name}`), survey);
  const child = readAsset(`child/${quality.child}`);
  const engine = readFile(wasm);
  const line = createLine(Promise.all([land, child, engine]));
  const read: ReadAsset = (name) => line.read(`land/${name}`);
  const breathe = createBreather();
  const whole = loadWhole(read, land, breathe);
  const sources: Sources = { survey, land, whole, child, read, breathe };

  // The address can start the walk further along, as in ?at=98 for so many metres, or on the trail into
  // the woods, as in ?trail=20, where there is nothing to stand on yet. So can a walk that goes on.
  const trail = params.get('trail');
  const way = from?.way ?? (trail === null ? 0 : TRAIL.way);
  const at = from?.along ?? trail ?? params.get('at');
  const [renderer, physics, ground] = await Promise.all([
    track(createRenderer(canvas, sources, quality, undefined, track)),
    track(engine.then(createPhysics)),
    track(at === null ? land : whole),
  ]);
  const world = openWorld(physics, ground);
  if (at !== null) {
    finish(fillWorld(world, await whole));
    walkActions(world).goTo(Number(at), way);
  }

  // It can start the picture further along too, as in ?stage=3
  paintingActions(world).showStage(Number(params.get('stage') ?? 1) - 1);
  if (from) paintingActions(world).goTo(from.walked);
  const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  const filled = whole.then((land) => {
    if (at === null) return workInSpells(fillWorld(world, land), frame);
  });
  const note = attachNote(world, app, line.report);
  /** Where to go on from. Hardly begun, it had better begin again: that is there much sooner than the middle of it. */
  const whereabouts = () => {
    const { way, along } = world.get(Walk)!;
    const { walked } = world.get(Painting)!;
    return way > 0 || along > START + 5 ? { way, along, walked } : undefined;
  };
  void Promise.all([renderer.grown, filled]).then(
    () => {
      note.remove();
      settle();
      return tidyAssets(wasm);
    },
    async (error: Error) => {
      // Without a device it all begins again as it is
      if (await isLost(renderer.gpu.device)) return;
      console.error('The picture stays as it is.', error);
      doubt(error);
      // The app has changed since the page was opened, and a new page has the new one
      if (error instanceof GoneError && (await restart(whereabouts()))) return;
      note.fail(error);
    }
  );

  // When every frame is refused, the paper stays white and nothing else is said
  let refused = 0;
  renderer.gpu.device.addEventListener('uncapturederror', ({ error }) => {
    if (++refused === REFUSED) note.fail(error);
  });

  world.add(WebGPURenderer(renderer), FramePacer(createPacer()));
  const { steps, step } = renderer.quality;
  if (steps.length > 1) {
    // Trees on their way in keep the GPU busy with what is not the picture. On a first visit that
    // is for longer than any count of frames, so nothing is judged until they are all here.
    const governor = createGovernor(steps.map(getStepCost), step, Infinity);
    world.add(ResolutionGovernor(governor));
    void renderer.grown.then(
      () => governor.rest(120),
      () => {}
    );
  }

  const sound = attachSound(world, app);
  const awake = keepAwake();
  /** What a first tap starts: both are only allowed to begin inside one. */
  const engage = () => {
    sound.engage();
    awake.renew();
  };
  const live = {
    world,
    renderer,
    sources,
    sound,
    engage,
    /** Set when a frame throws during development, until the next save. */
    halted: false,
    detachControls: attachControls(world, canvas, engage),
    detachStages: attachStages(world),
  };

  // Frame times on screen, for a phone. Nothing is drawn over the view without asking.
  const stats = params.has('stats') ? createStats(world) : undefined;

  function drawNext(now: number) {
    const began = performance.now();
    try {
      if (!live.halted) renderFrame(world, now);
    } catch (error) {
      if (!import.meta.hot) throw error;
      // A broken system should report once and resume on the next save.
      console.error(error);
      live.halted = true;
    }
    stats?.(now, performance.now() - began);
    frameId = requestAnimationFrame(drawNext);
  }
  // One frame out of sight tells the upscaler how large the view is, and so what it has to compile. If it cannot,
  // the walk goes on without it.
  renderFrame(world, performance.now());
  if (renderer.upscaler) await track(renderer.upscaler.prepare()).catch(() => {});
  canvas.style.visibility = '';
  loading.remove();
  let frameId = requestAnimationFrame(drawNext);

  void renderer.gpu.device.lost.then(async () => {
    cancelAnimationFrame(frameId);
    if (await restart(whereabouts())) return;
    note.remove();
    live.detachControls();
    live.detachStages();
    live.sound.detach();
    awake.release();
    leaveScreen();
    letGo();
    destroyRenderer(renderer);
    world.destroy();
    showError(new Error(LOST));
  });
  return live;
}

export type App = Awaited<ReturnType<typeof start>>;

// With nothing to draw with, say why in place of the view
function showError(error: Error) {
  console.error(error);
  const message = document.createElement('p');
  message.textContent = error.message;
  app.replaceChildren(message, createAgain());
}

/** Keeps nothing for the next time that may have been to blame. A file that never came was not. */
function doubt(error: Error) {
  if (!(error instanceof DeviceError || error instanceof LoadError)) void forget();
}

/** Has another go if it is the device that failed or the app that has changed, or if this was one and it went no better. */
async function fail(error: Error) {
  doubt(error);
  const isPassing = error instanceof DeviceError || error instanceof GoneError || isRestarted();
  if (isPassing && (await restart(from))) return;
  showError(error);
}

if (import.meta.hot) {
  import.meta.hot.accept();
  void keepPlaying(import.meta.hot, start).catch(fail);
} else {
  void start().catch(fail);
}
