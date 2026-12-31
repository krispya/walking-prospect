// The ground, the water, and what people have put there.

struct LandOut {
  @builtin(position) clip: vec4f,
  @location(0) previous: vec4f,
  @location(1) world: vec3f,
  @location(2) normal: vec3f,
  // Two numbers that mean something to each kind of surface
  @location(3) mark: vec2f,
  @location(4) @interpolate(flat) kind: u32,
};

fn landAt(position: vec3f, normal: vec3f, mark: vec2f) -> LandOut {
  var out: LandOut;
  out.kind = u32(mark.x);
  out.world = position;
  out.normal = normal;
  out.mark = vec2f(fract(mark.x), mark.y);
  out.clip = project(position);
  out.previous = frame.previousViewProjection * vec4f(position, 1.0);
  return out;
}

@vertex
fn landVertex(
  @location(0) position: vec3f,
  @location(1) normal: vec3f,
  @location(2) mark: vec2f
) -> LandOut {
  viewer = VIEW;
  return landAt(position, normal, mark);
}

/** The bare ground, a block of it at a time, over the heights of the survey. See indexGround. */
@vertex
fn groundVertex(@builtin(vertex_index) index: u32, @builtin(instance_index) block: u32) -> LandOut {
  let across = (u32(AREA.z) + BLOCK) / BLOCK;
  let last = vec2i(AREA.zw);
  let corner = vec2u(index % (BLOCK + 1u), index / (BLOCK + 1u));
  let at = min(vec2i(vec2u(block % across, block / across) * BLOCK + corner), last);
  let slope = vec2f(
    textureLoad(heights, vec2i(max(at.x - 1, 0), at.y), 0).r - textureLoad(heights, vec2i(min(at.x + 1, last.x), at.y), 0).r,
    textureLoad(heights, vec2i(at.x, max(at.y - 1, 0)), 0).r - textureLoad(heights, vec2i(at.x, min(at.y + 1, last.y)), 0).r);
  let here = textureLoad(heights, at, 0).rg;
  var position = vec3f(AREA.x + f32(at.x), here.r, AREA.y + f32(at.y));
  // Beside the water it is laid again, finely, and this is let down out of the way
  if (here.g > 0.0 && distance(position, frame.camera.xyz) < BANK_SIGHT) { position.y -= 0.8; }
  return landAt(position, normalize(vec3f(slope.x, 2.0, slope.y)), vec2f(f32(GROUND), 0.0));
}

/**
 * How much there is left of the marks that drops make on the paper. Once there is color, rings are drawn
 * over the picture, and only on water. See rain.wgsl.
 */
fn onPaper() -> f32 {
  return 1.0 - smoothstep(0.70, 0.95, frame.painting.y);
}

// Rings where drops land. Footprint is how many metres of ground a pixel covers.
fn ripples(p: vec2f, wide: f32, salt: i32, footprint: f32) -> f32 {
  let q = p / wide;
  let i = vec2i(floor(q));
  let seed = hashCell(i.x + salt, i.y);
  let age = fract(frame.camera.w * (0.9 + 0.6 * seed) + seed * 17.0);
  let shift = vec2f(hashCell(i.x + salt + 91, i.y), hashCell(i.x + salt + 173, i.y)) - 0.5;
  let r = length(fract(q) - 0.5 - shift * 0.34);
  let pixel = footprint / wide;
  let line = max(0.035, pixel * 0.9);
  let ring = 1.0 - smoothstep(0.0, line, abs(r - age * 0.32));
  return ring * (1.0 - age) * (1.0 - age) * step(seed, 0.8) * saturate(0.24 / max(pixel, 0.001) - 0.5);
}

/** Rows of places for what is strewn about, each row pushed along by its own amount, so that nothing lines up across them. */
fn strewn(q: vec2f) -> vec2f {
  return vec2f(q.x + 9.0 * hashCell(i32(floor(q.y)), 733), q.y);
}

/** Small stones lying in what is laid on the ground: lighter or darker than it, from -1 to 1. */
fn stones(p: vec2f, wide: f32, share: f32, footprint: f32) -> f32 {
  // Smaller than a pixel, they are only gray
  if (footprint > wide * 0.5) { return 0.0; }
  let q = strewn(p / wide);
  let cell = vec2i(floor(q));
  let seed = hashCell(cell.x + 211, cell.y);
  if (seed > share) { return 0.0; }
  let o = fract(q) - 0.5 - (vec2f(hashCell(cell.x, cell.y + 5), hashCell(cell.x + 9, cell.y)) - 0.5) * 0.5;
  let round = length(o * vec2f(1.0, 0.75 + 0.6 * hashCell(cell.x + 3, cell.y + 3)));
  let stone = 1.0 - smoothstep(0.17, 0.25, round);
  // Each has a lit side and a dark one
  let side = 0.55 + 0.45 * smoothstep(-0.06, 0.06, dot(o, normalize(frame.sun.xz)));
  return stone * (hashCell(cell.x + 17, cell.y + 31) * 2.0 - 0.8) * side * saturate(1.5 - footprint / wide * 3.0);
}

struct Ground {
  color: vec3f,
  id: f32,
  wet: f32,
  gloss: f32,
  n: vec3f,
};

/** Mown grass in May, greener and thicker where the ground is damp. */
fn meadow(lush: f32, tone: vec3f, rough: f32) -> vec3f {
  let thin = mix(srgb(0.27, 0.36, 0.15), srgb(0.44, 0.53, 0.24), rough);
  let green = mix(srgb(0.19, 0.36, 0.13), srgb(0.36, 0.52, 0.19), rough);
  let color = mix(thin, green, smoothstep(0.30, 0.62, lush + (rough - 0.5) * 0.3));
  return color * mix(vec3f(1.0), tone / max(luminance(tone), 0.05), 0.12) * mix(0.8, 1.15, luminance(tone));
}

