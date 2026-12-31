// The stream, as shallow water: how deep it is in every cell and how fast it goes, and what is lost and won
// between each cell and the next. It is second order in space, keeps still water still over any bed, and
// lets a cell run dry (Audusse and others, 2004). Rocks part it, it piles up before them and turns back
// behind, and where it comes down fast into slow water it breaks. Nothing of that is told to it.

struct Flow {
  // Seconds to a step and since the last frame, the time, and how high the pool stands
  step: f32,
  passed: f32,
  time: f32,
  pool: f32,
  eye: vec4f,
};

@group(0) @binding(0) var<uniform> flow: Flow;
// The height of the bed, and how fast water comes up out of it. See bed.ts.
@group(0) @binding(1) var<storage, read> terrain: array<vec2f>;
@group(0) @binding(2) var<storage, read> tiles: array<u32>;
// The depth, the speed to the east and to the south, and one to spare
@group(0) @binding(3) var<storage, read> before: array<vec4f>;
@group(0) @binding(4) var<storage, read_write> after: array<vec4f>;

const GRAVITY = 9.81;
/** Less water than this is only wet. */
const DRY = 0.0004;
/** How rough the bed is, as Manning counts it: a stony brook. */
const ROUGH = 0.036;
const FASTEST = 3.8;

fn at(cell: vec2i) -> u32 {
  return u32(cell.y * COLUMNS + cell.x);
}

/** The depth, the speeds and the height of the surface. */
fn cellAt(cell: vec2i) -> vec4f {
  let k = at(cell);
  let water = before[k].xyz;
  return vec4f(water, water.x + terrain[k].x);
}

/** How something changes across a cell, by its neighbors: the least of the slopes, and none at a crest. */
fn limited(a: vec4f, b: vec4f) -> vec4f {
  let least = 1.6 * min(abs(a), abs(b));
  return select(vec4f(0.0), sign(a) * min(least, 0.5 * abs(a + b)), a * b > vec4f(0.0));
}

struct Side {
  // What goes through it in a second of water, of its push across, and of that along it, as either cell has it
  mass: f32,
  slide: f32,
  back: f32,
  ahead: f32,
  // Depth and bed on either side of it, right at the edge
  depths: vec2f,
  beds: vec2f,
};

/** What goes from b to c, in a row of four. In each, y is the speed across this side, and z along it. */
fn between(a: vec4f, b: vec4f, c: vec4f, d: vec4f) -> Side {
  let step = c - b;
  let l = b + 0.5 * limited(b - a, step);
  let r = c - 0.5 * limited(step, d - c);
  let beds = vec2f(l.w - l.x, r.w - r.x);
  let sill = max(beds.x, beds.y);
  // Only what stands higher than the bed on both sides can get across
  let hl = max(0.0, l.w - sill);
  let hr = max(0.0, r.w - sill);
  var out: Side;
  out.depths = vec2f(l.x, r.x);
  out.beds = beds;
  let own = 0.5 * GRAVITY * (out.depths * out.depths - vec2f(hl * hl, hr * hr));
  if (max(hl, hr) < DRY) {
    out.back = own.x;
    out.ahead = own.y;
    return out;
  }
  let cl = sqrt(GRAVITY * hl);
  let cr = sqrt(GRAVITY * hr);
  var slowest = min(l.y - cl, r.y - cr);
  var fastest = max(l.y + cl, r.y + cr);
  if (hl < DRY) { slowest = r.y - 2.0 * cr; }
  if (hr < DRY) { fastest = l.y + 2.0 * cl; }
  slowest = min(slowest, 0.0);
  fastest = max(fastest, 0.0);
  let span = max(fastest - slowest, 1e-5);
  let pl = hl * l.y;
  let pr = hr * r.y;
  out.mass = (fastest * pl - slowest * pr + fastest * slowest * (hr - hl)) / span;
  let push = (fastest * (pl * l.y + 0.5 * GRAVITY * hl * hl) - slowest * (pr * r.y + 0.5 * GRAVITY * hr * hr) + fastest * slowest * (pr - pl)) / span;
  // What goes along the side goes with the water it is in
  out.slide = out.mass * select(r.z, l.z, out.mass > 0.0);
  out.back = push + own.x;
  out.ahead = push + own.y;
  return out;
}

fn turned(v: vec4f) -> vec4f {
  return v.xzyw;
}

@compute @workgroup_size(8, 8)
fn advance(@builtin(workgroup_id) group: vec3u, @builtin(local_invocation_id) id: vec3u) {
  let tile = tiles[group.x];
  let cell = vec2i(vec2u(tile & 0xffffu, tile >> 16u) + id.xy);
  let k = at(cell);
  let here = cellAt(cell);
  let w = cellAt(cell - vec2i(1, 0));
  let e = cellAt(cell + vec2i(1, 0));
  let n = cellAt(cell - vec2i(0, 1));
  let s = cellAt(cell + vec2i(0, 1));
  let source = terrain[k].y;
  // Most of what there is room for is dry
  if (here.x + w.x + e.x + n.x + s.x < DRY && source <= 0.0) {
    after[k] = vec4f(0.0);
    return;
  }
  let west = between(cellAt(cell - vec2i(2, 0)), w, here, e);
  let east = between(w, here, e, cellAt(cell + vec2i(2, 0)));
  let north = between(turned(cellAt(cell - vec2i(0, 2))), turned(n), turned(here), turned(s));
  let south = between(turned(n), turned(here), turned(s), turned(cellAt(cell + vec2i(0, 2))));

  let share = flow.step * FINE;
  var depth = here.x - share * (east.mass - west.mass + south.mass - north.mass);
  var push = here.x * here.yz - share * vec2f(
    east.back - west.ahead + south.slide - north.slide,
    east.slide - west.slide + south.back - north.ahead);
  // The bed that slopes across the cell itself
  push += share * 0.5 * GRAVITY * vec2f(
    (west.depths.y + east.depths.x) * (west.beds.y - east.beds.x),
    (north.depths.y + south.depths.x) * (north.beds.y - south.beds.x));

  if (source > 0.0) { depth += source * flow.step; }
  depth = max(depth, 0.0);
  var speed = select(vec2f(0.0), push / max(depth, DRY), depth > DRY);
  // The bed holds it back, and thin water the most
  let drag = GRAVITY * ROUGH * ROUGH / pow(max(depth, 0.002), 1.3333);
  speed /= 1.0 + flow.step * drag * length(speed);
  if (source < 0.0) {
    let held = 1.0 - exp(source * flow.step);
    depth = mix(depth, max(0.0, flow.pool - terrain[k].x), held);
    speed *= 1.0 - held;
  }
  let fast = length(speed);
  speed *= min(1.0, FASTEST / max(fast, 1e-5));
  after[k] = vec4f(depth, speed, 0.0);
}
