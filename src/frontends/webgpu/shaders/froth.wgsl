// What the water carries, once a frame: white water where it falls and breaks, the scum of small bubbles that is
// left of that and goes round and round in the eddies, and how wet the ground has been. The rest of the app
// reads the stream from the pictures that this makes of it.

struct Flow {
  step: f32,
  passed: f32,
  time: f32,
  pool: f32,
  eye: vec4f,
};

@group(0) @binding(0) var<uniform> flow: Flow;
@group(0) @binding(1) var<storage, read> terrain: array<vec2f>;
@group(0) @binding(2) var<storage, read> tiles: array<u32>;
@group(0) @binding(3) var<storage, read> waters: array<vec4f>;
// How white it is, how much scum there is on it, how wet it has been, and how much of the white is new
@group(0) @binding(4) var<storage, read> before: array<vec4f>;
@group(0) @binding(5) var<storage, read_write> after: array<vec4f>;
// Where the surface is. Beside the water that is just under the ground, for the two to meet in between.
@group(0) @binding(6) var levelsOut: texture_storage_2d<r32float, write>;
// The depth, the two speeds, and how white it is
@group(0) @binding(7) var currentsOut: texture_storage_2d<rgba16float, write>;
// The slope to the east and to the south, the scum, and how wet it has been
@group(0) @binding(8) var filmsOut: texture_storage_2d<rgba16float, write>;

const GRAVITY = 9.81;
/** As much water as shows. */
const SHOWS = 0.0015;
/** How many seconds white water stays white, what is left of it stays on the water, and the ground stays soaked. */
const WHITE_LASTS = 0.26;
const SCUM_LASTS = 5.0;
const SOAK_LASTS = 14.0;

fn at(cell: vec2i) -> u32 {
  return u32(cell.y * COLUMNS + cell.x);
}

/** How much each of four points in a row counts between the middle two, on a curve through all of them. */
fn curved(t: f32) -> vec4f {
  let s = t * t;
  let c = s * t;
  return vec4f(-0.5 * c + s - 0.5 * t, 1.5 * c - 2.5 * s + 1.0, -1.5 * c + 2.0 * s + 0.5 * t, 0.5 * c - 0.5 * s);
}

/** What was at a point between the cells. A curve goes through them, or all of it would soon be a blur. */
fn carried(from_: vec2f) -> vec2f {
  let base = floor(from_);
  let part = from_ - base;
  let across = curved(part.x);
  let down = curved(part.y);
  var sum = vec2f(0.0);
  var least = vec2f(1e6);
  var most = vec2f(-1e6);
  for (var j = 0; j < 4; j++) {
    for (var i = 0; i < 4; i++) {
      let v = before[at(vec2i(base) + vec2i(i, j) - 1)].xy;
      sum += v * across[i] * down[j];
      if ((i == 1 || i == 2) && (j == 1 || j == 2)) { least = min(least, v); most = max(most, v); }
    }
  }
  return clamp(sum, least, most);
}

@compute @workgroup_size(8, 8)
fn froth(@builtin(workgroup_id) group: vec3u, @builtin(local_invocation_id) id: vec3u) {
  let tile = tiles[group.x];
  let cell = vec2i(vec2u(tile & 0xffffu, tile >> 16u) + id.xy);
  let k = at(cell);
  let water = waters[k];
  let bed = terrain[k].x;
  let surface = water.x + bed;
  let isWet = water.x > SHOWS;
  let speed = water.yz;
  let fast = length(speed);

  // Its neighbors: how the surface leans, how the water gathers, and how high it stands beside a dry cell
  var slope = vec2f(0.0);
  var gathers = 0.0;
  var soaked = 0.0;
  var beside = vec2f(0.0);
  var ways = array<vec2i, 8>(vec2i(-1, 0), vec2i(1, 0), vec2i(0, -1), vec2i(0, 1), vec2i(-1, -1), vec2i(1, -1), vec2i(-1, 1), vec2i(1, 1));
  for (var i = 0; i < 8; i++) {
    let j = at(cell + ways[i]);
    let other = waters[j];
    let ground = terrain[j].x;
    if (other.x > SHOWS) {
      beside += vec2f(other.x + ground, 1.0);
      if (i < 4) {
        let way = vec2f(ways[i]);
        slope += way * (other.x + ground - surface);
        gathers -= dot(way, other.yz - speed);
      }
    }
    // It creeps up what is beside it, not far, and less far the steeper that is
    soaked = max(soaked, before[j].z * exp(-3.0 * max(bed - ground, 0.0)));
  }
  slope *= 0.5 * FINE;
  gathers *= 0.5 * FINE;

  let old = before[k];
  // Where the water that is here now was at the last frame. It goes through where it was halfway.
  let here = vec2f(cell);
  let halfway = here - 0.5 * flow.passed * FINE * speed;
  let past = here - flow.passed * FINE * waters[at(vec2i(round(halfway)))].yz;
  var white = 0.0;
  var scum = 0.0;
  var fresh = 0.0;
  if (isWet) {
    let came = carried(clamp(past, here - 3.0, here + 3.0));
    white = came.x;
    scum = came.y;
    // What it loses by falling, and by running into slower water, goes into bubbles
    let falling = max(0.0, -dot(speed, slope)) * GRAVITY;
    let breaking = max(0.0, gathers) * smoothstep(0.35, 1.1, fast + 0.12 * gathers);
    let p = (here + 0.5) / FINE;
    // It comes in bursts
    let burst = noise3(vec3f(p * 5.3 - speed * 0.05, flow.time * 3.1)) * 0.6 + 0.4 * noise3(vec3f(p * 13.0, flow.time * 7.0 + 9.0));
    let force = smoothstep(5.0, 18.0, falling) + smoothstep(2.6, 9.0, breaking);
    fresh = saturate(force * smoothstep(0.22, 0.62, burst + 0.18 * force));
    white += (1.0 - white) * (1.0 - exp(-7.0 * fresh * flow.passed));
    // Thin water clears at once
    let lasts = WHITE_LASTS * mix(0.45, 1.5, smoothstep(0.01, 0.16, water.x));
    white *= exp(-flow.passed / lasts);
    scum += (1.0 - scum) * (1.0 - exp(-0.22 * white * flow.passed));
    scum *= exp(-flow.passed / (SCUM_LASTS * mix(0.12, 1.0, smoothstep(0.01, 0.10, water.x))));
  } else {
    let left = exp(-flow.passed * 9.0);
    white = old.x * left;
    scum = old.y * left;
  }
  let spread = exp2(-1.0 / (FINE * 0.17));
  let soak = max(select(0.0, 1.0, isWet), max(old.z * exp(-flow.passed / SOAK_LASTS), soaked * spread));
  after[k] = vec4f(white, scum, select(soak, 0.0, soak < 0.01), fresh);

  var level = surface;
  if (!isWet) {
    level = bed - 0.05;
    if (beside.y > 0.0) { level = min(beside.x / beside.y, bed - 0.004); }
    slope = vec2f(0.0);
  }
  textureStore(levelsOut, cell, vec4f(level, 0.0, 0.0, 0.0));
  textureStore(currentsOut, cell, vec4f(select(0.0, water.x, isWet), speed, white));
  textureStore(filmsOut, cell, vec4f(slope, scum, soak));
}
