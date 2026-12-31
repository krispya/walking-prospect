import { PARTS } from '../../../body/traits.ts';
import { BELOW, type Survey } from '../../../land/load.ts';
import { EVERYTHING, RUNNING } from '../../../painting/config.ts';
import { RAINED } from '../frame.ts';
import { faceAround, LEAST_MASS_DABS, LONE, MASS_DABS } from '../crowns.ts';
import {
  CLUMP,
  CORNER_BITS,
  FAR_SHADE_SHARE,
  LAST_BLADE,
  bankSight,
  LEAST_LEAF_DABS,
  SHOOT_SIGHT,
  STEM,
  stemSight,
  SHOOTS,
  twigSight,
} from '../detail.ts';
import { CUTS, SPRIGS, writeFoliage } from '../foliage.ts';
import { kindConstants } from '../meshes/builder.ts';
import { mossLayers } from '../meshes/creek.ts';
import { DROPS, RING_SIDE, RING_SIGHT, RING_SQUARE } from '../meshes/rings.ts';
import { SWELLING } from '../boughs.ts';
import { TWIG_BOW, TWIG_PIECES } from '../twigs.ts';
import { GIRTH_BITS, LIMB_PIECES, LIMB_SIDES } from '../meshes/plants.ts';
import { LEVELS, SHORE_SIDES } from '../meshes/shore.ts';
import { WIRE_HIGH } from '../meshes/structures.ts';
import { BURST_SIDE } from '../pipelines.ts';
import { FULL, type Lawn, type Quality } from '../quality.ts';
import { TUFTS } from '../sprigs.ts';
import { CLOSE, CLOSE_VIEW } from '../sun.ts';
import { BUSH_STEMS } from '../twigs.ts';
import { findReach } from '../water/bed.ts';
import beams from './beams.wgsl?raw';
import bounce from './bounce.wgsl?raw';
import childParts from './child.wgsl?raw';
import common from './common.wgsl?raw';
import creek from './creek.wgsl?raw';
import drops from './drops.wgsl?raw';
import fade from './fade.wgsl?raw';
import flow from './flow.wgsl?raw';
import froth from './froth.wgsl?raw';
import glow from './glow.wgsl?raw';
import land from './land.wgsl?raw';
import light from './light.wgsl?raw';
import mirrorPass from './mirror.wgsl?raw';
import nooksPass from './nooks.wgsl?raw';
import paintPass from './paint.wgsl?raw';
import plants from './plants.wgsl?raw';
import post from './post.wgsl?raw';
import pressPass from './press.wgsl?raw';
import rainPass from './rain.wgsl?raw';
import shore from './shore.wgsl?raw';
import sky from './sky.wgsl?raw';
import soil from './soil.wgsl?raw';
import solid from './solid.wgsl?raw';
import sprig from './sprig.wgsl?raw';
import strokesPass from './strokes.wgsl?raw';
import water from './water.wgsl?raw';
import wire from './wire.wgsl?raw';

export type Shaders = ReturnType<typeof writeShaders>;

const writeLawn = ({ cell, inner, full, fades, reach, thins = 1e6 }: Lawn) =>
  `Lawn(${[cell, inner, full, fades, reach, thins].map((v) => v.toFixed(2)).join(', ')})`;

