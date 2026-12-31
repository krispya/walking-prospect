import type { Track } from '../loading.ts';
import { VERTEX_LAYOUT, type Gpu } from './gpu.ts';
import { CREEK_LAYOUT } from './meshes/reaches.ts';
import { CHILD_LAYOUT } from './meshes/child.ts';
import { LEAF_LAYOUT, LIMB_LAYOUT, TILE_LAYOUT } from './meshes/plants.ts';
import type { Quality } from './quality.ts';
import type { Shaders } from './shaders/index.ts';
import { STROKE_LAYOUT } from './strokes.ts';
import { CLOSE_VIEW, SHADES } from './sun.ts';
import { SOIL_FORMAT } from './soil.ts';
import { DROP_LAYOUT, SHEET_LAYOUT } from './water/flow.ts';

export const HDR_FORMAT: GPUTextureFormat = 'rgba16float';
export const VELOCITY_FORMAT: GPUTextureFormat = 'rg16float';
export const GLOSS_FORMAT: GPUTextureFormat = 'rg8unorm';
/**
 * The finished colors are what a screen shows, so eight bits of each are enough where there is not
 * much memory to spare.
 */
export const getPictureFormat = (isLight: boolean): GPUTextureFormat =>
  isLight ? 'rgba8unorm-srgb' : HDR_FORMAT;
/** The same once they are painted, with a little to spare for the upscaler to work from. */
export const getPaintedFormat = (isLight: boolean): GPUTextureFormat =>
  isLight ? 'rgb10a2unorm' : HDR_FORMAT;
/** What the upscaler is told to take from this frame alone. */
export const QUICK_FORMAT: GPUTextureFormat = 'r8unorm';
/** How dark it is in the nooks. */
export const NOOKS_FORMAT: GPUTextureFormat = 'r8unorm';
export const DEPTH_FORMAT: GPUTextureFormat = 'depth24plus';

/** x, y, z and yaw of a footprint, then its age and side, and two to spare. */
export const PRINT_FLOATS = 8;
/** Squares of ground to a side in which drops are seen to burst. */
export const BURST_SIDE = 92;

/** Whatever has the same shape in the picture and in the sun's shadow maps. */
export const SOLIDS = ['child', 'land', 'leaf', 'mass', 'limb'] as const;
export type Solid = (typeof SOLIDS)[number];
/** All of them but the child, who is on the paper first, and has a shadow map to themselves. */
const STANDING = SOLIDS.filter((name) => name !== 'child');

/**
 * What paints each of them, where it is not one of its own. All that grows has one for what is solid and one for what
 * has holes in it, for the light on it to be compiled twice and not once for each.
 */
const FRAGMENTS: Partial<Record<Solid, string>> = { leaf: 'cut', mass: 'cut', limb: 'plant' };

/** What of the picture may be between the eye and the child, and is seen through where it is. */
const NEAR = ['land', 'limb', 'twig'] as const;

const LAYOUTS: Record<Solid, GPUVertexBufferLayout[]> = {
  child: [CHILD_LAYOUT],
  land: [VERTEX_LAYOUT],
  leaf: [LEAF_LAYOUT],
  mass: [LEAF_LAYOUT],
  limb: [LIMB_LAYOUT],
};

export type Layouts = ReturnType<typeof createLayouts>;