/**
 * The floor of the woods: the leaves that fell last autumn, oak for the most part, laid one over the
 * other and pressed flat by the snow and the rain. Each is lighter along its rib, and has a dark edge
 * where it lies over the next. Much is how far down one of them can be seen through to.
 */
fn litterAt(p: vec2f, much: f32, rough: f32, footprint: f32) -> vec3f {
  // What they turn into, black and crumbling, and all of them together from too far off to tell
  var color = mix(srgb(0.17, 0.135, 0.105), srgb(0.29, 0.235, 0.18), rough);
  let far = mix(srgb(0.27, 0.215, 0.165), srgb(0.43, 0.35, 0.265), rough);
  for (var i = 0; i < 4; i++) {
    let wide = 0.155 - 0.022 * f32(i);
    let clear = 1.0 - smoothstep(0.16, 0.42, footprint / wide);
    if (clear <= 0.0) { break; }
    let slant = 0.6 + 1.1 * f32(i);
    let q = strewn(vec2f(p.x * cos(slant) - p.y * sin(slant), p.x * sin(slant) + p.y * cos(slant)) / wide + f32(i) * 5.7);
    let cell = vec2i(floor(q)) + i * 191;
    if (hashCell(cell.x + 61, cell.y) > much) { continue; }
    let turn = hashCell(cell.x + 31, cell.y) * TAU;
    let own = hashCell(cell.x + 5, cell.y + 9);
    let o = fract(q) - 0.5 - (vec2f(hashCell(cell.x, cell.y + 57), hashCell(cell.x + 77, cell.y)) - 0.5) * 0.24;
    let leaf = vec2f(cos(turn) * o.x + sin(turn) * o.y, cos(turn) * o.y - sin(turn) * o.x) / mix(0.7, 1.05, own);
    // Lobes to either side, but for the few that are of a beech or a cherry
    let lobes = select(0.0, 0.34 * sin(leaf.x * 44.0 + own * 9.0), own > 0.3);
    let along = saturate(leaf.x / 0.84 + 0.5);
    let half = 0.27 * pow(4.0 * along * (1.0 - along), 0.6) * mix(0.8, 1.2, along) * (1.0 + lobes);
    let inside = half - abs(leaf.y);
    let soft = max(footprint / wide, 0.015);
    let cover = smoothstep(-soft, soft, inside) * clear;
    if (cover <= 0.0) { continue; }
    let tan_ = mix(srgb(0.33, 0.26, 0.20), srgb(0.60, 0.50, 0.385), hashCell(cell.x + 23, cell.y + 9));
    var one = mix(tan_, srgb(0.40, 0.255, 0.185), 0.6 * step(0.78, hashCell(cell.x + 3, cell.y + 41)));
    one *= 0.80 + 0.25 * smoothstep(0.0, 0.10, inside) + 0.22 * (1.0 - smoothstep(0.004, 0.022, abs(leaf.y)));
    // It curls, so one side of it has the sky and the other has not
    one *= 1.0 + 0.55 * leaf.y * (hashCell(cell.x + 13, cell.y + 2) - 0.3) * 4.0;
    // The gap under it
    color *= 1.0 - 0.45 * clear * smoothstep(-0.10, 0.0, inside);
    color = mix(color, one, cover);
  }
  return mix(far, color, 1.0 - smoothstep(0.02, 0.06, footprint));
}

/**
 * Woodchips, as they come from the machine that trees are fed to: slivers as long as a finger, pale and orange
 * where they are fresh and gray where they have been out all winter, every way up. Much is how many of them
 * there still are over the earth.
 */
fn chipsAt(p: vec2f, much: f32, rough: f32, footprint: f32) -> vec3f {
  var color = mix(srgb(0.20, 0.145, 0.10), srgb(0.36, 0.265, 0.18), rough);
  // From too far off to tell them apart there are still lighter and darker places, where they lie one way or the other
  let mottled = saturate(rough + 0.7 * (noise(p * 17.0) - 0.5) + 0.5 * (noise(p * 41.0 + 9.0) - 0.5));
  let far = mix(mix(srgb(0.27, 0.205, 0.15), srgb(0.40, 0.32, 0.24), mottled), mix(srgb(0.36, 0.27, 0.185), srgb(0.68, 0.545, 0.39), mottled), much);
  for (var i = 0; i < 5; i++) {
    let wide = 0.105 - 0.013 * f32(i);
    let clear = 1.0 - smoothstep(0.14, 0.42, footprint / wide);
    if (clear <= 0.0) { break; }
    let slant = 0.4 + 1.3 * f32(i);
    let q = strewn(vec2f(p.x * cos(slant) - p.y * sin(slant), p.x * sin(slant) + p.y * cos(slant)) / wide + f32(i) * 3.9);
    let cell = vec2i(floor(q)) + i * 223;
    if (hashCell(cell.x + 61, cell.y) > 0.35 + 0.6 * much) { continue; }
    let turn = hashCell(cell.x + 31, cell.y) * TAU;
    let own = hashCell(cell.x + 5, cell.y + 9);
    let o = fract(q) - 0.5 - (vec2f(hashCell(cell.x, cell.y + 57), hashCell(cell.x + 77, cell.y)) - 0.5) * 0.3;
    let chip = vec2f(cos(turn) * o.x + sin(turn) * o.y, cos(turn) * o.y - sin(turn) * o.x);
    // Split along the grain, and broken across it at a slant
    let long = mix(0.22, 0.46, own);
    let half = mix(0.075, 0.17, hashCell(cell.x + 43, cell.y + 3)) * (1.0 - 0.5 * smoothstep(0.0, long, abs(chip.x)) * own);
    let inside = min(long - abs(chip.x + chip.y * (own - 0.5) * 1.6), half - abs(chip.y));
    let soft = max(footprint / wide, 0.012);
    let cover = smoothstep(-soft, soft, inside) * clear;
    if (cover <= 0.0) { continue; }
    let age = hashCell(cell.x + 23, cell.y + 9);
    var one = mix(srgb(0.80, 0.645, 0.43), srgb(0.60, 0.40, 0.235), smoothstep(0.15, 0.6, age));
    one = mix(one, srgb(0.50, 0.44, 0.365), smoothstep(0.70, 0.85, age));
    one *= 0.86 + 0.22 * noise(vec2f(chip.y * 60.0, own * 40.0 + chip.x * 3.0));
    // One long side of it is up, and has the sky
    one *= 1.0 + 1.5 * chip.y * (hashCell(cell.x + 13, cell.y + 2) - 0.35);
    color *= 1.0 - 0.5 * clear * smoothstep(-0.09, 0.0, inside);
    color = mix(color, one, cover);
  }
  return mix(far, color, 1.0 - smoothstep(0.012, 0.045, footprint));
}

