// The frame uniform, the map of the land and the noise every pass shares. The constants from
// index.ts are put in ahead of this.

const TAU = 6.28318530718;

struct Frame {
  // Drawn with. Shifted by a fraction of a pixel where the frame is upscaled.
  viewProjection: mat4x4f,
  // Without that shift: from the screen back to the world, last frame's, and this one's.
  inverseViewProjection: mat4x4f,
  previousViewProjection: mat4x4f,
  steadyViewProjection: mat4x4f,
  // The eye, and the time in seconds in w
  camera: vec4f,
  // The size the scene is drawn at, then the near and far planes
  viewport: vec4f,
  // The size of the canvas, then the shift in pixels
  display: vec4f,
  // Where the child stands, and how tall
  child: vec4f,
  // How far along the lines, the color and the child are, from 0 to 1, then metres walked
  painting: vec4f,
  // The way to the sun, and how hard the wind blows
  sun: vec4f,
  // How many times further off things are taken to be when choosing how much of each to draw, and
  // how far off less begins to be drawn, in metres. Then how far the sun is out from behind the clouds.
  detail: vec4f,
  // From the world to each of the sun's shadow maps: near the child, further off, and of the child alone
  sunViews: array<mat4x4f, CLOSE_VIEW + 1u>,
  // Balls that stand for the child where the rain hits: hood, shoulders, forearms, toes
  rained: array<vec4f, RAINED>,
  parts: array<mat4x4f, PARTS>,
  previousParts: array<mat4x4f, PARTS>,
};

@group(0) @binding(0) var<uniform> frame: Frame;
// The height of the ground at every whole metre, and whether it is laid finely there. See banks.ts.
@group(0) @binding(1) var heights: texture_2d<f32>;
// How far inside the edge of the woodchips, the asphalt, the slabs of the beach and the bed of any water
// each point is
@group(0) @binding(2) var covers: texture_2d<f32>;
// Greenness, tree cover, thickness of the grass and the height of the nearest water
@group(0) @binding(3) var damps: texture_2d<f32>;
// The color of the ground from the air
@group(0) @binding(4) var tones: texture_2d<f32>;
// The stream, in cells of which there are FINE to a metre: its depth, its speed to the east and to the south and
// how white it is, then its slope, the scum on it and how wet the ground is, and how high it stands. See froth.wgsl.
@group(0) @binding(5) var currents: texture_2d<f32>;
@group(0) @binding(6) var films: texture_2d<f32>;
@group(0) @binding(7) var smoothly: sampler;
@group(0) @binding(8) var levels: texture_2d<f32>;

/** A color as it is picked on screen, in linear light. */
fn srgb(r: f32, g: f32, b: f32) -> vec3f {
  return pow(vec3f(r, g, b), vec3f(2.2));
}

fn luminance(c: vec3f) -> f32 {
  return dot(c, vec3f(0.2126, 0.7152, 0.0722));
}

fn mixBits(v: u32) -> u32 {
  var h = v;
  h = (h ^ (h >> 16u)) * 0x7feb352du;
  h = (h ^ (h >> 15u)) * 0x846ca68bu;
  return h ^ (h >> 16u);
}

fn hashCell(x: i32, y: i32) -> f32 {
  return f32(mixBits((bitcast<u32>(x) * 0x9e3779b1u) ^ mixBits(bitcast<u32>(y))) >> 8u) / 16777216.0;
}

fn hash1(n: u32) -> f32 {
  return f32(mixBits(n) >> 8u) / 16777216.0;
}

fn blend4(a: f32, b: f32, c: f32, d: f32, f: vec2f) -> f32 {
  let s = f * f * (3.0 - 2.0 * f);
  return mix(mix(a, b, s.x), mix(c, d, s.x), s.y);
}

/** Smooth noise from 0 to 1, on a grid of whole numbers. */
fn noise(p: vec2f) -> f32 {
  let i = vec2i(floor(p));
  return blend4(
    hashCell(i.x, i.y), hashCell(i.x + 1, i.y),
    hashCell(i.x, i.y + 1), hashCell(i.x + 1, i.y + 1), fract(p));
}

/** The same in three dimensions, for what goes all the way round the sky. */
fn noise3(p: vec3f) -> f32 {
  let layer = floor(p.z);
  let f = p.z - layer;
  let low = noise(p.xy + layer * vec2f(37.0, 17.0));
  let high = noise(p.xy + (layer + 1.0) * vec2f(37.0, 17.0));
  return mix(low, high, f * f * (3.0 - 2.0 * f));
}

