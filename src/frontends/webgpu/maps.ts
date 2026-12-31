import type { Chart, LandMap, ReadAsset, WholeLand } from '../../land/load.ts';
import { markWaterline } from './meshes/shore.ts';
import type { Quality } from './quality.ts';
import type { Banks } from './water/banks.ts';
import { findReach, type Bed } from './water/bed.ts';

/** The heights of the ground, the pictures that say what covers it, and those that the stream is kept in. */
export function createMaps(device: GPUDevice, land: LandMap, { stream }: Quality) {
  const { area, heights } = land;
  const { COPY_DST, TEXTURE_BINDING, RENDER_ATTACHMENT, STORAGE_BINDING } = GPUTextureUsage;
  const map = (label: string, format: GPUTextureFormat, size: [number, number], usage = 0) =>
    device.createTexture({ label, size, format, usage: COPY_DST | TEXTURE_BINDING | usage });
  const fill = (texture: GPUTexture, data: GPUAllowSharedBufferSource, bytes: number) => {
    const { width, height } = texture;
    device.queue.writeTexture({ texture }, data, { bytesPerRow: width * bytes }, [width, height]);
  };

  const [wide, deep] = [area.columns - 1, area.rows - 1];
  const ground = map('Heights', 'rg32float', [area.columns, area.rows]);
  /** Each height goes with how finely the ground is laid there. */
  const fillGround = (fine?: Float32Array) => {
    const both = new Float32Array(heights.length * 2);
    for (const [i, height] of heights.entries()) {
      both[2 * i] = height;
      both[2 * i + 1] = fine?.[i] ?? 0;
    }
    fill(ground, both, 8);
  };
  fillGround();
  const covers = map('Cover', 'rgba8unorm', [wide * 2, deep * 2]);
  const damps = map('Damp', 'rgba8unorm', [wide, deep]);
  // An image is drawn into its texture, not copied
  const tones = map('Tone', 'rgba8unorm', [wide * 2, deep * 2], RENDER_ATTACHMENT);
  const reach = findReach(land);
  const cells: [number, number] = [reach.wide * stream.fine, reach.deep * stream.fine];
  const currents = map('Currents', 'rgba16float', cells, STORAGE_BINDING);
  const films = map('Films', 'rgba16float', cells, STORAGE_BINDING);
  const levels = map('Levels', 'r32float', cells, STORAGE_BINDING);
  return {
    /** In the order the shaders bind them, with the sampler before the last. */
    all: [ground, covers, damps, tones, currents, films, levels],
    /** What the stream writes, every frame that it is near. */
    stream: { currents, films, levels },
    /** Fills in what is on the ground, once the land is whole, and where the stream stands before it runs. */
    lay({ cover }: WholeLand, { fine }: Banks, bed: Bed) {
      fillGround(fine);
      fill(covers, cover.data, cover.channels);
      fill(levels, bed.levels, 4);
    },
    /** Fills in how damp and how green the ground is, and with it where the grass grows. */
    layDamp(land: LandMap, damp: Chart) {
      markWaterline(land, damp);
      fill(damps, damp.data, damp.channels);
    },
    layTone(tone: ImageBitmap) {
      device.queue.copyExternalImageToTexture({ source: tone }, { texture: tones }, [
        tone.width,
        tone.height,
      ]);
      tone.close();
    },
  };
}

/** The color of the ground from the air. */
export async function loadTone(read: ReadAsset) {
  return createImageBitmap(new Blob([await read('tone.webp')]), {
    colorSpaceConversion: 'none',
    premultiplyAlpha: 'none',
  });
}