/**
 * What the wind and the rain bring down on the paths in May: catkins of the oaks, the winged seeds of the
 * maples, bud scales, twigs, and an old leaf here and there. Much is how likely something is to lie on a
 * hand's breadth of ground.
 */
fn fallen(p: vec2f, much: f32, footprint: f32) -> vec4f {
  var out = vec4f(0.0);
  for (var i = 0; i < 2; i++) {
    let wide = 0.075 + 0.07 * f32(i);
    if (footprint > wide * 0.4) { continue; }
    // Squares that lie askew, or it would show that there are rows of them
    let q = vec2f(p.x * 0.83 - p.y * 0.56, p.x * 0.56 + p.y * 0.83) / wide + f32(i) * 7.3;
    let cell = vec2i(floor(q));
    if (hashCell(cell.x, cell.y) > much) { continue; }
    let turn = hashCell(cell.x + 31, cell.y) * TAU;
    let sort = hashCell(cell.x + 5, cell.y + 9);
    let isLeaf = i == 1 && sort > 0.55;
    let isString = !isLeaf && sort < 0.62;
    let small = mix(0.55, 1.0, hashCell(cell.x + 43, cell.y + 3));
    let o = (fract(q) - 0.5 - (vec2f(hashCell(cell.x, cell.y + 57), hashCell(cell.x + 77, cell.y)) - 0.5) * select(0.5, 0.1, isString)) / small;
    var along = vec2f(cos(turn) * o.x + sin(turn) * o.y, cos(turn) * o.y - sin(turn) * o.x);
    // A catkin is a beaded string, and never quite straight
    along.y += (along.x * along.x - 0.04) * (sort - 0.3) * select(0.6, 2.6, isString);
    let beads = 1.0 + 0.4 * sin(along.x * 90.0);
    let string = max(abs(along.y) * wide / (0.0135 * beads), abs(along.x) * 0.60);
    let lobes = 1.0 + 0.32 * sin(along.x * 40.0 + sort * 20.0);
    let leaf = length(along * vec2f(0.72, 1.5 / lobes));
    // Two wings that part from a seed
    let wing = min(length((along - vec2f(0.10, 0.04)) * vec2f(1.7, 4.6)), length((along + vec2f(0.10, -0.04)) * vec2f(1.7, 4.6)));
    let shape = select(select(wing, leaf, isLeaf), string, isString);
    let cover = (1.0 - smoothstep(0.24, 0.30, shape)) * saturate(1.4 - footprint / (wide * small) * select(3.4, 9.0, isString));
    let shade = hashCell(cell.x + 23, cell.y + 9);
    var color = mix(srgb(0.52, 0.45, 0.20), srgb(0.72, 0.66, 0.36), shade);
    if (isString && sort < 0.12) { color = mix(srgb(0.20, 0.15, 0.12), srgb(0.36, 0.28, 0.21), shade); }
    if (!isString) { color = select(mix(srgb(0.58, 0.30, 0.22), srgb(0.68, 0.70, 0.36), shade), mix(srgb(0.31, 0.24, 0.185), srgb(0.55, 0.455, 0.35), shade), isLeaf); }
    out = mix(out, vec4f(color * (0.8 + 0.4 * hashCell(cell.x + 19, cell.y)), 1.0), cover);
  }
  return out;
}

struct Slab {
  // Meters in from its edge, a number of its own, and which way out that edge is
  inside: f32,
  own: f32,
  away: vec2f,
};

/** Which of the stones of the beach a point is on. They were laid as they came, no two of a shape. */
fn slabAt(p: vec2f) -> Slab {
  const WIDE = 3.1;
  let q = p / WIDE + 0.10 * (vec2f(noise(p * 0.9), noise(p * 0.9 + 31.0)) - 0.5);
  let home = vec2i(floor(q));
  var nearest = vec2f(0.0);
  var least = 1e6;
  var own = 0.0;
  for (var i = 0; i < 9; i++) {
    let cell = home + vec2i(i % 3, i / 3) - 1;
    let o = vec2f(cell) + 0.5 + 0.86 * (vec2f(hashCell(cell.x, cell.y + 811), hashCell(cell.x + 823, cell.y)) - 0.5) - q;
    let far = dot(o, o);
    if (far < least) { least = far; nearest = o; own = hashCell(cell.x + 87, cell.y + 5); }
  }
  var inside = 1e6;
  var away = vec2f(1.0, 0.0);
  for (var i = 0; i < 9; i++) {
    let cell = home + vec2i(i % 3, i / 3) - 1;
    let o = vec2f(cell) + 0.5 + 0.86 * (vec2f(hashCell(cell.x, cell.y + 811), hashCell(cell.x + 823, cell.y)) - 0.5) - q;
    let gap = o - nearest;
    if (dot(gap, gap) < 1e-4) { continue; }
    let to = dot(0.5 * (o + nearest), normalize(gap));
    if (to < inside) { inside = to; away = normalize(gap); }
  }
  return Slab(inside * WIDE, own, away);
}

