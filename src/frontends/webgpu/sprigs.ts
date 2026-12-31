import type { Cut } from './cuts.ts';
import { CUTS } from './foliage.ts';

/** How many different clumps of grass there are pictures of, after the sprigs. */
export const TUFTS = 4;
const LAYERS = CUTS.length + TUFTS;

/** Ways that the parts of a sprig are set, in the order sprig.wgsl has them. */
const SETS: readonly (Cut['set'] | 'tuft')[] = [
  'turns',
  'pairs',
  'whorl',
  'fan',
  'bunch',
  'spike',
  'hanging',
  'needles',
  'fronds',
  'tassel',
  'tuft',
];

/** Makes room for the sprigs that leaves are cut out by and the clumps of grass. */
export const createSprigs = (device: GPUDevice, size: number) =>
  device.createTexture({
    label: 'Sprigs',
    size: [size, size, LAYERS],
    format: 'rgba8unorm',
    mipLevelCount: Math.log2(size) + 1,
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING,
  });

/** What is on each of them, as Sheet has it in sprig.wgsl, and the edges of all the leaves one after another. */
export function writeSheets() {
  const edges: number[] = [];
  const sheets = CUTS.flatMap(({ cut, seed }, layer) => {
    const { set, many, long, stalk = 0, spread, edge = [], uneven = 0, teeth, veins = 0 } = cut;
    const { ribs, leaflets = 0, turned = 0, blot = 0, petals } = cut;
    const first = edges.length / 4;
    // How far round the edge each place is, for the teeth to be as large all the way
    let round = 0;
    const steps = edge.map(([along, out], i) => {
      const [a, b] = edge[Math.max(0, i - 1)]!;
      return (round += Math.hypot(along - a, out - b));
    });
    for (const [i, [along, out]] of edge.entries()) edges.push(along, out, steps[i]! / round, 0);
    const wide = Math.max(0.1, 2 * Math.max(0, ...edge.map(([, out]) => out)));
    // Four at a time, as Sheet has them
    const parts = [SETS.indexOf(set), many, long, spread];
    const [petal, point, eye] = petals ?? [0, 0, 0];
    const flower = [stalk, petal, point, eye];
    const outline = [first, edge.length, teeth?.[0] ?? 0, teeth?.[1] ?? 0];
    const leaf = [uneven, veins, leaflets, turned];
    const own = [layer * 16 + seed, teeth?.[2] ? 1 : 0, wide, blot];
    const rays = [ribs?.[0] ?? 0, ((ribs?.[1] ?? 0) * Math.PI) / 180, 0, 0];
    return [parts, flower, outline, leaf, own, rays].flat();
  });
  for (let i = 0; i < TUFTS; i++) {
    const tuft = Array.from({ length: SHEET_FLOATS }, () => 0);
    [tuft[0], tuft[16]] = [SETS.indexOf('tuft'), 7001 + i];
    sheets.push(...tuft);
  }
  return { sheets: new Float32Array(sheets), edges: new Float32Array(edges) };
}
export const SHEET_FLOATS = 24;

/**
 * Draws them, at every size they are seen at. Working out the edge of each leaf over again in every pixel
 * of every tree is most of a frame in Safari.
 */
export function pressSprigs(device: GPUDevice, press: GPUComputePipeline, sprigs: GPUTexture) {
  const { sheets, edges } = writeSheets();
  const buffers = [sheets, edges].map((data) => {
    const { STORAGE, COPY_DST } = GPUBufferUsage;
    const buffer = device.createBuffer({ size: data.byteLength, usage: STORAGE | COPY_DST });
    device.queue.writeBuffer(buffer, 0, data);
    return buffer;
  });
  const encoder = device.createCommandEncoder();
  const pass = encoder.beginComputePass({ label: 'Sprigs' });
  pass.setPipeline(press);
  const layout = press.getBindGroupLayout(0);
  for (let baseMipLevel = 0; baseMipLevel < sprigs.mipLevelCount; baseMipLevel++) {
    const views = [
      sprigs.createView({ dimension: '2d-array', baseMipLevel, mipLevelCount: 1 }),
      ...buffers.map((buffer) => ({ buffer })),
    ];
    const entries = views.map((resource, binding) => ({ binding, resource }));
    pass.setBindGroup(0, device.createBindGroup({ layout, entries }));
    const groups = Math.ceil((sprigs.width >> baseMipLevel) / 8);
    pass.dispatchWorkgroups(groups, groups, Math.ceil(LAYERS / 4));
  }
  pass.end();
  device.queue.submit([encoder.finish()]);
  // Neither is let go before whatever was submitted is done with it
  for (const buffer of buffers) buffer.destroy();
}