/** Three octaves of it. */
fn cloudy(p: vec2f) -> f32 {
  return dot(octaves(p), OCTAVES);
}

const OCTAVES = vec3f(0.57, 0.29, 0.14);

/** The same, before they are added up, for what goes by one of them alone. */
fn octaves(p: vec2f) -> vec3f {
  return vec3f(noise(p), noise(p * 2.13 + 17.0), noise(p * 4.37 + 41.0));
}

/** Where a point of the ground is on the maps of the land. */
fn mapUv(p: vec2f) -> vec2f {
  return (p - AREA.xy) / AREA.zw;
}

fn groundAt(p: vec2f) -> f32 {
  let q = clamp(p - AREA.xy, vec2f(0.0), AREA.zw - 1.001);
  let i = vec2i(floor(q));
  let f = fract(q);
  let top = mix(textureLoad(heights, i, 0).r, textureLoad(heights, i + vec2i(1, 0), 0).r, f.x);
  let below = mix(textureLoad(heights, i + vec2i(0, 1), 0).r, textureLoad(heights, i + vec2i(1, 1), 0).r, f.x);
  return mix(top, below, f.y);
}

/** The height of what the rain lands on, which is the bridge where there is one. */
fn floorAt(p: vec2f) -> f32 {
  let run = DECK_B.xz - DECK_A.xz;
  let t = dot(p - DECK_A.xz, run) / dot(run, run);
  if (t > 0.0 && t < 1.0 && distance(p, DECK_A.xz + run * t) < DECK_HALF) {
    return mix(DECK_A.y, DECK_B.y, t) + DECK_RISE * 4.0 * t * (1.0 - t);
  }
  return groundAt(p);
}

/** The height of the water near a point, and far below ground where there is none. In step with markWaterline. */
fn creekLevel(p: vec2f) -> f32 {
  return (textureSampleLevel(damps, smoothly, mapUv(p), 0.0).a - 0.5) * LEVELS;
}

/** Whether a cell of the stream has water in it that is worked out. Around those it is told how high the pool is. */
const STILL = 50.0;

struct Current {
  depth: f32,
  speed: vec2f,
  white: f32,
  slope: vec2f,
  scum: f32,
  // How wet the ground is there
  soak: f32,
};

/** What the stream does at a point, and nothing anywhere else. */
fn currentAt(p: vec2f) -> Current {
  let uv = (p - FLOW.xy) / FLOW.zw;
  if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0))) { return Current(); }
  let a = textureSampleLevel(currents, smoothly, uv, 0.0);
  let b = textureSampleLevel(films, smoothly, uv, 0.0);
  return Current(a.x, a.yz, a.w, b.xy, b.z, b.w);
}

/** How wet the stream keeps what is at a point, from 0 to 1. It splashes no higher than one's knee. */
fn splashedAt(p: vec3f) -> f32 {
  let soak = currentAt(p.xz).soak;
  if (soak <= 0.0) { return 0.0; }
  let level = textureLoad(levels, vec2i((p.xz - FLOW.xy) * FINE), 0).r;
  return soak * (1.0 - smoothstep(0.10, 0.42, p.y - level));
}

/**
 * How deep the rain stands on what people walk on, from 0 to 1. Cover is how far inside the woodchips, the
 * asphalt and the slabs a point is, and broad and mid are cloudy() there, at BROAD and MID.
 * In step with puddleAt in ground.ts.
 */
fn poolAt(cover: vec3f, broad: f32, mid: f32) -> f32 {
  let trail = smoothstep(-0.08, 0.16, cover.x + (mid - 0.5) * 0.7);
  let slab = smoothstep(-0.03, 0.03, cover.z);
  let road = smoothstep(-0.03, 0.03, cover.y);
  // Woodchips drink most of it. Old asphalt has sunk in places, and the slabs are worn into hollows
  let onTrail = trail * smoothstep(0.73, 0.79, broad * 0.7 + 0.3 * mid);
  let onSlab = slab * smoothstep(0.56, 0.64, broad * 0.5 + 0.5 * mid);
  let onRoad = road * smoothstep(0.62, 0.665, broad * 0.75 + 0.25 * mid);
  return max(max(onTrail * (1.0 - slab), onSlab) * (1.0 - road), onRoad);
}