fn layGround(p: vec3f, n: vec3f, away: f32, footprint: f32) -> Ground {
  let uv = mapUv(p.xz);
  let cover = fromEdge(textureSampleLevel(covers, smoothly, uv, 0.0));
  let groundMap = textureSampleLevel(damps, smoothly, uv, 0.0);
  let damp = groundMap.rgb;
  let broadly = octaves(p.xz * BROAD);
  let middling = octaves(p.xz * MID + 57.0);
  let broad = dot(broadly, OCTAVES);
  let mid = dot(middling, OCTAVES);
  let fine = noise(p.xz * 17.0);
  let rough = 0.55 * mid + 0.45 * mix(fine, 0.5, saturate(footprint * 12.0));
  var out: Ground;
  out.n = n;

  let shade = damp.g;
  let trail = smoothstep(-0.08, 0.16, cover.x + (mid - 0.5) * 0.7);
  // The slabs run on under whatever lies between them and the asphalt. Along the water they have broken
  // off, some further in than others
  var stone = Slab(1.0, 0.5, vec2f(1.0, 0.0));
  let shelf = p.y - (groundMap.a - 0.5) * LEVELS;
  if (cover.z > -1.2) { stone = slabAt(p.xz); }
  let broken = (stone.own - 0.62) * 1.7 * smoothstep(0.42, 0.12, shelf) * smoothstep(1.4, 0.7, cover.z);
  let slab = smoothstep(-0.03, 0.03, cover.z + broken + 0.4 * smoothstep(-0.5, -0.2, cover.y));
  let road = smoothstep(-0.03, 0.03, cover.y);
  let inside = max(cover.x, max(cover.y, cover.z));
  var color = vec3f(0.0);
  var id = 0.7;
  // The stream soaks its banks, and the pools a hand's breadth of theirs
  let shore = p.y - (groundMap.a - 0.5) * LEVELS;
  let soaked = max(splashedAt(p), 1.0 - smoothstep(0.02, 0.26, shore + 0.16 * (mid - 0.5) + 0.05 * (fine - 0.5)));
  // How bare the ground is, and how deep the rain stands in the hollows of it
  var bared = 0.0;
  var puddle = 0.0;
  if (max(trail, max(slab, road)) < 1.0) {
    let tone = pow(textureSampleLevel(tones, smoothly, uv, 0.0).rgb, vec3f(2.2));
    // Rain and feet take the leaves off some of the ground, off the steeper of it and off what lies along a path
    let swept = smoothstep(0.55, 0.75, broadly.y * 0.6 + 0.4 * middling.x + 0.5 * smoothstep(0.93, 0.80, n.y)) * (1.0 - 0.5 * shade);
    let earth = mix(srgb(0.21, 0.155, 0.11), srgb(0.37, 0.28, 0.20), rough) * (1.0 + 0.3 * stones(p.xz, 0.05, 0.3, footprint));
    color = mix(litterAt(p.xz, mix(0.92, 0.55, swept), rough, footprint), earth, 0.75 * swept);
    // Moss and the first small green between them, where nobody goes
    let moss = smoothstep(0.62, 0.78, broadly.z * 0.5 + 0.5 * middling.y + 0.10 * damp.r) * smoothstep(-0.2, -1.0, inside);
    color = mix(color, mix(srgb(0.16, 0.23, 0.08), srgb(0.33, 0.43, 0.15), rough), 0.55 * moss);
    let sward = swardAt(vec3f(broadly.xz, middling.y), inside, damp);
    let grown = smoothstep(0.12, 0.62, sward + (rough - 0.5) * 0.35);
    color = mix(color, meadow(damp.r, tone, rough), grown);
    bared = swept * (1.0 - grown);
    puddle = bared * smoothstep(0.55, 0.66, 0.6 * middling.x + 0.4 * broadly.z + 0.06 * (fine - 0.5)) * smoothstep(0.965, 0.99, n.y);
  }

  // Under any water is silt, with stones in it where it runs
  let bed = max(smoothstep(-0.3, 0.7, cover.w + (mid - 0.5) * 1.6), smoothstep(0.45, 0.95, soaked + (mid - 0.5) * 0.5));
  var waterline = 0.0;
  if (bed > 0.0) {
    let high = min(shore + 0.083 * (fine - 0.5) + 0.097 * (mid - 0.5), 0.45 * (1.0 - soaked));
    waterline = 1.0 - smoothstep(0.023, 0.124, high);
    let stony = gravelAt(p.xz, footprint);
    let silt = mix(srgb(0.24, 0.20, 0.14), srgb(0.42, 0.36, 0.25), rough);
    let floor_ = mix(silt, stony, smoothstep(0.30, 0.62, broad * 0.7 + 0.3 * mid));
    color = mix(color, floor_ * mix(vec3f(1.05), vec3f(0.60, 0.64, 0.62), waterline), bed * smoothstep(0.45, 0.10, high));
    id = mix(id, 1.4, bed);
  }

  let water = poolAt(cover.xyz, broad, mid);
  // Woodchips over the path into the woods, and earth where they are worn through
  if (trail > 0.0) {
    let worn = smoothstep(0.50, 0.68, mid * 0.6 + 0.4 * broad + 0.12 * saturate(cover.x));
    let laid = chipsAt(p.xz, 1.0 - 0.6 * worn, rough, footprint);
    color = mix(color, laid, trail);
    id = mix(id, 0.0, trail);
  }

  // The beach: broad pale stones, worn smooth, with grit in the gaps between them. Toward the water they
  // have broken up, and some have tipped
  var tilt = vec2f(0.0);
  if (slab > 0.0) {
    let pale = mix(srgb(0.47, 0.46, 0.435), srgb(0.66, 0.645, 0.61), 0.30 + 0.45 * mid + 0.25 * fine);
    var paving = pale * mix(vec3f(0.80, 0.80, 0.82), vec3f(1.10, 1.06, 1.00), stone.own);
    paving *= 1.0 + 0.20 * stones(p.xz, 0.017, 0.55, footprint) * (1.0 - water);
    // Lines where they have split
    let split = abs(noise(p.xz * 0.8 + stone.own * 40.0) + 0.16 * noise(p.xz * 6.0) - 0.57);
    paving *= 1.0 - 0.38 * (1.0 - smoothstep(0.001, 0.004 + footprint * 0.45, split)) * step(0.6, stone.own) * saturate(0.03 / max(footprint, 0.001));
    let gap = (1.0 - smoothstep(0.006, 0.028 + footprint * 0.5, stone.inside - 0.018 * (fine - 0.3))) * saturate(0.05 / max(footprint, 0.001));
    let grit = mix(srgb(0.26, 0.225, 0.17), srgb(0.40, 0.35, 0.26), fine);
    paving = mix(paving * mix(0.84, 1.0, smoothstep(0.0, 0.16, stone.inside)), grit, 0.7 * gap);
    // Dogs come out of the water here
    let muddy = smoothstep(0.52, 0.75, broad * 0.5 + 0.5 * mid) * 0.35;
    paving = mix(paving, srgb(0.44, 0.375, 0.27), muddy);
    // Algae below the line where the water comes to
    let low = 1.0 - smoothstep(0.03, 0.22, p.y - (groundMap.a - 0.5) * LEVELS + 0.12 * (mid - 0.5));
    paving = mix(paving, paving * vec3f(0.50, 0.545, 0.43), low);
    waterline = max(waterline, low);
    color = mix(color, paving, slab);
    tilt = (vec2f(hashCell(i32(stone.own * 997.0), 3), hashCell(i32(stone.own * 997.0), 7)) - 0.5) * 0.06 + stone.away * 0.35 * gap;
    id = mix(id, 0.36 + 0.3 * stone.own, slab);
  }

  // Old asphalt, gray, with the stones it was mixed from showing in it, cracks, and squares that were
  // dug up and laid again
  if (road > 0.0) {
    let patch_ = step(0.80, hashCell(i32(floor(dot(p.xz, vec2f(0.89, 0.46)) / 3.7)), i32(floor(dot(p.xz, vec2f(-0.46, 0.89)) / 5.3)) + 77));
    let worn = mix(srgb(0.295, 0.292, 0.288), srgb(0.468, 0.463, 0.455), 0.35 * fine + 0.65 * mid) * mix(1.0, 0.80, patch_);
    var laid = worn * (1.0 + 0.55 * stones(p.xz, 0.015, 0.7, footprint) + 0.35 * stones(p.xz + 2.3, 0.028, 0.4, footprint));
    let crack = abs(noise(p.xz * 0.34 + 7.0) + 0.17 * noise(p.xz * 3.1) + 0.07 * noise(p.xz * 11.0) - 0.62);
    laid *= 1.0 - 0.5 * (1.0 - smoothstep(0.001, 0.004 + footprint * 0.22, crack)) * smoothstep(0.42, 0.55, broadly.y) * saturate(0.03 / max(footprint, 0.001));
    // The last hand's breadth of it has crumbled, and earth has washed over that
    let edge = 1.0 - smoothstep(0.02, 0.26, cover.y + (mid - 0.5) * 0.5);
    color = mix(color, mix(laid, laid * vec3f(0.78, 0.70, 0.60), edge), road);
    id = mix(id, 0.0, road);
  }

  let made = max(trail, max(slab, road));
  // Feet keep the middle of a path clear. What comes down gathers along its edges, in drifts, thickest
  // under the trees.
  let strewn_ = 0.035 + 0.13 * shade + 0.14 * trail + (0.10 + 0.55 * shade) * exp(-pow((inside - 0.05) / 0.30, 2.0));
  let drift = smoothstep(0.30, 0.68, 0.5 * mid + 0.5 * broad + 0.22 * shade);
  let litter = fallen(p.xz, saturate(strewn_ * mix(0.35, 1.15, drift)) * made * (1.0 - 0.6 * water), footprint);
  color = mix(color, litter.rgb, litter.a * 0.92);
  id = mix(id, id + 0.22, litter.a * made);

  // Everything is darker for being wet, and standing water shows the sky
  let film = max(road * 0.36, max(slab * 0.26, trail * 0.10));
  // Leaves and bare earth drink it, and shine a little all the same
  let wild = 1.0 - made;
  let drunk = wild * max(0.40 + 0.35 * bared, soaked);
  color *= mix(vec3f(1.0), vec3f(0.60), max(film, 0.20)) * mix(vec3f(1.0), vec3f(0.64, 0.61, 0.58), drunk);
  color = mix(color, color * vec3f(0.50, 0.50, 0.52), puddle * wild);
  color = mix(color, color * vec3f(0.46, 0.48, 0.50), water * (1.0 - litter.a));
  out.color = color;
  out.id = mix(id, id + 0.3, water * made);
  out.n = normalize(n + vec3f(tilt.x, 0.0, tilt.y) * (1.0 - water));
  let sheen = wild * max(puddle, max(0.05 + 0.13 * bared, 0.34 * soaked) * (0.35 + 1.3 * fine));
  out.gloss = max(max(max(film * (0.6 + 0.8 * mid), water), sheen), 0.12 * waterline * max(bed, slab)) * (1.0 - litter.a);
  let near = (1.0 - smoothstep(9.0, 24.0, away)) * onPaper();
  if (near > 0.0) {
    let rings = max(ripples(p.xz, 0.44, 0, footprint), ripples(p.xz + 0.31, 0.62, 400, footprint));
    out.wet = rings * near * (0.34 + 0.3 * water) * mix(1.0, made, frame.painting.y);
  }
  return out;
}

