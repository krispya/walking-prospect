// What a sprig looks like: a few leaves or flowers on a stem. Each kind of plant has its own. See cuts.ts.
//
// Of every pixel it tells how much of it there is leaf in, how light that is, and how near a rib. The fourth is
// what it is: a stalk at nothing, a leaf or a petal in the middle, and at one the other side of a leaf, or the
// eye of a flower.

struct Sheet {
  // How the parts are set, how many there are, how long each is, and how far they stand out
  placed: f32,
  many: f32,
  long: f32,
  spread: f32,
  // How long its stalk is, next to that, and if it is a flower the petals of it, how pointed they are, and its eye
  stalk: f32,
  petals: f32,
  point: f32,
  eye: f32,
  // Where its edge is among the others, and the teeth on that
  first: f32,
  spots: f32,
  teeth: f32,
  deep: f32,
  uneven: f32,
  veins: f32,
  leaflets: f32,
  turned: f32,
  // A number of its own, whether the teeth have teeth, how wide a leaf is next to its length, and the blot on it
  seed: f32,
  twice: f32,
  wide: f32,
  blot: f32,
  // Where all its ribs start, if they do, and the angle between them
  heart: f32,
  apart: f32,
  spares: vec2f,
};

@group(0) @binding(1) var<storage, read> sheets: array<Sheet>;
// Places along the edges, and in the third how far round the edge each is
@group(0) @binding(2) var<storage, read> edges: array<vec4f>;

// In step with SETS in sprigs.ts
const TURNS = 0u;
const PAIRS = 1u;
const WHORL = 2u;
const FAN = 3u;
const BUNCH = 4u;
const SPIKE = 5u;
const HANGING = 6u;
const NEEDLES = 7u;
const FRONDS = 8u;
const TASSEL = 9u;
const TUFT = 10u;

/** How much of a pixel is within a line from one place to another, so thick at either end. */
fn lineAt(p: vec2f, a: vec2f, b: vec2f, thick: vec2f, pixel: f32) -> f32 {
  let run = b - a;
  let t = saturate(dot(p - a, run) / max(dot(run, run), 1e-6));
  return smoothstep(-0.5, 0.5, (mix(thick.x, thick.y, t) - distance(p, a + run * t)) / max(pixel, 0.003));
}

/** How far inside the edge of a leaf a point is, next to how long the leaf is, and how far round the edge it is from its foot. */
fn edgeOf(q: vec2f, it: Sheet) -> vec2f {
  let p = vec2f(q.x, abs(q.y));
  var least = 1e6;
  var round = 0.0;
  var isIn = false;
  let first = u32(it.first);
  for (var i = first + 1u; i < first + u32(it.spots); i++) {
    let a = edges[i - 1u];
    let b = edges[i];
    let run = b.xy - a.xy;
    let t = saturate(dot(p - a.xy, run) / max(dot(run, run), 1e-9));
    let gap = distance(p, a.xy + run * t);
    if (gap < least) {
      least = gap;
      round = mix(a.z, b.z, t);
    }
    // Whether a line straight out from it goes over the edge here. It is inside if that happens an odd number of times
    if ((a.x > p.x) != (b.x > p.x) && a.y + (p.x - a.x) / run.x * run.y > p.y) { isIn = !isIn; }
  }
  return vec2f(select(-least, least, isIn), round);
}

/** The same with its teeth. They lean toward the tip. */
fn toothed(q: vec2f, it: Sheet) -> f32 {
  let edge = edgeOf(q, it);
  if (it.teeth == 0.0) { return edge.x; }
  let along = edge.y * it.teeth;
  var teeth = fract(along) - 0.5;
  if (it.twice > 0.0) { teeth = 0.72 * teeth + 0.42 * (fract(along * 3.0) - 0.5); }
  return edge.x + it.deep * teeth * smoothstep(0.02, 0.12, edge.y);
}

