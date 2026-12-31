// Leaves on a stem, cut out of a square.

struct Sprig {
  // How much of the pixel there is leaf in, which leaf, and how near its rib
  cover: f32,
  pick: f32,
  rib: f32,
};

/** The needles of a pine: short shoots to either side of a bough, each a fuzzy taper, and palest at their tips. */
fn sprayAt(p: vec2f, seed: f32, pixel: f32) -> Sprig {
  const SHOOTS = 17;
  var cover = 1.0 - smoothstep(0.0, max(pixel, 0.004), abs(p.y) - 0.014 * (1.0 - p.x));
  var pick = 0.25;
  for (var i = 0; i < SHOOTS; i++) {
    let own = hash1(u32(seed * 65536.0) + u32(i) * 77u);
    let t = (f32(i) + 0.6 * own) / f32(SHOOTS);
    let hand = f32(i & 1) * 2.0 - 1.0;
    let angle = select(hand * mix(0.88, 0.40, t) + (own - 0.5) * 0.45, 0.0, i == SHOOTS - 1);
    let toward = vec2f(cos(angle), sin(angle));
    let long = 0.40 * mix(0.55, 1.0, smoothstep(0.0, 0.3, t)) * mix(1.0, 0.45, t) * mix(0.6, 1.2, own);
    let off = p - vec2f(0.03 + 0.76 * t, 0.0);
    let q = vec2f(dot(off, toward), dot(off, vec2f(-toward.y, toward.x)) + 0.10 * hand * dot(off, off) / long);
    if (q.x < 0.0 || q.x > long) { continue; }
    let s = q.x / long;
    // Tufts of needles stand off it all the way along
    let tufts = 0.45 + 0.75 * abs(fract(s * 7.0 - abs(q.y) * 22.0 + own) * 2.0 - 1.0);
    let half = 0.036 * sqrt(max(1.0 - s, 0.0)) * smoothstep(0.0, 0.1, s) * tufts;
    let here = 1.0 - smoothstep(-0.5, 0.5, (abs(q.y) - half) / max(pixel, 0.003));
    if (here > 0.4) { pick = 0.15 + 0.6 * s + 0.35 * (own - 0.5); }
    cover = max(cover, here);
  }
  let blot = 1.0 - smoothstep(0.02, 0.10, abs(p.y) - 0.34 * sqrt(max(p.x * (1.0 - p.x), 0.0)) * (1.3 - 0.8 * p.x));
  return Sprig(mix(cover, blot * 0.86, smoothstep(0.05, 0.14, pixel)), pick, 0.0);
}

/** A tassel of threads that part toward their ends, for the catkins of an oak. */
fn tasselAt(p: vec2f, seed: f32, pixel: f32) -> Sprig {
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
  let blot = 1.0 - smoothstep(0.0, 0.09, abs(p.y) - 0.21 * pow(max(p.x, 0.0), 0.6) * sqrt(max(1.0 - p.x, 0.0)) * 1.7);
  return Sprig(mix(cover, blot * 0.86, smoothstep(0.03, 0.10, pixel)), pick, 0.0);
}

/** Half as wide as a leaf is, so far along it, both next to how long it is. */
fn outlineAt(t: f32, wide: f32) -> f32 {
  return 0.5 * wide * pow(4.0 * t * (1.0 - t), 0.8) * (1.15 - 0.45 * t);
}

/** How far inside the edge of one leaf a point is, next to how long the leaf is. It goes from nothing to one along x. */
fn insideLeaf(q: vec2f, wide: f32, own: f32) -> f32 {
  let up = abs(q.y);
  if (wide == LOBED) {
    // Fingers that reach out and forward, with round bays between them
    let bays = cos((q.x - 0.55 * up) * 27.0 + own * 1.5);
    return outlineAt(q.x, 0.62) * (0.72 + 0.40 * bays) - up;
  }
  if (wide == STAR) {
    // A stalk, and five points round the end of it
    let o = q - vec2f(0.42, 0.0);
    let turn = atan2(o.y, o.x);
    let points = pow(abs(cos(turn * 1.47)), 0.7);
    let reach = mix(0.23, mix(0.56, 0.36, smoothstep(0.3, 2.3, abs(turn))), points) * smoothstep(3.14, 2.5, abs(turn));
    return max(reach - length(o), 0.012 - up - step(0.5, q.x));
  }
  if (wide == COMPOUND) {
    // Leaflets in pairs, and one at the end
    let row = q.x * 6.0 - up * 4.2;
    let long = 0.30 * smoothstep(0.05, 0.35, q.x) * (1.15 - 0.45 * q.x);
    let s = up / long;
    let leaflet = (0.36 * sqrt(max(s * (1.0 - s), 0.0)) * 2.0 - abs(fract(row) - 0.5)) * 0.11;
    return max(leaflet, 0.010 - up);
  }
  return outlineAt(q.x, wide) - up;
}

