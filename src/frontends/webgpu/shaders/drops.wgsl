// What comes off white water: drops that fly up and fall back, and small rafts of bubbles that go off with the
// current. Each is thrown up somewhere it breaks just then, near the eye before it is anywhere else.

struct Flow {
  step: f32,
  passed: f32,
  time: f32,
  pool: f32,
  eye: vec4f,
};

struct Drop {
  // The last of these is how many seconds it has left
  place: vec4f,
  // and of these how large it is. That is less than nothing for one that is afloat.
  speed: vec4f,
};

@group(0) @binding(0) var<uniform> flow: Flow;
@group(0) @binding(1) var<storage, read> terrain: array<vec2f>;
@group(0) @binding(2) var<storage, read> tiles: array<u32>;
@group(0) @binding(3) var<storage, read> waters: array<vec4f>;
@group(0) @binding(4) var<storage, read> froths: array<vec4f>;
@group(0) @binding(5) var<storage, read_write> drops: array<Drop>;

/** Places that one which is to be thrown up looks in every frame, and how far off it is still seen. */
const LOOKS = 4u;
const SEEN = 34.0;
const SHOWS = 0.0015;

fn at(cell: vec2i) -> u32 {
  return u32(cell.y * COLUMNS + cell.x);
}

struct There {
  depth: f32,
  surface: f32,
  speed: vec2f,
};

/** The water at a point, from the four cells round it that have any. */
fn waterAt(p: vec2f) -> There {
  let q = (p - FLOW.xy) * FINE - 0.5;
  let base = vec2i(floor(q));
  let part = fract(q);
  var out: There;
  var sum = 0.0;
  if (any(base < vec2i(0)) || base.x >= COLUMNS - 1 || base.y >= ROWS - 1) { return out; }
  for (var i = 0; i < 4; i++) {
    let o = vec2i(i & 1, i >> 1);
    let k = at(base + o);
    let water = waters[k];
    let share = mix(1.0 - part.x, part.x, f32(o.x)) * mix(1.0 - part.y, part.y, f32(o.y));
    if (water.x < SHOWS) { continue; }
    out.depth += share * water.x;
    out.surface += share * (water.x + terrain[k].x);
    out.speed += share * water.yz;
    sum += share;
  }
  if (sum > 0.0) { out.surface /= sum; out.speed /= sum; }
  return out;
}

@compute @workgroup_size(64)
fn scatter(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= arrayLength(&drops)) { return; }
  var drop = drops[id.x];
  let seed = mixBits((id.x * 0x9e3779b1u) ^ u32(flow.time * 997.0));
  let passed = flow.passed;
  if (drop.place.w <= 0.0) {
    drop.place = vec4f(0.0, -1000.0, 0.0, 0.0);
    for (var look = 0u; look < LOOKS; look++) {
      let tile = tiles[min(u32(hash1(seed + look * 5u) * f32(arrayLength(&tiles))), arrayLength(&tiles) - 1u)];
      let o = vec2f(hash1(seed + look * 5u + 1u), hash1(seed + look * 5u + 2u)) * 8.0;
      let cell = vec2i(vec2u(tile & 0xffffu, tile >> 16u)) + vec2i(o);
      let k = at(cell);
      let froth = froths[k];
      let water = waters[k];
      if (water.x < SHOWS) { continue; }
      let xz = FLOW.xy + (vec2f(vec2u(tile & 0xffffu, tile >> 16u)) + o) / FINE;
      let place = vec3f(xz.x, water.x + terrain[k].x, xz.y);
      let near = smoothstep(SEEN, 0.5 * SEEN, distance(place, flow.eye.xyz));
      let lot = hash1(seed + look * 5u + 3u);
      let sort = hash1(seed + look * 5u + 4u);
      let turn = TAU * hash1(seed + 31u);
      let force = hash1(seed + 32u);
      if (sort < 0.45) {
        // Thrown up where it breaks, mostly the way it was going
        if (lot > 0.35 * froth.w * near) { continue; }
        let up = (0.25 + 1.5 * force * force) * mix(0.5, 1.0, froth.w);
        let out_ = 0.12 + 0.35 * hash1(seed + 33u);
        drop.place = vec4f(place + vec3f(0.0, 0.01, 0.0), 1.4);
        drop.speed = vec4f(water.y * 0.8 + cos(turn) * out_, up, water.z * 0.8 + sin(turn) * out_, 0.0016 + 0.0040 * pow(hash1(seed + 34u), 3.0));
      } else {
        if (lot > max(froth.x * 0.10, froth.y * 0.02) * near) { continue; }
        let long = hash1(seed + 35u);
        drop.place = vec4f(place, 0.3 + 2.2 * long * long * long);
        drop.speed = vec4f(water.y, 0.0, water.z, -(0.0014 + 0.0036 * pow(hash1(seed + 36u), 3.0)));
      }
      break;
    }
    drops[id.x] = drop;
    return;
  }

  let there = waterAt(drop.place.xz);
  drop.place.w -= passed;
  if (drop.speed.w > 0.0) {
    drop.speed.y -= 9.81 * passed;
    drop.place = vec4f(drop.place.xyz + drop.speed.xyz * passed, drop.place.w);
    if (there.depth > SHOWS && drop.place.y < there.surface && drop.speed.y < 0.0) {
      // It floats for a while, or is gone in the water
      if (hash1(seed + 41u) < 0.18) {
        drop.place.y = there.surface;
        drop.place.w = 0.3 + 1.6 * hash1(seed + 42u);
        drop.speed.w = -(0.002 + 0.003 * hash1(seed + 43u));
      } else {
        drop.place.w = 0.0;
      }
    }
  } else {
    // It keeps to the water it is in, but for a little of its own
    let wander = 0.10 * length(there.speed) * (vec2f(hash1(seed + 44u), hash1(seed + 45u)) - 0.5);
    let speed = there.speed + wander * 4.0;
    drop.speed = vec4f(speed.x, 0.0, speed.y, drop.speed.w);
    drop.place = vec4f(drop.place.x + speed.x * passed, there.surface, drop.place.z + speed.y * passed, drop.place.w);
    // Run aground, it does not last
    if (there.depth < 0.006) { drop.place.w -= 5.0 * passed; }
    if (there.depth < SHOWS) { drop.place.w = 0.0; }
  }
  if (drop.place.w <= 0.0) { drop.place.y = -1000.0; }
  drops[id.x] = drop;
}