/** A leaf made of leaflets, two and two and one at the end. */
fn leafletsAt(q: vec2f, it: Sheet) -> f32 {
  let pairs = (it.leaflets - 1.0) * 0.5;
  let long = 1.45 / (pairs + 1.4);
  let p = vec2f(q.x, abs(q.y));
  var inside = select(-1.0, 0.009 - p.y, p.x > 0.0 && p.x < 0.9);
  for (var i = 0.0; i <= pairs; i += 1.0) {
    let isLast = i == pairs;
    let foot = vec2f(select(mix(0.24, 0.80, i / max(pairs - 1.0, 1.0)), 1.0 - long * 0.9, isLast), 0.0);
    let angle = select(mix(1.15, 0.80, i / pairs), 0.0, isLast);
    let way = vec2f(cos(angle), sin(angle));
    let o = (p - foot) / (long * select(mix(0.85, 1.0, sin(i / pairs * 3.0)), 0.9, isLast));
    inside = max(inside, edgeOf(vec2f(dot(o, way), dot(o, vec2f(-way.y, way.x))), it).x * long);
  }
  return inside;
}

/** How near a point of a leaf is to one of its veins, from nothing to one. */
fn veinAt(q: vec2f, it: Sheet, fine: f32) -> f32 {
  let up = abs(q.y);
  let wide = max(0.010, fine);
  let rib = 1.0 - smoothstep(wide, wide * 2.4, up);
  if (it.apart > 0.0) {
    // They all start from the stalk, each to a point of the leaf
    let o = vec2f(q.x - it.heart, up);
    let angle = atan2(o.y, o.x) / it.apart;
    let off = abs(angle - round(angle)) * it.apart * length(o);
    return max(rib, (1.0 - smoothstep(wide * 0.8, wide * 2.0, off)) * step(angle, 3.4));
  }
  if (it.veins == 0.0) { return rib; }
  let row = (q.x - up * 0.75) * it.veins;
  return max(rib, 0.62 * (1.0 - smoothstep(wide * 0.6, wide * 1.8, abs(row - round(row)) / it.veins)));
}

struct Part {
  // Where its stalk starts, where it does, the way it goes from there, and how long it is
  root: vec2f,
  foot: vec2f,
  way: vec2f,
  long: f32,
};

/** Where the stem of a sprig ends, for the last leaf on it to end where the square does. */
fn stemOf(it: Sheet) -> f32 {
  switch u32(it.placed) {
    case TURNS, PAIRS: { return clamp(0.97 - 0.74 * it.long * (1.0 + it.stalk), 0.25, 0.75); }
    case WHORL: { return clamp(0.97 - it.long * (1.0 + it.stalk), 0.25, 0.6); }
    case BUNCH: { return 0.30; }
    case SPIKE: { return 0.95; }
    default: { return 0.0; }
  }
}

