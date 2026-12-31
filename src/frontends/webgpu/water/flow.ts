import type { WholeLand } from '../../../land/load.ts';
import type { Quality } from '../quality.ts';
import type { createMaps } from '../maps.ts';
import type { Pipelines } from '../pipelines.ts';
import type { Range } from '../scenery.ts';
import { emptyBox, growBox } from '../sight.ts';
import { TILE, type Bed } from './bed.ts';

/** How much water comes down the stream, in cubic metres a second. The city lets it in, and never much. */
export const SUPPLY = 0.15;
/** How many seconds of it have to go by, wherever anyone is, for the stream to have found its way. */
const SETTLES = 45;
/** How far off it stands still, in metres. */
const SIGHT = 75;
/** The longest frame that it keeps up with. */
const LONGEST = 0.1;

/** The uniform: the step, what has passed, the time and the level of the pool, and then the eye. */
const FLOW_FLOATS = 8;
/** Two rows of four for a drop. In step with Drop in drops.wgsl. */
export const DROP_LAYOUT: GPUVertexBufferLayout = {
  arrayStride: 32,
  stepMode: 'instance',
  attributes: [
    { shaderLocation: 0, offset: 0, format: 'float32x4' },
    { shaderLocation: 1, offset: 16, format: 'float32x4' },
  ],
};
/** The first cell across and down of a tile. */
export const SHEET_LAYOUT: GPUVertexBufferLayout = {
  arrayStride: 4,
  stepMode: 'instance',
  attributes: [{ shaderLocation: 0, offset: 0, format: 'uint16x2' }],
};

export type Stream = ReturnType<typeof createStream>;

/** Tiles that water may show in, those near each other together, and the room that each lot of them takes up. */
export function layTiles({ west, north, fine, columns, terrain, levels, tiles }: Bed) {
  const PATCH = 8;
  const patches = new Map<string, number[]>();
  for (const tile of tiles) {
    const [i, j] = [tile & 0xffff, tile >> 16];
    let [low, high] = [Infinity, -Infinity];
    for (let dj = 0; dj < TILE; dj++) {
      for (let di = 0; di < TILE; di++) {
        const at = (j + dj) * columns + i + di;
        low = Math.min(low, terrain[2 * at]!);
        high = Math.max(high, levels[at]!);
      }
    }
    // The bank stands well out of it
    if (low > high + 0.35) continue;
    const key = `${Math.floor(i / fine / PATCH)} ${Math.floor(j / fine / PATCH)}`;
    const patch = patches.get(key);
    if (patch) patch.push(tile);
    else patches.set(key, [tile]);
  }
  const laid = new Uint32Array([...patches.values()].flat());
  let first = 0;
  const ranges = [...patches.values()].map((patch): Range => {
    const box = emptyBox();
    for (const tile of patch) {
      const [i, j] = [tile & 0xffff, tile >> 16];
      const at = j * columns + i;
      growBox(box, [west + i / fine, levels[at]!, north + j / fine], 1);
    }
    first += patch.length;
    return { box, first: first - patch.length, count: patch.length };
  });
  return { laid, ranges };
}

/**
 * The water of the stream as it runs, on the GPU. It is worked out in steps of its own, as many as have come due
 * since the last frame, and only while somebody is near enough to see it.
 */