/** One frond of a fern: a rib, and to either side of it leaflets with teeth, shorter and shorter toward the tip. */
fn frondAt(p: vec2f, seed: f32, pixel: f32) -> Sprig {
  let bow = 0.10 * (seed - 0.5) * p.x * p.x;
  let y = p.y - bow;
  let up = abs(y);
  let long = 0.37 * pow(max(1.0 - p.x, 0.0), 0.85) * smoothstep(0.02, 0.30, p.x);
  let row = p.x * 19.0 - up * 5.0 + step(0.0, y) * 0.5;
  let s = up / max(long, 0.001);
  let own = hash1(u32(floor(row) + 40.0) + u32(seed * 4096.0));
  let teeth = 0.82 + 0.18 * cos(up * 190.0);
  let half = 0.43 * (1.0 - s * s) * teeth;
  let inside = (half - abs(fract(row) - 0.5)) / 19.0;
  let leaflet = smoothstep(-0.5, 0.5, inside / max(pixel, 0.003)) * step(s, 1.0) * step(0.06, p.x);
  let stem = 1.0 - smoothstep(0.0, max(pixel, 0.004), up - 0.009 * (1.0 - 0.7 * p.x));
  let blot = 1.0 - smoothstep(-0.02, 0.04, up - long * 0.92);
  return Sprig(mix(max(leaflet, stem), blot * 0.9, smoothstep(0.02, 0.06, pixel)), mix(0.3, 0.8, own) + 0.2 * s, 1.0 - smoothstep(0.004, 0.014, up));
}

/** Flowers in a bunch, of five petals each. */
fn clusterAt(p: vec2f, seed: f32, pixel: f32) -> Sprig {
  const FLOWERS = 13;
  var cover = (1.0 - smoothstep(0.0, max(pixel, 0.004), abs(p.y) - 0.008)) * step(p.x, 0.6);
  var pick = 0.1;
  var rib = 0.0;
  for (var i = 0; i < FLOWERS; i++) {
    let own = hash1(u32(seed * 65536.0) + u32(i) * 77u);
    let next = hash1(u32(seed * 65536.0) + u32(i) * 57u + 9u);
    let turn = f32(i) * 2.4 + own;
    let out_ = 0.33 * sqrt((f32(i) + 0.4) / f32(FLOWERS));
    let o = p - vec2f(0.54, 0.0) - vec2f(cos(turn) * 1.15, sin(turn)) * out_;
    let far = length(o);
    let petals = 0.80 + 0.20 * cos(atan2(o.y, o.x) * 5.0 + own * 6.0);
    let round = 0.092 * mix(0.75, 1.1, next);
    let here = smoothstep(-0.5, 0.5, (round * petals - far) / max(pixel, 0.003));
    if (here > 0.4) {
      pick = 0.45 + 0.5 * own;
      rib = 1.0 - smoothstep(0.012, 0.022, far);
    }
    cover = max(cover, here);
  }
  let blot = 1.0 - smoothstep(0.34, 0.44, length((p - vec2f(0.54, 0.0)) * vec2f(0.87, 1.0)));
  return Sprig(mix(cover, blot * 0.72, smoothstep(0.04, 0.12, pixel)), pick, rib);
}

/**
 * Leaves along a stem to either side of it, cut out of a square. The widest and the narrowest are needles,
 * and past a width of one they are shapes. See SHAPES.
 */
fn sprigAt(p: vec2f, leaf: vec2f, pixel: f32) -> Sprig {
  let wide = leaf.x;
  if (wide == FROND) { return frondAt(p, leaf.y, pixel); }
  if (wide == CLUSTER) { return clusterAt(p, leaf.y, pixel); }
  if (wide > 0.94 && wide < 1.0) { return sprayAt(p, leaf.y, pixel); }
  if (wide < 0.06) { return tasselAt(p, leaf.y, pixel); }
  // Broad leaves are fewer and larger
  let isBroad = wide > 0.8;
  let count = select(7, select(4, 5, wide == LOBED), isBroad);
  let long = select(0.40, 0.56, isBroad);
  var cover = 1.0 - smoothstep(0.0, max(pixel, 0.004), abs(p.y) - 0.012);
  cover *= step(p.x, 0.8);
  var pick = 0.5;
  var rib = 0.0;
  for (var i = 0; i < count; i++) {
    let t = f32(i) / f32(count - 1);
    let hand = f32(i & 1) * 2.0 - 1.0;
    let turn = hash1(u32(leaf.y * 65536.0) + u32(i) * 77u) - 0.5;
    let angle = select(hand * (0.95 - 0.35 * t), 0.0, i == count - 1) + turn * 0.7;
    let own = long * (1.0 - 0.3 * t) * (1.0 + turn * 0.4);
    let foot = vec2f(mix(0.06, 0.66, t), 0.0);
    let toward = vec2f(cos(angle), sin(angle));
    let q = vec2f(dot(p - foot, toward), dot(p - foot, vec2f(-toward.y, toward.x))) / own;
    if (q.x < 0.0 || q.x > 1.0) { continue; }
    let here = smoothstep(-0.5, 0.5, insideLeaf(q, wide, turn) * own / max(pixel, 0.002));
    if (here > 0.4) {
      pick = turn + 0.5;
      rib = 1.0 - smoothstep(0.02, 0.05, abs(q.y));
    }
    cover = max(cover, here);
  }
  // Too far off to tell one leaf from the next, it is a ragged blot
  let blot = 1.0 - smoothstep(0.30, 0.42, length((p - vec2f(0.5, 0.0)) * vec2f(0.85, 1.0 + 0.4 * max(1.0 - wide, 0.0))) + 0.06 * (leaf.y - 0.5));
  cover = mix(cover, blot * 0.86, smoothstep(0.07, 0.17, pixel));
  return Sprig(cover, pick, rib);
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