export function createLayouts(device: GPUDevice) {
  const { VERTEX, FRAGMENT } = GPUShaderStage;
  const map = (binding: number, sampleType: GPUTextureSampleType = 'float') => ({
    binding,
    visibility: VERTEX | FRAGMENT,
    texture: { sampleType },
  });
  const pictures = (count: number): GPUBindGroupLayoutEntry[] =>
    Array.from({ length: count }, (_, binding) => ({ binding, visibility: FRAGMENT, texture: {} }));
  return {
    /** The frame uniform and the maps of the land, which every pass reads. */
    frame: device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: VERTEX | FRAGMENT, buffer: { type: 'uniform' } },
        map(1, 'unfilterable-float'),
        map(2),
        map(3),
        map(4),
        map(5),
        map(6),
        { binding: 7, visibility: VERTEX | FRAGMENT, sampler: {} },
        map(8, 'unfilterable-float'),
      ],
    }),
    /** The scene without the water in it, for that to show it through. */
    water: device.createBindGroupLayout({ entries: pictures(2) }),
    shades: device.createBindGroupLayout({
      entries: [
        {
          binding: 0,
          visibility: FRAGMENT,
          texture: { sampleType: 'depth', viewDimension: '2d-array' },
        },
        { binding: 1, visibility: FRAGMENT, sampler: { type: 'comparison' } },
        { binding: 2, visibility: FRAGMENT, texture: {} },
        { binding: 3, visibility: FRAGMENT, texture: { viewDimension: '2d-array' } },
        { binding: 4, visibility: FRAGMENT, texture: {} },
      ],
    }),
    /** The sun's view of a part of the land, while the light off the ground is worked out. */
    soil: device.createBindGroupLayout({
      entries: [
        {
          binding: 0,
          visibility: FRAGMENT,
          texture: { sampleType: 'depth', viewDimension: '2d-array' },
        },
        { binding: 1, visibility: FRAGMENT, sampler: { type: 'comparison' } },
      ],
    }),
    /** What the child sees on every side. */
    sides: device.createBindGroupLayout({
      entries: [{ binding: 0, visibility: FRAGMENT, texture: { viewDimension: '2d-array' } }],
    }),
    nooks: device.createBindGroupLayout({ entries: pictures(1) }),
    /** Pictures and a way to read between their pixels, for the mirror and the paint. */
    mirror: device.createBindGroupLayout({
      entries: [...pictures(4), { binding: 4, visibility: FRAGMENT, sampler: {} }],
    }),
    paint: device.createBindGroupLayout({
      entries: [...pictures(5), { binding: 5, visibility: FRAGMENT, sampler: {} }],
    }),
    /** The brush strokes look at the picture to know what color to be. */
    strokes: device.createBindGroupLayout({
      entries: [map(0), map(1), { binding: 2, visibility: VERTEX | FRAGMENT, sampler: {} }],
    }),
    rain: device.createBindGroupLayout({ entries: pictures(3) }),
    glow: device.createBindGroupLayout({
      entries: [...pictures(1), { binding: 1, visibility: FRAGMENT, sampler: {} }],
    }),
  };
}

export type Pipelines = Awaited<ReturnType<typeof createPipelines>>;

/**
 * Asks the device for one thing to compile at a time, and for the next once it answers again. Chrome compiles off
 * to the side and answers at once. Safari does it in line with whatever else it is asked for, and answers nothing
 * until it is done. With fifty of them in a row a phone can take longer than Safari waits for an answer, which is a
 * quarter of a minute, and then the page is left with nothing.
 */
export function createTurns(
  device: Pick<GPUDevice, 'pushErrorScope' | 'popErrorScope'>,
  track: Track = (work) => work
) {
  let turn: Promise<unknown> = Promise.resolve();
  /** Anything that is answered will do. This one waits for nothing that is being drawn. */
  const answer = () => {
    device.pushErrorScope('validation');
    return device.popErrorScope();
  };
  return <T>(compile: () => Promise<T>): Promise<T> => {
    // In a box, or this would wait until it is compiled
    const asked = turn.then(() => ({ made: compile() }));
    turn = asked.then(answer).catch(() => {});
    return track(asked.then(({ made }) => made));
  };
}

/**
 * Compiles all there is to draw with. Nobody walks until it is done: in Safari every frame would have to wait for
 * the next of these, and the child would only stumble along.
 */