export function createStream(
  device: GPUDevice,
  { flow, froth, scatter }: Pick<Pipelines, 'flow' | 'froth' | 'scatter'>,
  maps: ReturnType<typeof createMaps>['stream'],
  { channel, pools }: Pick<WholeLand, 'channel' | 'pools'>,
  bed: Bed,
  { stream }: Quality
) {
  const { STORAGE, VERTEX, INDEX, UNIFORM, COPY_DST } = GPUBufferUsage;
  const buffers: GPUBuffer[] = [];
  const buffer = (
    label: string,
    content: Float32Array | Uint32Array | Uint16Array | number,
    usage: number
  ) => {
    const size = typeof content === 'number' ? content : Math.ceil(content.byteLength / 4) * 4;
    const made = device.createBuffer({ label, size, usage: usage | COPY_DST });
    if (typeof content !== 'number') {
      const { buffer, byteOffset, byteLength } = content;
      const bytes = new Uint8Array(size);
      bytes.set(new Uint8Array(buffer, byteOffset, byteLength));
      device.queue.writeBuffer(made, 0, bytes);
    }
    buffers.push(made);
    return made;
  };
  const uniform = buffer('Stream', FLOW_FLOATS * 4, UNIFORM);
  const terrain = buffer('Stream bed', bed.terrain, STORAGE);
  const tiles = buffer('Stream tiles', bed.tiles, STORAGE);
  const waters = [bed.water, bed.water.byteLength].map((it) => buffer('Stream water', it, STORAGE));
  const froths = [0, 1].map(() => buffer('Stream froth', bed.water.byteLength, STORAGE));
  const drops = buffer('Drops', stream.drops * 32, STORAGE | VERTEX);
  const { laid, ranges } = layTiles(bed);

  const side = TILE + 1;
  const quads = new Uint16Array(TILE * TILE * 6);
  for (let j = 0, at = 0; j < TILE; j++) {
    for (let i = 0; i < TILE; i++, at += 6) {
      const a = j * side + i;
      quads.set([a, a + side, a + 1, a + 1, a + side, a + side + 1], at);
    }
  }

  const views = [maps.levels, maps.currents, maps.films].map((map) => map.createView());
  const group = (pipeline: GPUComputePipeline, resources: (GPUBuffer | GPUTextureView)[]) =>
    device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: resources.map((resource, binding) => ({
        binding,
        resource: resource instanceof GPUBuffer ? { buffer: resource } : resource,
      })),
    });
  const both = [0, 1] as const;
  const steps = both.map((from) =>
    group(flow, [uniform, terrain, tiles, waters[from]!, waters[1 - from]!])
  );
  // By which of the two the water is in, and then the froth
  const froths_ = both.map((water) =>
    both.map((from) =>
      group(froth, [
        uniform,
        terrain,
        tiles,
        waters[water]!,
        froths[from]!,
        froths[1 - from]!,
        ...views,
      ])
    )
  );
  const scatters = both.map((water) =>
    both.map((from) =>
      group(scatter, [uniform, terrain, tiles, waters[water]!, froths[1 - from]!, drops])
    )
  );

  const data = new Float32Array(FLOW_FLOATS);
  let [water, foam] = [0, 0];
  let [owed, ran] = [0, 0];

  return {
    ranges,
    sheets: buffer('Stream sheets', laid, VERTEX),
    quads: buffer('Stream quads', quads, INDEX),
    indices: quads.length,
    drops,
    count: stream.drops,
    /** For whoever wants to look into it. */
    waters,
    /** Lets the water run for as long as has gone by. */
    run(encoder: GPUCommandEncoder, passed: number, eye: ArrayLike<number>) {
      const isNear = channel.some(({ x, z }) => Math.hypot(x - eye[0]!, z - eye[2]!) < SIGHT);
      const isSettled = ran > SETTLES;
      if (!isNear && isSettled) return;
      owed += Math.min(passed, LONGEST);
      const due = Math.floor(owed / stream.step);
      owed -= due * stream.step;
      // At first it goes as fast as it can
      const count = isSettled ? Math.min(due, stream.most) : stream.most;
      if (!count) return;
      const gone = count * stream.step;
      ran += gone;
      data.set([stream.step, gone, ran, pools[0]!.level, eye[0]!, eye[1]!, eye[2]!, 0]);
      device.queue.writeBuffer(uniform, 0, data);
      const pass = encoder.beginComputePass({ label: 'Stream' });
      pass.setPipeline(flow);
      for (let i = 0; i < count; i++) {
        pass.setBindGroup(0, steps[water]!);
        pass.dispatchWorkgroups(bed.tiles.length);
        water = 1 - water;
      }
      pass.setPipeline(froth);
      pass.setBindGroup(0, froths_[water]![foam]!);
      pass.dispatchWorkgroups(bed.tiles.length);
      pass.setPipeline(scatter);
      pass.setBindGroup(0, scatters[water]![foam]!);
      pass.dispatchWorkgroups(Math.ceil(stream.drops / 64));
      foam = 1 - foam;
      pass.end();
    },
    destroy() {
      for (const made of buffers) made.destroy();
    },
  };
}