/** One of the leaves or flowers of a sprig, with two numbers of its own. */
fn partOf(i: i32, it: Sheet, own: f32, next: f32) -> Part {
  let many = i32(it.many);
  let hand = f32(i & 1) * 2.0 - 1.0;
  let isLast = i == many - 1;
  let stem = stemOf(it);
  var t = f32(i) / max(it.many - 1.0, 1.0);
  var root = vec2f(0.012, 0.0);
  var angle = 0.0;
  var long = it.long * (1.0 + (next - 0.5) * 0.5);
  var stalk = it.stalk;
  switch u32(it.placed) {
    case TURNS: {
      root.x = mix(0.05, stem, t);
      angle = select(hand * it.spread * (1.0 - 0.35 * t), 0.0, isLast) + (own - 0.5) * 0.95;
      long *= 1.0 - 0.28 * t;
    }
    case PAIRS: {
      t = f32(i / 2) / max(f32((many - 1) / 2), 1.0);
      root.x = mix(0.08, stem, t);
      angle = select(hand * it.spread * (1.0 - 0.3 * t), 0.0, isLast) + (own - 0.5) * 0.75;
      long *= 1.0 - 0.28 * t;
    }
    case WHORL: {
      // Most of them close together at the end
      root.x = stem * mix(0.35, 1.0, sqrt(t));
      angle = select(hand * it.spread * mix(1.25, 0.55, t), 0.0, isLast) + (own - 0.5) * 0.4;
      long *= mix(0.72, 1.0, t);
    }
    case FAN: {
      if (many > 1) {
        angle = ((f32(i) + 0.5) / it.many * 2.0 - 1.0) * it.spread + (own - 0.5) * it.spread * 0.7;
        long *= 1.0 - 0.2 * next;
      } else { long = it.long; }
    }
    case BUNCH: {
      let turn = f32(i) * 2.4 + own;
      let toward = vec2f(cos(turn), sin(turn));
      root = vec2f(stem, 0.0);
      let middle = vec2f(0.56, 0.0) + toward * it.spread * sqrt((f32(i) + select(0.4, 0.75, many < 4)) / it.many) * vec2f(1.0, 0.95);
      return Part(root, middle - toward * long * 0.5, toward, long);
    }
    case SPIKE: {
      t = (f32(i) + 0.6 * own) / it.many;
      root.x = mix(0.10, stem, t);
      // To one side of it, to the other, and toward whoever looks
      angle = f32(i % 3 - 1) * it.spread * mix(1.0, 0.6, t) + (own - 0.5) * 0.9;
      // The last of them are still in bud
      long *= mix(1.0, 0.45, t * t);
      stalk = select(0.25, -0.5, i % 3 == 1);
    }
    default: {
      // Hanging: from near the foot, side by side
      let lane = (f32(i) + 0.5) / it.many * 2.0 - 1.0;
      root = vec2f(0.02 + 0.22 * own * (1.0 - abs(lane)), lane * it.spread * 0.12);
      angle = lane * it.spread + (own - 0.5) * 0.4;
      stalk *= mix(0.55, 1.1, next);
    }
  }
  if (u32(it.placed) < FAN) {
    // No further out than the square goes
    let most = max(0.10, 0.46 - 0.35 * it.wide * long) / (long * (1.0 + 0.6 * stalk));
    angle = clamp(angle, -asin(min(most, 1.0)), asin(min(most, 1.0)));
  }
  let way = vec2f(cos(angle), sin(angle));
  return Part(root, root + way * stalk * long, way, long);
}