/** Tells the shaders all that is known about the land and the tier before they are compiled. */
export function writeShaders(
  { area, creek: course, decks, pools }: Survey,
  {
    samples,
    shadeSize,
    leaves,
    shadeLeaves,
    loneLeaves,
    leafage,
    blades,
    tile,
    isLight,
    sparse,
    coarse,
    stream,
    lawns,
  }: Quality,
  /** The radius of a limb too thin to leave a mark on each of the shadow maps. */
  twigs: readonly number[]
) {
  const { width, points } = decks[0]!;
  // It arches, and how far shows halfway along
  const [start, middle, end] = [0, (points.length - 1) / 2, points.length - 1].map((i) => points[i]!);
  const reach = findReach({ creek: course });
  const rise = middle![1] - (start![1] + end![1]) / 2;
  const vector = (values: number[]) =>
    `vec${values.length}f(${values.map((v) => v.toFixed(3)).join(', ')})`;
  const shared = [
    `const PARTS: u32 = ${PARTS.length}u;`,
    `const EVERYTHING: f32 = ${EVERYTHING}.0;`,
    `const RUNNING: f32 = ${RUNNING};`,
    `const RAINED: u32 = ${RAINED}u;`,
    `const CLOSE_VIEW: u32 = ${CLOSE_VIEW}u;`,
    `const CLOSE_WIDE: f32 = ${(CLOSE.across * 2).toFixed(2)};`,
    `const BELOW: f32 = ${BELOW}.0;`,
    `const LEVELS: f32 = ${LEVELS}.0;`,
    `const AREA = ${vector([area.west, area.north, area.columns - 1, area.rows - 1])};`,
    `const DECK_A = ${vector(start!)};`,
    `const DECK_B = ${vector(end!)};`,
    `const DECK_RISE: f32 = ${rise.toFixed(3)};`,
    `const DECK_HALF: f32 = ${(width / 2).toFixed(3)};`,
    `const FLOW = ${vector([reach.west, reach.north, reach.wide, reach.deep])};`,
    `const FINE: f32 = ${stream.fine}.0;`,
    `const COLUMNS: i32 = ${reach.wide * stream.fine};`,
    `const ROWS: i32 = ${reach.deep * stream.fine};`,
    `const POOL: f32 = ${pools[0]!.level.toFixed(3)};`,
    common,
  ].join('\n');
  const scene = [
    // Safari refuses a pipeline that sets an override its own shader never reads, so what is the
    // same for the whole scene is a constant
    `const BANK_SIGHT: f32 = ${bankSight(sparse, coarse).toFixed(1)};`,
    `const MOSS_LAYERS: f32 = ${mossLayers(isLight)};`,
    `const SHORE_SIDES: f32 = ${SHORE_SIDES};`,
    `const SAMPLES: u32 = ${samples}u;`,
    `const LEAF_READS: i32 = ${isLight ? 1 : 4};`,
    `const SHADE_SIZE: f32 = ${shadeSize}.0;`,
    `const LEAVES: u32 = ${leaves}u;`,
    `const LONE_LEAVES: u32 = ${loneLeaves}u;`,
    `const LEAFAGE = vec2f(${leafage}, ${FULL.leafage});`,
    `const LONE: u32 = ${LONE}u;`,
    `const GIRTH_BITS: u32 = ${GIRTH_BITS}u;`,
    `const BLADES: u32 = ${blades}u;`,
    `const TILE: u32 = ${tile}u;`,
    `const CORNER_BITS: u32 = ${CORNER_BITS}u;`,
    `const LAWNS = array<Lawn, ${lawns.length}>(${lawns.map(writeLawn).join(', ')});`,
    `const LAST_BLADE: f32 = ${LAST_BLADE};`,
    `const BLOCK: u32 = ${area.block}u;`,
    `const TWIGS = ${vector([0, ...twigs])};`,
    `const LIMB_SIDES: u32 = ${LIMB_SIDES}u;`,
    `const LIMB_PIECES: u32 = ${LIMB_PIECES}u;`,
    `const SWELLING: u32 = ${SWELLING}u;`,
    `const TWIG_PIECES: u32 = ${TWIG_PIECES}u;`,
    `const TWIG_BOW: f32 = ${TWIG_BOW};`,
    `const SHADE_LEAVES: u32 = ${shadeLeaves}u;`,
    `const SHOOTS: u32 = ${SHOOTS}u;`,
    `const SHOOT_SIGHT: f32 = ${SHOOT_SIGHT};`,
    `const CLUMP: f32 = ${CLUMP};`,
    `const TWIG_SIGHT: f32 = ${twigSight(sparse).toFixed(1)};`,
    `const STEM_SIGHT: f32 = ${stemSight(sparse).toFixed(1)};`,
    `const STEM: f32 = ${STEM};`,
    `const BUSH_STEMS = vec2u(${BUSH_STEMS.map((girth) => `${girth}u`).join(', ')});`,
    `const LEAST_LEAF_DABS: f32 = ${LEAST_LEAF_DABS}.0;`,
    `const FAR_SHADE_SHARE: f32 = ${FAR_SHADE_SHARE};`,
    `const MASS_DABS: u32 = ${MASS_DABS}u;`,
    `const LEAST_MASS_DABS: u32 = ${LEAST_MASS_DABS}u;`,
    `const SPRIGS = ${SPRIGS}u;`,
    // The clumps of grass come after all the leaves and flowers
    `const FIRST_TUFT = ${CUTS.length}u;`,
    `const TUFTS = ${TUFTS}u;`,
    `const DAB_WAYS = array<vec3f, MASS_DABS>(${faceAround().map(vector).join(', ')});`,
  ].join('\n');
  const foliage = writeFoliage();
  return {
    scene: [
      shared,
      kindConstants,
      scene,
      light,
      solid,
      fade,
      creek,
      shore,
      land,
      water,
      plants,
      foliage,
      childParts,
      soil,
      sky,
    ].join('\n'),
    mirror: [
      shared,
      `const STEPS = ${isLight ? 17 : 30};`,
      `const STRIDE = ${isLight ? 1.42 : 1.23};`,
      mirrorPass,
    ].join('\n'),
    nooks: [shared, nooksPass].join('\n'),
    strokes: [shared, strokesPass].join('\n'),
    glow,
    flow: [shared, flow].join('\n'),
    froth: [shared, froth].join('\n'),
    drops: [shared, drops].join('\n'),
    press: [shared, sprig, pressPass].join('\n'),
    beams: [shared, beams].join('\n'),
    paint: [
      shared,
      // Samples along each side of a dab, and how much of the pencil shows through the dry paint
      `const DABS = ${isLight ? 2 : 3};`,
      `const PENCIL_LEFT = ${isLight ? '0.0' : '0.1'};`,
      // Half a step of the colors that it is kept in
      `const GRAIN: f32 = ${isLight ? '0.00049' : '0.0'};`,
      paintPass,
    ].join('\n'),
    rain: [
      shared,
      `const BURST_SIDE: u32 = ${BURST_SIDE}u;`,
      `const DROPS: u32 = ${DROPS}u;`,
      `const MANY_PONDS = ${pools.length};`,
      `const PONDS = array<f32, ${pools.length}>(${pools.map(({ level }) => level.toFixed(3)).join(', ')});`,
      `const RING_SIGHT: f32 = ${RING_SIGHT}.0;`,
      `const RING_SIDE: u32 = ${RING_SIDE}u;`,
      `const RING_SQUARE: f32 = ${RING_SQUARE.toFixed(4)};`,
      `const WIRE_HIGH: f32 = ${WIRE_HIGH.toFixed(3)};`,
      rainPass,
      solid,
      wire,
    ].join('\n'),
    post,
    bounce,
  };
}