@fragment
fn landFragment(in: LandOut) -> SceneOut {
  return paintLand(in);
}

/** The same for what may be in the way. */
@fragment
fn nearLandFragment(in: LandOut) -> LeafOut {
  let solid = solidAt(in.world, BUILT);
  let left = leftOf(in.clip.xy, solid);
  if (left == 0u) { discard; }
  return keepOnly(paintLand(in), left, solid);
}

fn paintLand(in: LandOut) -> SceneOut {
  let p = in.world;
  let flat = normalize(cross(dpdx(p), dpdy(p)));
  let footprint = max(length(dpdx(p.xz)), length(dpdy(p.xz)));
  let away = distance(frame.camera.xyz, p);
  let toEye = (frame.camera.xyz - p) / away;
  var it: Lit;
  it.n = normalize(in.normal);
  if (dot(it.n, toEye) < 0.0 && in.kind != GROUND) { it.n = -it.n; }
  // Next to nothing lights the underside of anything
  it.open = select(1.0, 0.45, it.n.y < -0.35);
  it.thin = 0.0;
  it.wander = cloudy(p.xz * 3.1 + p.y * 2.7);
  var grain = 0.0;
  if (in.kind != GROUND) { grain = cloudy(vec2f(p.x + p.z, p.y * 1.3) * 2.6); }
  var id = 6.0 + f32(in.kind) * 1.7;
  var wet = 0.0;
  var gloss = 0.0;
  var glow = vec3f(0.0);
  var normal = it.n;

  switch in.kind {
    case GROUND: {
      let ground = layGround(p, it.n, away, footprint);
      it.color = ground.color;
      it.n = ground.n;
      it.open = 1.0 - 0.42 * textureSampleLevel(damps, smoothly, mapUv(p.xz), 0.0).g;
      id = ground.id;
      wet = ground.wet;
      gloss = ground.gloss;
      normal = ground.n * 0.35;
      // The child's feet are in the wet, and take a little of the light
      let q = p.xz - frame.child.xz;
      let under = exp(-dot(q, q) * 16.0) * step(abs(p.y - frame.child.y), 0.3);
      wet += 0.16 * under;
      it.open *= 1.0 - 0.5 * under;
    }
    case ROCK: {
      let high = p.y - in.mark.y + (grain - 0.5) * 0.04;
      let splashed = smoothstep(0.12, 0.60, splashedAt(p) * (0.5 + grain));
      let dry = smoothstep(0.01, 0.12, high) * (1.0 - 0.92 * splashed);
      let face = flat * sign(dot(flat, toEye));
      it.n = normalize(mix(it.n, face, 0.28));
      // The ice left them here: gneiss and granite, gray for the most part and some a little pink, and the
      // brown sandstone of the shore across the river
      let tint = fract(in.mark.x * 2.0);
      let stone = mix(mix(srgb(0.32, 0.312, 0.30), srgb(0.47, 0.455, 0.43), smoothstep(0.0, 0.7, tint)), srgb(0.47, 0.385, 0.33), smoothstep(0.72, 0.95, tint));
      let seam = noise(vec2f(p.x - p.z, p.y * 3.4 + p.z) * 8.0 + grain * 3.0);
      let facet = 0.65 + 0.43 * smoothstep(0.41, 0.54, grain + (seam - 0.5) * 0.23) + 0.18 * it.wander;
      let light = smoothstep(0.62, 0.74, it.wander * 0.61 + seam * 0.39) * saturate(it.n.y);
      it.color = mix(stone * facet, srgb(0.58, 0.57, 0.53), light * 0.4);
      if (footprint < 0.05) {
        let streak = noise3(p * vec3f(4.7, 6.1, 4.7));
        let vein = abs(fract(dot(p, vec3f(1.4, 5.8, -0.7)) + 0.62 * streak + 0.125 * seam) - 0.5);
        let speck = noise3(p * 44.0);
        let near = 1.0 - smoothstep(0.014, 0.05, footprint);
        it.color *= 1.0 + near * (0.70 * (speck - 0.5) + 0.34 * (streak - 0.5));
        it.color += near * (1.0 - smoothstep(0.012, 0.059, vein)) * smoothstep(0.60, 0.80, streak) * vec3f(0.030, 0.029, 0.027);
      }
      // The rain runs off it, and leaves it darker on top than under its brow
      it.color *= mix(vec3f(0.27, 0.30, 0.30), vec3f(0.84 - 0.20 * saturate(it.n.y)), dry);
      let moss = wetMoss(p, p.y - in.mark.y, normalize(in.normal), in.mark.x, footprint);
      it.color = mix(it.color, moss.rgb, moss.a);
      it.open = 0.57 + 0.43 * dry;
      gloss = max((1.0 - dry) * mix(0.05, 0.46, smoothstep(0.35, 0.9, it.n.y)), 0.20 * saturate(it.n.y)) * (1.0 - 0.87 * moss.a);
      id += 0.62 * tint;
    }
    // Only for a picture too small to show anything in it. See water.wgsl.
    case POND: {
      it.color = srgb(0.30, 0.285, 0.18);
      id = CREEK_ID;
    }
    case TIMBER: {
      let isPole = in.mark.x > 0.48;
      let own = select(in.mark.x / 0.45, (in.mark.x - 0.5) / 0.4, isPole);
      // Boards that feet have worn, and poles with their bark off, gone silver and streaked with green
      var wood = mix(srgb(0.30, 0.25, 0.205), srgb(0.47, 0.41, 0.34), own);
      let run = normalize(vec2f(DECK_B.x - DECK_A.x, DECK_B.z - DECK_A.z));
      let across = dot(p.xz, vec2f(-run.y, run.x));
      let near = 1.0 - smoothstep(0.012, 0.06, footprint);
      if (isPole) {
        let round = atan2(dot(in.normal, vec3f(-run.y, 0.0, run.x)), in.normal.y + 0.3 * dot(in.normal.xz, run));
        let lines = noise(vec2f(round * 7.0 + own * 40.0, in.mark.y * 1.6)) * 0.6 + noise(vec2f(round * 19.0, in.mark.y * 3.1 + own * 9.0)) * 0.4;
        wood = mix(srgb(0.27, 0.23, 0.195), srgb(0.55, 0.50, 0.43), 0.25 + 0.5 * own) * mix(1.0, mix(0.70, 1.22, lines), near);
        let split = abs(noise(vec2f(round * 3.0 + own * 17.0, in.mark.y * 0.7)) - 0.5);
        wood *= 1.0 - 0.5 * near * (1.0 - smoothstep(0.01, 0.035, split));
        wood = mix(wood, srgb(0.27, 0.32, 0.17), 0.45 * smoothstep(0.52, 0.70, grain) * saturate(0.4 - it.n.y * 0.4 - 0.3 * it.n.z));
      } else {
        let lines = noise(vec2f(dot(p.xz, run) * 55.0 + own * 20.0, across * 1.7 + own * 31.0));
        wood *= mix(1.0, mix(0.72, 1.16, lines), near) * mix(0.86, 1.08, grain);
        // Nails, two rows to a side
        wood = mix(wood, srgb(0.16, 0.12, 0.10), 0.5 * smoothstep(0.62, 0.78, noise(p.xz * 2.3)));
      }
      it.color = wood * mix(0.86, 0.66, saturate(it.n.y));
      gloss = select(0.34, 0.16, isPole) * saturate(it.n.y);
      wet = 0.3 * saturate(it.n.y) * ripples(p.xz, 0.4, 900, footprint) * (1.0 - smoothstep(6.0, 18.0, away)) * onPaper();
      id += in.mark.x * 1.2;
    }
    // Painted black, and beaded with rain
    case STEEL: {
      it.color = srgb(0.115, 0.12, 0.125) * mix(0.8, 1.35, grain);
      it.color = mix(it.color, srgb(0.33, 0.19, 0.12), 0.35 * smoothstep(0.66, 0.78, noise(vec2f(p.x + p.z, p.y) * 9.0) * 0.6 + 0.4 * grain));
      if (in.mark.x > 0.35) { it.color = mix(srgb(0.30, 0.29, 0.28), srgb(0.46, 0.45, 0.43), grain); }
      gloss = 0.24;
    }
    // Slats of a bench, varnished once
    case SLAT: {
      let lines = noise(vec2f(dot(p.xz, vec2f(0.8, 0.6)) * 2.2 + in.mark.y * 31.0, p.y * 60.0 + dot(p.xz, vec2f(-0.6, 0.8)) * 44.0));
      it.color = mix(srgb(0.29, 0.215, 0.15), srgb(0.45, 0.35, 0.25), in.mark.x) * mix(0.76, 1.14, lines);
      gloss = 0.3 * saturate(it.n.y);
      id += in.mark.x * 0.5;
    }
    case LINER: {
      it.color = srgb(0.17, 0.175, 0.18) * mix(0.7, 1.4, noise(vec2f(atan2(in.normal.z, in.normal.x) * 6.0, p.y * 4.0)));
      it.thin = 0.12;
      gloss = 0.3;
    }
    case BARK: {
      // A trunk that lies in the leaves. The longer it has, the less bark there is on it and the more moss
      let old = in.mark.x;
      let axis = dot(in.normal, vec3f(0.0, 1.0, 0.0));
      let turn = atan2(in.normal.x + in.normal.z, axis);
      let near = 1.0 - smoothstep(0.012, 0.07, footprint);
      let ridges = noise(vec2f(turn * 6.0, in.mark.y * 1.3)) * 0.6 + noise(vec2f(turn * 15.0 + 3.0, in.mark.y * 3.4)) * 0.4;
      let bark = mix(srgb(0.21, 0.175, 0.15), srgb(0.38, 0.33, 0.28), mix(0.45, smoothstep(0.32, 0.62, ridges), near));
      let bare = mix(srgb(0.37, 0.29, 0.20), srgb(0.54, 0.45, 0.33), ridges);
      let off = smoothstep(0.02, 0.10, noise(vec2f(turn * 0.9 + 5.0, in.mark.y * 0.7)) - (1.02 - 0.85 * old));
      it.color = mix(bark, bare, off);
      let moss = smoothstep(0.50, 0.66, cloudy(p.xz * 2.6 + p.y) + 0.22 * it.n.y + 0.46 * old - 0.33);
      it.color = mix(it.color, mix(srgb(0.19, 0.235, 0.10), srgb(0.41, 0.455, 0.215), ridges), (0.45 + 0.4 * old) * moss);
      it.color *= 0.82;
      gloss = 0.10 * saturate(it.n.y) * (1.0 - moss);
      id += old * 0.6;
    }
    case SAWN: {
      // Rings, a dark heart, and the splits that run out from it
      let rings = noise(vec2f(in.mark.y * 95.0, 3.0 + 0.8 * grain));
      let near = 1.0 - smoothstep(0.006, 0.03, footprint);
      it.color = mix(srgb(0.58, 0.46, 0.31), srgb(0.36, 0.31, 0.26), in.mark.x) * mix(1.0, mix(0.78, 1.12, rings), near) * mix(0.75, 1.0, smoothstep(0.0, 0.10, in.mark.y)) * 0.85;
      gloss = 0.12 * saturate(it.n.y);
    }
    default: {}
  }
  // Under a cloud a shadow on the ground is only a dimmer place. When the sun is out the leaves draw themselves on it
  it.sun = sunAt(p, flat * sign(dot(flat, toEye))) * mix(select(0.7, 0.45, in.kind == GROUND), 1.0, smoothstep(0.25, 1.0, frame.detail.z));
  // Even the glow of the wet is less in the shadow of the child
  let under = underChild(p) * step(0.5, it.n.y);
  it.open *= 1.0 - under;
  it.color *= 1.0 - 0.45 * under;
  gloss *= 1.0 - 0.6 * under;
  var out: SceneOut;
  out.color = vec4f(haze(lightUp(p, it) + glow, p), wet);
  out.surface = vec4f(normal.xz, id, 1.0 / in.clip.w);
  out.velocity = motionVector(in.clip.xy, in.previous);
  out.gloss = vec2f(gloss, step(0.75, it.n.y));
  return out;
}