/** Leaves along a stem, or flowers in a bunch, or whatever else is made of parts that are alike. */
fn partsAt(p: vec2f, it: Sheet, pixel: f32) -> vec4f {
  let placed = u32(it.placed);
  let many = i32(it.many);
  let salt = u32(it.seed) * 8191u;
  let stem = stemOf(it);
  var out = vec4f(0.0, 0.5, 0.0, 0.5);
  if (stem > 0.0) { out.x = lineAt(p, vec2f(0.0), vec2f(stem, 0.0), vec2f(0.011, 0.006), pixel); }
  // All the stalks are behind the leaves
  if (it.stalk > 0.0 || placed == BUNCH) {
    for (var i = 0; i < many; i++) {
      let part = partOf(i, it, hash1(salt + u32(i) * 77u), hash1(salt + u32(i) * 57u + 9u));
      let foot = select(part.foot, part.foot + part.way * part.long * 0.5, placed == BUNCH);
      let start = select(part.root, vec2f(0.0), placed == HANGING);
      out.x = max(out.x, lineAt(p, start, foot, vec2f(0.0065, 0.0045), pixel));
    }
  }
  if (out.x > 0.4) { out.w = 0.0; }
  for (var i = 0; i < many; i++) {
    let own = hash1(salt + u32(i) * 77u);
    let next = hash1(salt + u32(i) * 57u + 9u);
    let part = partOf(i, it, own, next);
    var inside: f32;
    var tone = 0.5 + 0.7 * (own - 0.5);
    var rib = 0.0;
    var other = 0.5;
    if (it.petals > 0.0) {
      // Each faces its own way, so few of them are quite round
      let o = (p - part.foot - part.way * part.long * 0.5) / (part.long * 0.5);
      if (dot(o, o) > 2.6) { continue; }
      let lean = next * TAU;
      let toward = vec2f(cos(lean), sin(lean));
      let q = vec2f(dot(o, toward), dot(o, vec2f(-toward.y, toward.x)) * mix(1.0, 1.4, fract(own * 7.0)));
      let far = length(q);
      let petal = abs(cos((atan2(q.y, q.x) + own * TAU) * it.petals * 0.5));
      let pointed = max(it.point, 0.0);
      let bite = 1.0 - 0.20 * smoothstep(0.93, 1.0, petal) * max(-it.point, 0.0);
      let reach = mix(mix(0.44, 0.26, pointed), 1.0, pow(petal, mix(0.55, 1.7, pointed))) * bite;
      inside = (reach - far) * part.long * 0.5;
      tone = 0.62 + 0.4 * (own - 0.5) - 0.30 * (1.0 - smoothstep(0.0, 0.45, petal)) * smoothstep(0.1, 0.4, far);
      if (far < it.eye) { other = 1.0; }
    } else {
      let o = (p - part.foot) / part.long;
      var q = vec2f(dot(o, part.way), dot(o, vec2f(-part.way.y, part.way.x)));
      if (q.x < -0.06 || q.x > 1.06 || abs(q.y) > 0.72) { continue; }
      // One half of it is broader at the foot
      if (q.y > 0.0) { q.y *= 1.0 - 0.6 * it.uneven * saturate(1.0 - q.x); }
      if (it.leaflets > 0.0) { inside = leafletsAt(q, it) * part.long; }
      else { inside = toothed(q, it) * part.long; }
      // It is folded a little along its rib, and one half has more of the light
      tone += 0.10 * sign(q.y);
      if (it.eye > 0.0) {
        let eye = vec2f(select(0.12, 0.5, it.wide > 0.8), 0.0);
        if (length((q - eye) * vec2f(1.0, 1.6)) < it.eye * 0.6) { other = 1.0; }
      } else if (it.leaflets == 0.0 && it.teeth < 40.0) { rib = veinAt(q, it, pixel / part.long * 0.6); }
      if (fract(next * 13.0) < it.turned) { other = 1.0; }
      if (it.blot > 0.0 && abs(q.x - 0.52 + 0.7 * abs(q.y)) < it.blot * (1.0 + 0.5 * (own - 0.5)) && abs(q.y) < 0.38 * it.wide) { other = 1.0; }
    }
    let here = smoothstep(-0.5, 0.5, inside / max(pixel, 0.002));
    if (here > 0.4) {
      // Dark just inside its edge, for it to stand out from the one under it
      let rim = 1.0 - smoothstep(0.0, 0.016, inside);
      out = vec4f(out.x, saturate(tone - 0.22 * rim), rib, other);
    }
    out.x = max(out.x, here);
  }
  if (many == 1) { return out; }

  // Too far off to tell one from the next, it is a ragged blot
  let ragged = 0.06 * (hash1(salt + 3u) - 0.5);
  var blot = 1.0 - smoothstep(0.30, 0.42, length((p - vec2f(0.5, 0.0)) * vec2f(0.85, 1.0 + 0.4 * max(1.0 - it.wide, 0.0))) + ragged);
  var soon = vec2f(0.07, 0.17);
  if (placed == BUNCH) {
    blot = 1.0 - smoothstep(-0.05, 0.05, length(p - vec2f(0.56, 0.0)) - it.spread - 0.25 * it.long);
    soon = vec2f(0.045, 0.12);
  } else if (placed == SPIKE || placed == HANGING) {
    let half = select(it.long * 0.85, 0.30, placed == HANGING) * mix(1.0, 0.6, p.x);
    blot = 1.0 - smoothstep(-0.04, 0.04, abs(p.y) - half * smoothstep(0.0, 0.15, p.x));
    soon = vec2f(0.035, 0.1);
  } else if (placed == FAN) {
    // Blades from one place, or a few on long stalks
    blot = 1.0 - smoothstep(-0.05, 0.05, abs(p.y) - (0.05 + 0.75 * it.spread * p.x) * smoothstep(1.05, 0.7, p.x));
    soon = vec2f(0.03, 0.09);
  }
  let far = smoothstep(soon.x, soon.y, pixel);
  return vec4f(mix(out.x, blot * 0.86, far), out.y, out.z, mix(out.w, 0.5, far));
}