// From light to the colors of the picture. It is a gray day: shade goes a little to blue, and nothing to gold.
fn develop(light: vec3f) -> vec3f {
  let x = max(light, vec3f(0.0)) * 0.74;
  let c = saturate(x * (2.51 * x + 0.03) / (x * (2.43 * x + 0.59) + 0.14));
  let l = luminance(c);
  let toned = mix(vec3f(l), c, 1.02);
  let shaded = mix(toned, vec3f(0.044, 0.052, 0.060), 0.20 * pow(1.0 - l, 4.0));
  return saturate(shaded * mix(vec3f(0.985, 1.0, 1.02), vec3f(1.0, 1.0, 0.985), smoothstep(0.08, 0.6, l)));
}

/** Which thing the water of the creek is, by the number that every surface is drawn with. */
const CREEK_ID = 2.4;

/** The maps keep distances from an edge as a byte. This gives them back in metres. */
fn fromEdge(v: vec4f) -> vec4f {
  return (v - 0.5) * 8.0;
}

/**
 * How thickly grass stands, from bare ground at 0 to a full stand at 1. The large patches are the real ones,
 * seen from the air, and the small ones are made up, of patchesAt. In the woods there is none: what comes up
 * through the leaves there is planted one by one. Inside is how far in from the edge of a path this is, in metres.
 */
fn swardAt(patches: vec3f, inside: f32, damp: vec3f) -> f32 {
  let open = smoothstep(0.02, 0.30, damp.b);
  let own = damp.b * 1.12 + (dot(patches - 0.5, vec3f(0.5, 0.7, 0.45)) - 0.10 * damp.g) * open;
  // Feet keep the ground along a path bare, further out in some places than in others
  let wide = patches.x * 0.75 + patches.y * 0.25;
  let verge = smoothstep(-0.2 - 2.2 * wide * wide, 0.1, inside) * (1.0 - 0.55 * smoothstep(0.45, 0.8, damp.r));
  return mix(saturate(own - verge * 0.95) * open, 1.0, smoothstep(0.5, 0.75, damp.r) * (1.0 - verge));
}

/** Patches of six metres, of a step or two, and of a tuft. layGround takes them out of noise it has. */
fn patchesAt(p: vec2f) -> vec3f {
  return vec3f(noise(p * BROAD), noise(p * BROAD * 4.37 + 41.0), noise((p * MID + 57.0) * 2.13 + 17.0));
}

/** How fine the noise is that lays the ground. */
const BROAD = 0.16;
const MID = 1.3;

/** Turns a point round the y axis. */
fn spun(p: vec3f, angle: f32) -> vec3f {
  let s = sin(angle);
  let c = cos(angle);
  return vec3f(c * p.x + s * p.z, p.y, c * p.z - s * p.x);
}

/** How the air pushes at a point: long gusts that travel, and a quick flutter. */
fn windAt(p: vec3f) -> vec3f {
  let time = frame.camera.w;
  let gust = noise(p.xz * 0.055 - vec2f(time * 0.55, time * 0.2)) - 0.35;
  let flutter = sin(time * 5.1 + p.x * 2.3 + p.y * 3.1) + sin(time * 3.7 + p.z * 2.9 - p.y * 1.7);
  return vec3f(gust * 1.3 + 0.10 * flutter, 0.05 * flutter, gust * 0.5 + 0.07 * flutter) * frame.sun.w;
}

// The colors of a day of rain in May, as light: the cloud overhead, and where it comes down to the trees.
const CLOUD = vec3f(0.62, 0.70, 0.79);
const LOW_CLOUD = vec3f(0.86, 0.92, 0.95);
const DARK_CLOUD = vec3f(0.36, 0.42, 0.49);
const SHEEN = vec3f(1.42, 1.34, 1.18);
// What of it gets to things
const SKYLIGHT = vec3f(0.80, 0.88, 0.97);

/**
 * The sky that wet things have in them: one gray cloud from side to side, lightest low down where there is
 * the most mist, and where the sun is behind it.
 */
fn clearSky(dir: vec3f) -> vec3f {
  let near = saturate(dot(dir, frame.sun.xyz));
  let color = mix(LOW_CLOUD, CLOUD, smoothstep(-0.02, 0.55, dir.y));
  return mix(color, SHEEN, (0.10 + 0.34 * frame.detail.z) * near * near * near);
}

/** The pale place where the sun is, behind thin cloud. It is never seen itself. */
fn sunburst(dir: vec3f) -> vec3f {
  let near = saturate(dot(dir, frame.sun.xyz));
  let out_ = frame.detail.z;
  return vec3f(0.30, 0.28, 0.23) * out_ * pow(near, 26.0) + vec3f(0.62, 0.58, 0.48) * out_ * out_ * pow(near, 190.0);
}