/**
 * The mesh of the fences: black wire, welded into squares of five centimeters. It is finer than a pixel from
 * a few steps off, so this works out how much of each pixel there is wire in.
 */
struct WireOut {
  @builtin(position) clip: vec4f,
  @location(0) world: vec3f,
  @location(1) normal: vec3f,
  // Meters along the fence, and up from the foot of it
  @location(2) mesh: vec2f,
};

@vertex
fn wireVertex(@location(0) position: vec3f, @location(1) normal: vec3f, @location(2) mark: vec2f) -> WireOut {
  return WireOut(project(position), position, normal, vec2f(mark.y, fract(mark.x) / 0.98 * WIRE_HIGH));
}

/** How much of a stretch of x there are lines in, that lie one to a unit and are so wide. */
fn linesIn(x: f32, wide: f32, stretch: f32) -> f32 {
  let a = x - 0.5 * stretch;
  let b = x + 0.5 * stretch;
  return (floor(b) * wide + min(fract(b), wide) - floor(a) * wide - min(fract(a), wide)) / stretch;
}

@fragment
fn wireFragment(in: WireOut) -> SceneOut {
  const APART = 0.0508;
  const THICK = 0.0036;
  let q = in.mesh / APART;
  let pixel = max(fwidth(q), vec2f(1e-4));
  let toEye = normalize(frame.camera.xyz - in.world);
  // Seen along the fence they stand closer together than they are thick
  let square = max(abs(dot(toEye, normalize(in.normal))), 0.05);
  let lines = vec2f(linesIn(q.x, min(THICK / (APART * square), 0.9), pixel.x), linesIn(q.y, THICK / APART, pixel.y));
  let cover = 1.0 - (1.0 - lines.x) * (1.0 - lines.y);
  // Drops hang in the squares, and have the sky in them
  let bead = step(0.86, hashCell(i32(floor(q.x)), i32(floor(q.y)) + 5)) * smoothstep(0.35, 0.05, max(pixel.x, pixel.y))
    * smoothstep(0.17, 0.10, length(fract(q) - vec2f(0.5, 0.93)));
  let far = 1.0 / in.clip.w;
  if (textureLoad(beneath, vec2i(in.clip.xy), 0).w < far * 0.998 - 0.01) { discard; }
  var out: SceneOut;
  let color = mix(srgb(0.10, 0.105, 0.11) * SKYLIGHT, SKYLIGHT * 0.8, max(0.06, bead));
  out.color = vec4f(haze(color, in.world), max(cover, 0.7 * bead) * solidAt(in.world, LEAFY));
  return out;
}