/** The needles of a white pine: long, soft and fine, in bundles that stand off a bough every way and most of all at the end of it. */
fn needlesAt(p: vec2f, seed: f32, pixel: f32) -> vec4f {
  const BUNDLES = 26;
  // How many of them side by side make up a radian of a bundle
  const FINE = 9.0;
  var out = vec4f(lineAt(p, vec2f(0.0), vec2f(0.66, 0.0), vec2f(0.012, 0.007), pixel), 0.15, 0.0, 0.5);
  for (var i = 0; i < BUNDLES; i++) {
    let own = hash1(u32(seed * 65536.0) + u32(i) * 77u);
    let next = hash1(u32(seed * 65536.0) + u32(i) * 57u + 9u);
    let t = (f32(i) + own) / f32(BUNDLES);
    let hand = f32(i & 1) * 2.0 - 1.0;
    let turn = hand * mix(1.0, 0.45, t) * mix(0.25, 1.15, next);
    let off = p - vec2f(mix(0.02, 0.66, t), 0.0);
    let far = length(off);
    let long = 0.36 * mix(0.75, 1.1, own);
    if (far > long) { continue; }
    let angle = atan2(off.y, off.x) - turn;
    const WIDE = 0.36;
    if (abs(angle) > WIDE) { continue; }
    let row = angle * FINE + 0.5;
    let needle = hash1(u32(i) * 131u + u32(floor(row) + 40.0) * 17u + u32(seed * 4096.0));
    if (far > long * mix(0.70, 1.0, needle)) { continue; }
    let inside = 0.0048 - abs(fract(row) - 0.5) / FINE * far;
    var here = smoothstep(-0.5, 0.5, inside / max(pixel, 0.0035));
    // From further off the needles of a bundle are one, that comes to a point
    let bundle = (WIDE * 0.8 * (1.0 - far / long) + 0.05 - abs(angle)) * far;
    here = mix(here, smoothstep(-0.5, 0.5, bundle / pixel), smoothstep(0.006, 0.014, pixel));
    if (here > 0.4) { out = vec4f(out.x, 0.15 + 0.5 * far / long + 0.4 * (own - 0.5), 0.0, select(0.5, 1.0, next > 0.85)); }
    out.x = max(out.x, here);
  }
  let blot = 1.0 - smoothstep(0.02, 0.10, abs(p.y) - 0.34 * sqrt(max(p.x * (1.0 - p.x), 0.0)) * (1.3 - 0.8 * p.x));
  return vec4f(mix(out.x, blot * 0.86, smoothstep(0.05, 0.14, pixel)), out.yzw);
}

/** A tassel of threads that part toward their ends, for the catkins of an oak. */
fn tasselAt(p: vec2f, seed: f32, pixel: f32) -> vec4f {
  const THREADS = 19;
  var cover = 0.0;
  var pick = 0.4;
  for (var i = 0; i < THREADS; i++) {
    let own = hash1(u32(seed * 65536.0) + u32(i) * 91u);
    let next = hash1(u32(seed * 65536.0) + u32(i) * 57u + 9u);
    let side = (f32(i) + own) / f32(THREADS) * 2.0 - 1.0;
    let start = 0.45 * own;
    let end = mix(0.60, 0.99, next) - 0.14 * abs(side);
    let s = (p.x - start) / (end - start);
    if (s < 0.0 || s > 1.0) { continue; }
    let lane = side * (0.03 + 0.20 * sqrt(p.x)) + 0.045 * sin(s * 3.5 + next * 6.0) * s;
    let half = mix(0.017, 0.007, s) * smoothstep(0.0, 0.08, s);
    let here = 1.0 - smoothstep(-0.5, 0.5, (abs(p.y - lane) - half) / max(pixel, 0.003));
    if (here > 0.4) { pick = 0.2 + 0.6 * next; }
    cover = max(cover, here);
  }
  let blot = 1.0 - smoothstep(-0.03, 0.05, abs(p.y) - 0.13 * pow(max(p.x, 0.0), 0.6) * sqrt(max(1.0 - p.x, 0.0)) * 1.7);
  return vec4f(mix(cover, blot * 0.86, smoothstep(0.03, 0.10, pixel)), pick, 0.0, 0.5);
}