export async function createPipelines(
  { device, format }: Gpu,
  layouts: Layouts,
  { samples, isLight, upscaling, steps, lawns }: Quality,
  shaders: Shaders,
  track?: Track
) {
  const inTurn = createTurns(device, track);
  const drawWith = (made: GPURenderPipelineDescriptor) =>
    inTurn(() => device.createRenderPipelineAsync(made));
  const computeWith = (made: GPUComputePipelineDescriptor) =>
    inTurn(() => device.createComputePipelineAsync(made));
  const compile = (label: string, code: string) => device.createShaderModule({ label, code });
  const sceneModule = compile('Scene', shaders.scene);
  const mirrorModule = compile('Mirror', shaders.mirror);
  const paintModule = compile('Paint', shaders.paint);
  const rainModule = compile('Rain', shaders.rain);
  const postModule = compile('Post', shaders.post);
  const layout = (...bindGroupLayouts: GPUBindGroupLayout[]) =>
    device.createPipelineLayout({ bindGroupLayouts });

  // Only the temporal upscaler asks how far each pixel moved
  const movement = steps.length && upscaling === 'temporal' ? { format: VELOCITY_FORMAT } : null;
  const sceneLayout = layout(layouts.frame, layouts.shades);
  const waterLayout = layout(layouts.frame, layouts.shades, layouts.water);
  const drawScene = (
    name: string,
    buffers: GPUVertexBufferLayout[],
    options: {
      fragment?: string;
      constants?: Record<string, number>;
      targets?: (GPUColorTargetState | null)[];
      depth?: Partial<GPUDepthStencilState>;
      topology?: GPUPrimitiveTopology;
      /** Whether it goes in with the water, over a finished picture of the rest. */
      isWet?: boolean;
    } = {}
  ) =>
    drawWith({
      label: name,
      layout: options.isWet ? waterLayout : sceneLayout,
      vertex: {
        module: sceneModule,
        entryPoint: `${name}Vertex`,
        buffers,
        constants: options.constants,
      },
      fragment: {
        module: sceneModule,
        entryPoint: `${options.fragment ?? name}Fragment`,
        targets: options.targets ?? [
          { format: HDR_FORMAT },
          { format: HDR_FORMAT },
          movement,
          { format: GLOSS_FORMAT },
        ],
      },
      primitive: { topology: options.topology ?? 'triangle-list' },
      depthStencil: {
        format: DEPTH_FORMAT,
        depthWriteEnabled: true,
        depthCompare: 'less',
        ...options.depth,
      },
      multisample: { count: options.isWet ? 1 : samples },
    });

  const drawShade = (name: Solid, view: number) =>
    drawWith({
      label: `${name} shade ${view}`,
      layout: layout(layouts.frame),
      vertex: {
        module: sceneModule,
        entryPoint: `${name}Vertex`,
        buffers: LAYOUTS[name],
        // What grows is told as it is drawn
        constants: name === 'land' || name === 'child' ? { VIEW: view + 1 } : undefined,
      },
      // The rest are as solid as their triangles. Leaves near the child are cut out of theirs.
      fragment:
        name === 'leaf' && view === 0
          ? { module: sceneModule, entryPoint: 'leafShadeFragment', targets: [] }
          : undefined,
      depthStencil: { format: DEPTH_FORMAT, depthWriteEnabled: true, depthCompare: 'less' },
    });

  const add: GPUBlendComponent = { srcFactor: 'one', dstFactor: 'one', operation: 'add' };
  const drawPrints = () =>
    drawScene(
      'print',
      [
        {
          arrayStride: PRINT_FLOATS * 4,
          stepMode: 'instance',
          attributes: [
            { shaderLocation: 0, offset: 0, format: 'float32x4' },
            { shaderLocation: 1, offset: 16, format: 'float32x2' },
          ],
        },
      ],
      {
        // A print only wets what is there. The ground keeps its color and its place.
        targets: [
          { format: HDR_FORMAT, blend: { color: add, alpha: add }, writeMask: GPUColorWrite.ALPHA },
          { format: HDR_FORMAT, writeMask: 0 },
          movement && { ...movement, writeMask: 0 },
          { format: GLOSS_FORMAT, writeMask: 0 },
        ],
        depth: { depthWriteEnabled: false, depthBias: -40, depthBiasSlopeScale: -2 },
        topology: 'triangle-strip',
      }
    );

  const drawScreen = (
    label: string,
    module: GPUShaderModule,
    [vertex, fragment]: [string, string],
    pipelineLayout: GPUPipelineLayout | 'auto',
    targets: GPUColorTargetState | GPUColorTargetState[],
    constants?: Record<string, number>
  ) =>
    drawWith({
      label,
      layout: pipelineLayout,
      vertex: { module, entryPoint: vertex },
      fragment: { module, entryPoint: fragment, targets: [targets].flat(), constants },
    });

  const over: GPUBlendComponent = {
    srcFactor: 'src-alpha',
    dstFactor: 'one-minus-src-alpha',
    operation: 'add',
  };
  /** So much of it as the pass says. */
  const share: GPUBlendComponent = {
    srcFactor: 'constant',
    dstFactor: 'one-minus-constant',
    operation: 'add',
  };
  /** The same for a color that has been scaled by its cover already. */
  const onTop: GPUBlendComponent = { ...over, srcFactor: 'one' };
  const drawRain = (
    name: string,
    options: {
      buffers?: GPUVertexBufferLayout[];
      fragment?: string;
      topology?: GPUPrimitiveTopology;
    } = {}
  ) =>
    drawWith({
      label: name,
      layout: layout(layouts.frame, layouts.rain),
      vertex: { module: rainModule, entryPoint: `${name}Vertex`, buffers: options.buffers },
      fragment: {
        module: rainModule,
        entryPoint: `${options.fragment ?? 'drop'}Fragment`,
        targets: [{ format, blend: { color: over, alpha: over } }],
      },
      primitive: { topology: options.topology ?? 'triangle-strip' },
    });

  /** What it takes to draw the child in the rain on white paper, */
  const compileForPaper = async () => {
    const [child, ground, sky, print, mirror, paint, rain, present] = await Promise.all([
      drawScene('child', LAYOUTS.child),
      drawScene('ground', [], { fragment: 'land' }),
      drawScene('sky', [], { depth: { depthWriteEnabled: false, depthCompare: 'less-equal' } }),
      drawPrints(),
      drawScreen(
        'Mirror',
        mirrorModule,
        ['mirrorVertex', 'mirrorFragment'],
        layout(layouts.frame, layouts.mirror),
        [{ format: HDR_FORMAT }, { format: getPictureFormat(isLight) }]
      ),
      drawScreen(
        'Paint',
        paintModule,
        ['paintVertex', 'paintFragment'],
        layout(layouts.frame, layouts.paint),
        [{ format: getPaintedFormat(isLight) }, ...(movement ? [{ format: QUICK_FORMAT }] : [])]
      ),
      Promise.all(['burst', 'spray', 'fall'].map((name) => drawRain(name))),
      drawScreen('Present', postModule, ['vs', 'fsPresent'], 'auto', { format }),
    ]);
    const [burst, spray, fall] = rain as [GPURenderPipeline, GPURenderPipeline, GPURenderPipeline];
    return { child, ground, sky, print, mirror, paint, burst, spray, fall, present };
  };

  /** and the rest. */
  const compileForLand = async () => {
    const nooksModule = compile('Nooks', shaders.nooks);
    const strokesModule = compile('Strokes', shaders.strokes);
    const glowModule = compile('Glow', shaders.glow);
    const beamsModule = compile('Beams', shaders.beams);
    const bounceModule = compile('Bounce', shaders.bounce);
    const [
      solids,
      shades,
      childShade,
      grass,
      twig,
      near,
      leafDab,
      massDab,
      water,
      creekRing,
      poolRing,
      moss,
      shore,
      wire,
      nooks,
      brighten,
      shrink,
      grow,
      beams,
      strokes,
      bounce,
      soil,
      spread,
      press,
      flowing,
    ] = await Promise.all([
      Promise.all(
        STANDING.map((name) =>
          drawScene(name, LAYOUTS[name], {
            fragment: FRAGMENTS[name],
          })
        )
      ),
      Promise.all(
        SHADES.map((_, view) => Promise.all(STANDING.map((name) => drawShade(name, view))))
      ),
      drawShade('child', CLOSE_VIEW),
      Promise.all(
        [false, true].map(async (isCards) =>
          lawns.some((lawn) => !!lawn.isCards === isCards)
            ? drawScene(isCards ? 'swath' : 'grass', [TILE_LAYOUT], {
                fragment: isCards ? 'cut' : 'plant',
              })
            : undefined
        )
      ),
      drawScene('twig', [LEAF_LAYOUT], { fragment: 'plant' }),
      Promise.all([
        drawScene('land', LAYOUTS.land, { fragment: 'nearLand' }),
        drawScene('limb', LAYOUTS.limb, { fragment: 'cut' }),
        drawScene('twig', [LEAF_LAYOUT], { fragment: 'cut' }),
      ]),
      drawScene('leaf', [LEAF_LAYOUT], { fragment: 'plant' }),
      drawScene('mass', [LEAF_LAYOUT], { fragment: 'plant' }),
      Promise.all([
        drawScene('stream', [SHEET_LAYOUT], { isWet: true }),
        drawScene('pond', [VERTEX_LAYOUT], { isWet: true }),
        drawScene('drops', [DROP_LAYOUT], {
          isWet: true,
          topology: 'triangle-strip',
          targets: [
            {
              format: HDR_FORMAT,
              blend: { color: over, alpha: over },
              writeMask: GPUColorWrite.RED | GPUColorWrite.GREEN | GPUColorWrite.BLUE,
            },
            { format: HDR_FORMAT, writeMask: 0 },
            movement && { ...movement, writeMask: 0 },
            {
              format: GLOSS_FORMAT,
              blend: { color: { srcFactor: 'zero', dstFactor: 'one-minus-src' }, alpha: {} },
              writeMask: GPUColorWrite.RED,
            },
          ],
          depth: { depthWriteEnabled: false },
        }),
      ]),
      drawRain('creekRing', {
        buffers: [CREEK_LAYOUT],
        fragment: 'ring',
        topology: 'triangle-list',
      }),
      drawRain('poolRing', { fragment: 'ring' }),
      drawScene('moss', [VERTEX_LAYOUT]),
      drawScene('shore', [CREEK_LAYOUT]),
      drawScene('wire', [VERTEX_LAYOUT], {
        isWet: true,
        // It only darkens what is seen through it, which keeps its place and its shine
        targets: [
          {
            format: HDR_FORMAT,
            blend: { color: over, alpha: over },
            writeMask: GPUColorWrite.RED | GPUColorWrite.GREEN | GPUColorWrite.BLUE,
          },
          { format: HDR_FORMAT, writeMask: 0 },
          movement && { ...movement, writeMask: 0 },
          { format: GLOSS_FORMAT, writeMask: 0 },
        ],
        depth: { depthWriteEnabled: false },
      }),
      drawScreen(
        'Nooks',
        nooksModule,
        ['nooksVertex', 'nooksFragment'],
        layout(layouts.frame, layouts.nooks),
        { format: NOOKS_FORMAT }
      ),
      drawScreen(
        'Brighten',
        glowModule,
        ['glowVertex', 'shrinkFragment'],
        layout(layouts.glow),
        { format: HDR_FORMAT },
        { FIRST: 1 }
      ),
      drawScreen('Shrink', glowModule, ['glowVertex', 'shrinkFragment'], layout(layouts.glow), {
        format: HDR_FORMAT,
      }),
      drawScreen('Grow', glowModule, ['glowVertex', 'growFragment'], layout(layouts.glow), {
        format: HDR_FORMAT,
        blend: { color: add, alpha: add },
      }),
      drawScreen(
        'Beams',
        beamsModule,
        ['beamsVertex', 'beamsFragment'],
        layout(layouts.frame, layouts.glow),
        { format: HDR_FORMAT, blend: { color: add, alpha: add } }
      ),
      drawWith({
        label: 'Strokes',
        layout: layout(layouts.frame, layouts.strokes),
        vertex: { module: strokesModule, entryPoint: 'strokeVertex', buffers: [STROKE_LAYOUT] },
        fragment: {
          module: strokesModule,
          entryPoint: 'strokeFragment',
          targets: [{ format: getPictureFormat(isLight), blend: { color: onTop, alpha: onTop } }],
        },
        // Half of them are on the far side of the child
        primitive: { cullMode: 'back' },
      }),
      // How much of what is new goes in is set when it is drawn
      drawScreen('Bounce', bounceModule, ['bounceVertex', 'bounceFragment'], layout(layouts.sides), {
        format: HDR_FORMAT,
        blend: { color: share, alpha: share },
      }),
      drawScreen(
        'Soil',
        sceneModule,
        ['soilVertex', 'soilFragment'],
        layout(layouts.frame, layouts.soil),
        { format: SOIL_FORMAT }
      ),
      drawScreen('Spread', glowModule, ['glowVertex', 'spreadFragment'], layout(layouts.glow), {
        format: SOIL_FORMAT,
      }),
      computeWith({
        label: 'Press',
        layout: 'auto',
        compute: { module: compile('Press', shaders.press), entryPoint: 'press' },
      }),
      Promise.all(
        (
          [
            ['Flow', shaders.flow, 'advance'],
            ['Froth', shaders.froth, 'froth'],
            ['Drops', shaders.drops, 'scatter'],
          ] as const
        ).map(([label, code, entryPoint]) =>
          computeWith({
            label,
            layout: 'auto',
            compute: { module: compile(label, code), entryPoint },
          })
        )
      ),
    ]);
    return {
      solids: byName(STANDING, solids),
      shades: shades.map((list) => byName(STANDING, list)),
      childShade,
      grass: { blades: grass[0], cards: grass[1] },
      twig,
      near: byName(NEAR, near),
      dabs: { leaf: leafDab, mass: massDab },
      stream: water[0]!,
      pond: water[1]!,
      drops: water[2]!,
      flow: flowing[0]!,
      froth: flowing[1]!,
      scatter: flowing[2]!,
      rings: { creek: creekRing, pools: poolRing },
      moss,
      shore,
      wire,
      nooks,
      brighten,
      shrink,
      grow,
      beams,
      strokes,
      bounce,
      soil,
      spread,
      press,
    };
  };

  const [onPaper, onLand] = await Promise.all([compileForPaper(), compileForLand()]);
  return { ...onPaper, ...onLand };
}

function byName<T extends string>(names: readonly T[], list: GPURenderPipeline[]) {
  return Object.fromEntries(names.map((name, i) => [name, list[i]!])) as Record<T, GPURenderPipeline>;
}
