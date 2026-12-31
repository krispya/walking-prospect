import type { UpscalerCore } from '../../../vendor/upscaler/index.ts';
import {
  DEPTH_FORMAT,
  getPaintedFormat,
  getPictureFormat,
  GLOSS_FORMAT,
  HDR_FORMAT,
  NOOKS_FORMAT,
  QUICK_FORMAT,
  VELOCITY_FORMAT,
} from './pipelines.ts';
import { getRenderSize } from './quality.ts';
import type { RendererContext } from './renderer.ts';

/** How many times the bright parts are halved on their way to a glow. */
const GLOW_STEPS = 6;

export type Targets = ReturnType<typeof createTargets>;

/** What the frame is drawn into, at the size of the canvas and of the scene. */
export function createTargets(renderer: RendererContext, width: number, height: number) {
  const { gpu, pool, pipelines, layouts, samplers, quality, samples } = renderer;
  const upscaler: UpscalerCore | undefined = renderer.upscaler;
  const { device } = gpu;
  const ratio = quality.steps[renderer.step] ?? 1;
  const [renderWidth, renderHeight] =
    ratio > 1 ? getRenderSize(width, height, ratio) : [width, height];
  const isTemporal = quality.steps.length > 0 && quality.upscaling === 'temporal';
  const attachment = GPUTextureUsage.RENDER_ATTACHMENT;
  const textures: GPUTexture[] = [];
  const { COPY_SRC, COPY_DST, TEXTURE_BINDING } = GPUTextureUsage;
  const texture = (label: string, format: GPUTextureFormat, sampleCount = 1, more = 0) => {
    const usage = more | (sampleCount > 1 ? attachment : attachment | TEXTURE_BINDING);
    const size = [renderWidth, renderHeight];
    const created = pool.texture({ label, size, format, sampleCount, usage });
    textures.push(created);
    return created;
  };

  const color = texture('Color', HDR_FORMAT, 1, COPY_SRC);
  const surface = texture('Surface', HDR_FORMAT, 1, COPY_SRC);
  // The scene before there is any water in it
  const behind = texture('Behind', HDR_FORMAT, 1, COPY_DST);
  const beneath = texture('Beneath', HDR_FORMAT, 1, COPY_DST);
  const velocity = isTemporal ? texture('Velocity', VELOCITY_FORMAT) : undefined;
  const gloss = texture('Gloss', GLOSS_FORMAT);
  const lit = texture('Lit', HDR_FORMAT);
  const { isLight } = quality;
  const picture = texture('Picture', getPictureFormat(isLight));
  const strokes = texture('Strokes', getPictureFormat(isLight));
  const painted = texture('Painted', getPaintedFormat(isLight));
  const quick = isTemporal ? texture('Quick', QUICK_FORMAT) : undefined;
  const depth = texture('Depth', DEPTH_FORMAT, samples);
  const scene = [color, surface, velocity, gloss].map(
    (target): GPURenderPassColorAttachment | null => {
      if (!target) return null;
      const resolved = target.createView();
      if (samples === 1) return { view: resolved, loadOp: 'clear', storeOp: 'store' };
      const view = texture(`${target.label} samples`, target.format, samples).createView();
      return { view, resolveTarget: resolved, loadOp: 'clear', storeOp: 'discard' };
    }
  );
  // Water goes over the finished pixels, with a sample to each. What it is behind it reads from the picture.
  const wet = [color, surface, velocity, gloss].map((target): GPURenderPassColorAttachment | null =>
    target ? { view: target.createView(), loadOp: 'load', storeOp: 'store' } : null
  );
  const wetDepth = samples > 1 ? texture('Water depth', DEPTH_FORMAT) : depth;

  const glow = pool.texture({
    label: 'Glow',
    size: [Math.max(1, renderWidth >> 1), Math.max(1, renderHeight >> 1)],
    format: HDR_FORMAT,
    mipLevelCount: Math.min(
      GLOW_STEPS,
      Math.floor(Math.log2(Math.max(2, Math.min(renderWidth, renderHeight) >> 1)))
    ),
    usage: attachment | GPUTextureUsage.TEXTURE_BINDING,
  });
  textures.push(glow);
  const glowViews = Array.from({ length: glow.mipLevelCount }, (_, baseMipLevel) =>
    glow.createView({ baseMipLevel, mipLevelCount: 1 })
  );

  const nooks = pool.texture({
    label: 'Nooks',
    size: [Math.max(1, renderWidth >> 1), Math.max(1, renderHeight >> 1)],
    format: NOOKS_FORMAT,
    usage: attachment | GPUTextureUsage.TEXTURE_BINDING,
  });
  textures.push(nooks);
  const nooksView = nooks.createView();
  const strokesView = strokes.createView();
  const glossView = gloss.createView();

  const group = (layout: GPUBindGroupLayout, resources: GPUBindingResource[]) =>
    device.createBindGroup({
      layout,
      entries: resources.map((resource, binding) => ({ binding, resource })),
    });
  const linear = samplers.linear;
  const present = pipelines.present.getBindGroupLayout(0);
  const [colorView, surfaceView, litView, pictureView, paintedView] = [
    color,
    surface,
    lit,
    picture,
    painted,
  ].map((t) => t.createView()) as [
    GPUTextureView,
    GPUTextureView,
    GPUTextureView,
    GPUTextureView,
    GPUTextureView,
  ];

  /** What the upscaler reads, and the bind group that presents its output. */
  let upscaled:
    | {
        color: GPUTexture;
        depth?: GPUTexture;
        velocity?: GPUTexture;
        /** What is gone again in a moment. */
        quick?: GPUTexture;
        presentGroup: GPUBindGroup;
      }
    | undefined;
  if (upscaler) {
    upscaler.configure({
      displayWidth: width,
      displayHeight: height,
      renderWidth,
      renderHeight,
      path: quality.upscaling,
    });
    upscaled = {
      color: painted,
      depth: velocity && depth,
      velocity,
      quick,
      presentGroup: group(present, [upscaler.output.createView(), linear]),
    };
    void upscaler.prepare().catch((error: unknown) => {
      console.warn('The upscaler is unavailable. Stretching the frame instead.', error);
      if (renderer.upscaler === upscaler) renderer.upscaler = undefined;
    });
  }

  return {
    /** Gives back what it was drawn into. */
    release() {
      for (const target of textures) pool.give(target);
    },
    /** The size of the canvas. */
    width,
    height,
    /** The size the scene is drawn at. Smaller than the canvas when upscaling. */
    renderWidth,
    renderHeight,
    ratio,
    /** What the scene pass draws to: color, surface, velocity and gloss. */
    scene,
    depth: depth.createView(),
    /** What the water is drawn to once the scene is done, and what it has to show through it. */
    wet,
    wetDepth: wetDepth.createView(),
    /** Keeps the scene as it is before the water goes in. */
    keep(encoder: GPUCommandEncoder) {
      encoder.copyTextureToTexture({ texture: color }, { texture: behind }, [
        renderWidth,
        renderHeight,
      ]);
      encoder.copyTextureToTexture({ texture: surface }, { texture: beneath }, [
        renderWidth,
        renderHeight,
      ]);
    },
    waterGroup: group(layouts.water, [behind.createView(), beneath.createView()]),
    /** The light and the colors of it, once the wet has picked them up. */
    lit: [litView, pictureView],
    strokes: strokesView,
    strokesGroup: group(layouts.strokes, [pictureView, surfaceView, linear]),
    painted: quick ? [paintedView, quick.createView()] : [paintedView],
    glowViews,
    nooks: nooksView,
    nooksGroup: group(layouts.nooks, [surfaceView]),
    mirrorGroup: group(layouts.mirror, [colorView, surfaceView, glossView, nooksView, linear]),
    /** Reads the finished light, and then each step of the glow. */
    glowGroups: [litView, ...glowViews].map((view) => group(layouts.glow, [view, linear])),
    paintGroup: group(layouts.paint, [
      litView,
      surfaceView,
      glow.createView({ baseMipLevel: 0, mipLevelCount: 1 }),
      pictureView,
      strokesView,
      linear,
    ]),
    rainGroup: group(layouts.rain, [paintedView, surfaceView, glossView]),
    presentGroup: group(present, [paintedView, linear]),
    upscaled,
  };
}