/** One frond of a fern: a rib, and to either side of it leaflets with teeth, shorter and shorter toward the tip. */
fn frondAt(p: vec2f, it: Sheet, pixel: f32) -> vec4f {
  let seed = fract(it.seed * 0.381);
  let bow = 0.10 * (seed - 0.5) * p.x * p.x;
  let y = p.y - bow;
  let up = abs(y);
  let long = it.spread * pow(max(1.0 - p.x, 0.0), 0.85) * smoothstep(0.02, 0.30, p.x);
  let row = p.x * it.many - up * 5.0 + step(0.0, y) * 0.5;
  let s = up / max(long, 0.001);
  let own = hash1(u32(floor(row) + 40.0) + u32(seed * 4096.0));
  let teeth = 1.0 - it.deep + it.deep * cos(up * 190.0);
  let half = 0.43 * (1.0 - s * s) * teeth;
  let inside = (half - abs(fract(row) - 0.5)) / it.many;
  let leaflet = smoothstep(-0.5, 0.5, inside / max(pixel, 0.003)) * step(s, 1.0) * step(0.06, p.x);
  let stem = 1.0 - smoothstep(0.0, max(pixel, 0.004), up - 0.009 * (1.0 - 0.7 * p.x));
  let blot = 1.0 - smoothstep(-0.02, 0.04, up - long * 0.92);
  return vec4f(mix(max(leaflet, stem), blot * 0.9, smoothstep(0.02, 0.06, pixel)), mix(0.3, 0.8, own) + 0.2 * s, 1.0 - smoothstep(0.004, 0.014, up), 0.5);
}

/**
 * A clump of grass from the side, its feet along the bottom of the square: how much of the pixel there
 * is grass in, a number for the blade, how far to the front it is, and whether it is of last year. Low
 * down there is always more grass behind.
 */
fn tuftAt(p: vec2f, seed: u32, pixel: f32) -> vec4f {
  const STALKS = 30;
  let round = smoothstep(0.0, 0.2, p.x) * smoothstep(0.0, 0.2, 1.0 - p.x);
  let ragged = (0.16 + 0.30 * noise(vec2f(p.x * 19.0, f32(seed)))) * mix(0.2, 1.0, round);
  // Its feet are not in a line, for those in front stand lower down
  let hem = 0.16 * noise(vec2f(p.x * 26.0, f32(seed) + 4.0)) + 0.12 * (1.0 - round);
  let behind = min(ragged - p.y, p.y - hem);
  var out = vec4f(smoothstep(-0.5, 0.5, behind / max(pixel, 0.02)), noise(vec2f(p.x * 30.0, f32(seed) + 9.0)), 0.2, 0.0);
  for (var i = 0; i < STALKS; i++) {
    let own = hash1(seed + u32(i) * 77u);
    let next = hash1(seed + u32(i) * 57u + 9u);
    let depth = f32(i) / f32(STALKS);
    // Those at the back are the tallest
    let foot = mix(0.10, 0.90, fract(f32(i) * 0.618 + 0.25 * own));
    let edge = smoothstep(0.0, 0.3, min(foot, 1.0 - foot));
    let tall = mix(0.55, 1.0, next) * mix(1.0, 0.60, depth) * mix(0.6, 1.0, edge);
    let start = 0.13 * (1.0 - depth);
    let s = (p.y - start) / (tall - start);
    if (s < 0.0 || s > 1.0) { continue; }
    let lane = foot + (own - 0.5) * 0.44 * s * s * tall;
    // Some of it is oats gone to seed, thin at the foot and heavy at the top
    let stout = select(1.0 - 0.3 * s, mix(0.5, 1.5, smoothstep(0.5, 0.66, s)), next > 0.62);
    let half = 0.019 * stout * pow(1.0 - s, 0.55);
    let here = 1.0 - smoothstep(-0.5, 0.5, (abs(p.x - lane) - half) / max(pixel, 0.004));
    if (here > 0.4) {
      out = vec4f(out.x, own, mix(0.45, 1.0, depth), step(0.72, hash1(seed + u32(i) * 31u + 3u)));
    }
    out.x = max(out.x, here);
  }
  let blot = 1.0 - smoothstep(-0.12, 0.12, p.y - (0.48 + 0.24 * noise(vec2f(p.x * 7.0, f32(seed)))) * mix(0.35, 1.0, round));
  out.x = mix(out.x, blot, smoothstep(0.03, 0.10, pixel));
  return out;
}