/**
 * The light of the air between here and there, gray with rain and with the breath of the woods, and how
 * much it hides of what is behind it.
 */
fn airTo(p: vec3f) -> vec4f {
  let ray = p - frame.camera.xyz;
  let away = length(ray);
  let toward = saturate(dot(ray / max(away, 0.001), frame.sun.xyz));
  let thick = airOver(away, toward);
  return vec4f(airToward(toward) * thick, thick);
}

/** A color as it is seen through that air. */
fn haze(color: vec3f, p: vec3f) -> vec3f {
  let air = airTo(p);
  return color * (1.0 - air.a) + air.rgb;
}

/** The color of that air, by how nearly it is looked through toward the sun. It is that of the foot of the sky. */
fn airToward(toward: f32) -> vec3f {
  return mix(vec3f(0.66, 0.735, 0.765), vec3f(0.98, 0.98, 0.93), toward * toward * toward * mix(0.25, 0.8, frame.detail.z));
}

/** How much so many meters of it hide. */
fn airOver(away: f32, toward: f32) -> f32 {
  return min(1.0 - exp(-max(away - 4.0, 0.0) * mix(0.0056, 0.0066, toward * toward)), 0.95);
}

/** How much of a pixel is the child, by its number. Everything else has one under 55, and leaves have one under nothing. */
fn childCover(id: f32) -> f32 {
  return smoothstep(0.25, 0.75, (id - 45.0) / 55.0);
}

/** The number of a blade of grass. It is next to that of the ground, so that no line is drawn between them. */
const GRASS_ID = 0.71;
const WOOD_ID = 36.0;

/**
 * The number of what is only half there. It is so far under all others that the least trace of it shows among them, and
 * four of it are still no more than half a float holds.
 */
const FADED_ID = -16000.0;

fn isGrass(id: f32) -> bool {
  return abs(id - GRASS_ID) < 0.007;
}

/** A color, or the light from one, where the sky hardly gets in: a deeper, bluer one of the same. */
fn inNook(color: vec3f, much: f32) -> vec3f {
  let hue = color / max(max(color.r, max(color.g, color.b)), 0.001);
  return color * (1.0 - (1.0 - mix(vec3f(0.10, 0.11, 0.18), hue, 0.22)) * much);
}

struct ScreenOut {
  @builtin(position) clip: vec4f,
  @location(0) uv: vec2f,
};

/** A triangle that covers the screen, for the passes that work on the whole picture. */
fn cornerOfScreen(vertex: u32) -> ScreenOut {
  var out: ScreenOut;
  let corner = vec2f(f32((vertex << 1u) & 2u), f32(vertex & 2u));
  out.clip = vec4f(corner * 2.0 - 1.0, 0.0, 1.0);
  out.uv = vec2f(corner.x, 1.0 - corner.y);
  return out;
}

/**
 * How far the lines and the color have to come to get to a point, which is so far off that way. They spread from the
 * child's feet, along the ground before they climb. In the end they are everywhere.
 */
fn frontAt(p: vec3f, dir: vec3f, away: f32) -> f32 {
  let distant = smoothstep(100.0, 200.0, away);
  let spread = length(p.xz - frame.child.xz) + 1.15 * max(p.y - frame.child.y, 0.0) * (1.0 - distant)
    + 700.0 * max(dir.y, 0.0) * distant;
  let runs = mix(
    0.5 * noise((p.xz + p.y * 0.7) * 0.25) + 0.32 * noise((p.xz - p.y) * 0.88) + 0.18 * noise(p.xz * 3.75),
    0.6 * noise(dir.xy * 9.0) + 0.4 * noise(dir.xy * 31.0), distant);
  return spread * (RUNNING + 0.9 * runs) + 0.6 * runs;
}

/** How much darker the finished picture is toward its corners. */
fn inCorners(uv: vec2f) -> f32 {
  let corner = uv - 0.5;
  return 0.42 * smoothstep(0.18, 0.62, dot(corner, corner) * 1.35);
}

/** The way the eye looks through a point of the screen. */
fn lookThrough(uv: vec2f) -> vec3f {
  let ndc = vec2f(uv.x, 1.0 - uv.y) * 2.0 - 1.0;
  let far = frame.inverseViewProjection * vec4f(ndc, 1.0, 1.0);
  return normalize(far.xyz / far.w - frame.camera.xyz);
}

/** The way the eye faces, which is the fourth row of its view. */
fn facing() -> vec3f {
  return vec3f(frame.steadyViewProjection[0].w, frame.steadyViewProjection[1].w, frame.steadyViewProjection[2].w);
}