struct PrintOut {
  @builtin(position) clip: vec4f,
  @location(0) sole: vec2f,
  @location(1) @interpolate(flat) age: f32,
};

@vertex
fn printVertex(
  @location(0) place: vec4f,
  // How far it has washed out, from 0 to 1, and which foot
  @location(1) state: vec2f,
  @builtin(vertex_index) vertex: u32
) -> PrintOut {
  let corner = vec2f(f32(vertex & 1u), f32(vertex >> 1u)) * 2.0 - 1.0;
  let q = corner * 0.26;
  let s = sin(place.w);
  let c = cos(place.w);
  var out: PrintOut;
  // y runs towards the toe, which is towards negative z before it is turned
  var world = vec3f(place.x + c * q.x - s * q.y, place.y, place.z - s * q.x - c * q.y);
  world.y = max(place.y, floorAt(world.xz)) + 0.012;
  out.sole = vec2f(q.x * mix(1.0, -1.0, state.y), q.y);
  out.age = state.x;
  out.clip = frame.viewProjection * vec4f(world, 1.0);
  return out;
}

@fragment
fn printFragment(in: PrintOut) -> SceneOut {
  // The sole of a boot runs from 6 cm behind the ankle to 14 in front of it
  let p = in.sole + (noise(in.sole * 70.0) - 0.5) * 0.006;
  let ball = length((p - vec2f(0.003, 0.083)) / vec2f(0.047, 0.066));
  let heel = length((p - vec2f(-0.002, -0.034)) / vec2f(0.040, 0.034));
  let print = 1.0 - smoothstep(0.88, 1.04, min(ball, heel));
  let tread = 0.66 + 0.34 * smoothstep(-0.3, 0.3, sin(p.y * 360.0));
  // The wet it squeezed out runs a little way round it, and a ring goes out as it lands
  let round = length((p - vec2f(0.0, 0.04)) * vec2f(1.25, 1.0));
  let soaked = 0.36 * (1.0 - smoothstep(0.085, 0.17, round + (noise(in.sole * 28.0) - 0.5) * 0.07));
  let since = in.age * 48.0;
  let ring = (1.0 - smoothstep(0.0, 0.007, abs(round - 0.07 - since * 0.26))) * saturate(1.0 - since * 1.7);
  let left = pow(1.0 - in.age, 1.4);
  var out: SceneOut;
  out.color = vec4f(0.0, 0.0, 0.0, max(print * tread, soaked) * left + 0.5 * ring);
  return out;
}
