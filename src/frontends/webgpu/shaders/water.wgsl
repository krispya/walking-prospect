// The water, over a picture of all that lies under it and behind it. What is seen of that is bent and dimmed by
// as much water as it is seen through, so it has no edge of its own: it only gets thinner until it is gone. The
// stream comes from flow.wgsl, with its waves and its foam, and the pools have only the wind on them.

// The light of the scene without the water in it, and its surfaces
@group(2) @binding(0) var behind: texture_2d<f32>;
@group(2) @binding(1) var beneath: texture_2d<f32>;

struct WaterOut {
  @builtin(position) clip: vec4f,
  @location(0) world: vec3f,
};

@vertex
fn streamVertex(@location(0) tile: vec2u, @builtin(vertex_index) index: u32) -> WaterOut {
  let cell = vec2i(tile + vec2u(index % 9u, index / 9u));
  var level = textureLoad(levels, cell, 0).r;
  if (level > STILL) { level -= 100.0; }
  let xz = FLOW.xy + (vec2f(cell) + 0.5) / FINE;
  let world = vec3f(xz.x, level, xz.y);
  return WaterOut(project(world), world);
}

@vertex
fn pondVertex(@location(0) position: vec3f) -> WaterOut {
  return WaterOut(project(position), position);
}

/** How steep smooth noise is, either way. */
fn noiseSlope(p: vec2f) -> vec2f {
  let i = vec2i(floor(p));
  let f = fract(p);
  let s = f * f * (3.0 - 2.0 * f);
  let ds = 6.0 * f * (1.0 - f);
  let a = hashCell(i.x, i.y);
  let b = hashCell(i.x + 1, i.y);
  let c = hashCell(i.x, i.y + 1);
  let d = hashCell(i.x + 1, i.y + 1);
  return ds * vec2f(mix(b - a, d - c, s.y), mix(c - a, d - b, s.x));
}

/** Ripples too small for the cells of the stream, of three sizes. Those finer than a pixel are left out. */
fn ripplesAt(q: vec2f, footprint: f32) -> vec2f {
  let fades = 1.0 - smoothstep(vec3f(0.18), vec3f(0.5), footprint * vec3f(4.3, 10.7, 25.0));
  var slope = noiseSlope(q * 4.3) * 0.40 * fades.x;
  if (fades.y > 0.0) { slope += noiseSlope(q * 10.7 + 17.0) * 0.36 * fades.y; }
  if (fades.z > 0.0) { slope += noiseSlope(q * 25.0 + 5.0) * 0.28 * fades.z; }
  return slope;
}

/** How far a point is from the nearest of some scattered points: the holes in foam. */
fn holesAt(q: vec2f) -> f32 {
  let i = vec2i(floor(q));
  let f = fract(q);
  var least = 8.0;
  for (var n = 0; n < 9; n++) {
    let o = vec2i(n % 3, n / 3) - 1;
    let c = i + o;
    let to = vec2f(o) + vec2f(hashCell(c.x, c.y + 401), hashCell(c.x + 211, c.y)) - f;
    least = min(least, dot(to, to));
  }
  return sqrt(least);
}

/** Foam is a net of bubbles with holes in it, large and small. This is how far from any hole it is. */
fn laceAt(q: vec2f, footprint: f32) -> f32 {
  let bent = q + 0.05 * vec2f(noise(q * 5.0), noise(q * 5.0 + 31.0));
  let wide = holesAt(bent * vec2f(6.5));
  let fine = mix(holesAt(bent * 17.0 + 3.0), 0.5, smoothstep(0.012, 0.04, footprint));
  let near = 1.0 - smoothstep(0.004, 0.014, footprint);
  if (near <= 0.0) { return saturate(0.60 * wide + 0.52 * fine); }
  return saturate(0.52 * wide + 0.44 * fine + 0.16 + near * (0.62 * holesAt(bent * 46.0 + 7.0) - 0.30));
}

/** Water that falls comes apart into strands, drawn out the way it goes, and those are made of threads. */
fn strandsAt(q: vec2f, way: vec2f, footprint: f32) -> f32 {
  let near = 1.0 - smoothstep(0.004, 0.014, footprint);
  var strands = 0.0;
  var threads = 0.0;
  for (var i = 0; i < 5; i++) {
    let step = f32(i) - 2.0;
    let at = q + way * step * 0.05;
    strands += 0.6 * noise(at * 21.0) + 0.4 * noise(at * 47.0 + 13.0);
    if (near > 0.0) { threads += noise((q + way * step * 0.022) * 118.0 + 29.0); }
  }
  let much = smoothstep(0.34, 0.70, strands * 0.2);
  return saturate(much * 0.86 + near * (threads * 0.2 - 0.5) * 1.5 * (0.35 + 0.65 * much) + 0.04);
}

struct Moving {
  slope: vec2f,
  lace: f32,
};

/**
 * Ripples and the net of the foam, carried by the water they are on. Water that goes at two speeds would soon pull
 * a pattern out of all shape, so there are two of it, and each is let go and begun again while the other shows.
 */
fn carriedBy(speed: vec2f, p: vec2f, footprint: f32, hasFoam: bool, falls: f32) -> Moving {
  const LASTS = 0.75;
  let clock = frame.camera.w / LASTS + 0.7 * noise(p * 0.6);
  var out: Moving;
  for (var i = 0; i < 2; i++) {
    let time = clock + 0.5 * f32(i);
    let age = fract(time);
    let turn = floor(time) + 19.0 * f32(i);
    let share = 1.0 - abs(2.0 * age - 1.0);
    let q = p - speed * (age - 0.5) * LASTS + fract(vec2f(turn * 0.731, turn * 0.419)) * 37.0;
    out.slope += share * ripplesAt(q, footprint);
    if (!hasFoam) { continue; }
    var lace = 0.0;
    if (falls < 1.0) { lace += (1.0 - falls) * laceAt(q, footprint); }
    if (falls > 0.0) { lace += falls * strandsAt(q, speed / max(length(speed), 0.01), footprint); }
    out.lace += share * lace;
  }
  return out;
}

/** The wind on still water: it goes over it in patches, and between them is all of the far bank. */
fn breezeAt(p: vec2f, near: f32) -> vec2f {
  let time = frame.camera.w;
  let breeze = smoothstep(0.42, 0.66, noise(p * 0.055 - vec2f(time * 0.10, time * 0.035)) * 0.7 + 0.3 * noise(p * 0.21 - time * 0.06));
  let waves = vec2f(noise(p * vec2f(2.1, 3.4) - vec2f(time * 0.9, time * 0.35)), noise(p * vec2f(3.1, 1.9) + vec2f(-time * 0.5, time * 0.6) + 19.0)) - 0.5;
  let small = vec2f(noise(p * 7.7 - time * vec2f(1.5, 0.7)), noise(p * 8.9 + time * vec2f(-1.1, 1.0) + 7.0)) - 0.5;
  return (waves * 0.055 + small * 0.05 * near) * mix(0.25, 1.0, breeze);
}

/** How much of the light gets through a meter of the brook, and of the pool, which is brown and green. */
const CLEAR = vec3f(1.9, 1.35, 2.0);
const CLOUDY = vec3f(4.3, 3.7, 5.4);

fn waterOver(in: WaterOut, isStream: bool) -> SceneOut {
  let p = in.world;
  let far = 1.0 / in.clip.w;
  let pixel = vec2i(in.clip.xy);
  let footprint = max(length(dpdx(p.xz)), length(dpdy(p.xz)));
  let sheet = normalize(cross(dpdy(p), dpdx(p)));
  let own = textureLoad(beneath, pixel, 0);
  // Something may stand before all of the pixel or a part of it. How much of it does can be told from how far
  // off it is taken all together, between what is next to it on either side.
  let least = far - 0.003 - 0.0015 * far;
  var under = own;
  var bare = pixel;
  var front = own.w;
  for (var i = 0; i < 4; i++) {
    let beside = pixel + vec2i(select(0, i * 2 - 1, i < 2), select(0, i * 2 - 5, i > 1));
    let other = textureLoad(beneath, beside, 0);
    front = min(front, other.w);
    if (other.w > under.w) { under = other; bare = beside; }
  }
  if (under.w < least) { discard; }
  var hidden = 0.0;
  if (front < least) { hidden = saturate((under.w - own.w) / max(under.w - front, 1e-4)); }
  else { under = own; bare = pixel; }
  if (hidden > 0.97) { discard; }
  let away = distance(frame.camera.xyz, p);
  let dir = (p - frame.camera.xyz) / away;
  let near = 1.0 - smoothstep(0.05, 0.4, footprint);

  var here = Current();
  if (isStream) { here = currentAt(p.xz); }
  let fast = length(here.speed);
  let calm = 1.0 - smoothstep(0.04, 0.30, fast);
  let froth = saturate(here.white + 0.75 * here.scum * smoothstep(0.30, 0.62, noise(p.xz * 2.3 - here.speed * 0.2)));
  let falls = smoothstep(0.25, 0.6, length(here.slope));
  let moving = carriedBy(here.speed, p.xz, footprint, froth > 0.04, falls);
  let rough = 0.05 * (1.0 - calm) + 0.42 * smoothstep(0.12, 1.5, fast) + 0.35 * here.white;
  let slope = here.slope + moving.slope * rough + breezeAt(p.xz, near) * calm;
  let n = normalize(vec3f(-slope.x, 1.0, -slope.y));

  // Down through the surface to whatever lies there. Where that comes out on the screen is where to look for it.
  let toFloor = max((under.w - far) / max(dot(dir, facing()), 0.05), 0.0);
  let straight = toFloor * max(-dir.y, 0.03);
  let bent = refract(dir, n, 1.0 / 1.333);
  let at = frame.steadyViewProjection * vec4f(p + bent * min(straight, 0.9) / max(-bent.y, 0.3), 1.0);
  let uv = clamp(at.xy / at.w * vec2f(0.5, -0.5) + 0.5, vec2f(0.002), vec2f(0.998));
  let size = vec2f(textureDimensions(beneath));
  var seen = textureLoad(beneath, vec2i(uv * size), 0);
  var light = textureSampleLevel(behind, smoothly, uv, 0.0).rgb;
  // What stands in front of the water is not in it
  if (seen.w < far) { seen = under; light = textureLoad(behind, bare, 0).rgb; }
  let depth = min(max((seen.w - far) / max(dot(dir, facing()), 0.05), 0.0) * max(-dir.y, 0.03), straight + 0.5);

  let sun = sunOnLeaf(p);
  let shade = 1.0 - 0.45 * textureSampleLevel(damps, smoothly, mapUv(p.xz), 0.0).g;
  let day = SKYLIGHT * shade + SUNLIGHT * sun * 0.55;
  let still = select(1.0, smoothstep(POOL + 0.22, POOL + 0.02, p.y), isStream);
  let path = depth * (1.1 + 1.0 / max(-bent.y, 0.3));
  // White water is full of air, and hardly anything shows through it
  let through = exp(-(mix(CLEAR, CLOUDY, still) + 2.0 * here.white * here.white) * path);
  let murk = mix(srgb(0.185, 0.18, 0.115), mix(srgb(0.205, 0.20, 0.125), srgb(0.28, 0.265, 0.17), noise(p.xz * 0.11 + 3.0)), still);
  let body = mix(murk, srgb(0.44, 0.50, 0.47), 0.5 * here.white) * day;
  var color = light * through + haze(body, p) * (1.0 - through);

  // Pollen, petals and bud scales that the wind has pushed in under the banks of the pool
  let lee = still * calm * smoothstep(0.42, 0.10, straight) * smoothstep(0.55, 0.70, cloudy(p.xz * vec2f(0.8, 1.3) + 23.0));
  let scum = lee * smoothstep(0.50, 0.62, noise(p.xz * 26.0) * 0.5 + 0.5 * noise(p.xz * 9.0)) * (1.0 - smoothstep(0.02, 0.10, footprint));
  color = mix(color, haze(srgb(0.56, 0.54, 0.34) * day, p), 0.55 * scum);

  var cover = 0.0;
  if (froth > 0.04) {
    // Solid white in the middle of it, and so thin at its edges that the water shows through
    let edge = 1.02 - 0.98 * froth;
    let thick = smoothstep(edge - 0.04, edge + 0.42, moving.lace);
    let thin = smoothstep(edge - 0.34, edge + 0.10, moving.lace);
    cover = max(0.94 * thick, 0.42 * thin) * smoothstep(0.04, 0.16, froth);
    let foam = srgb(0.93, 0.94, 0.925) * (day * 1.12 + 0.08) * (0.64 + 0.42 * thick + 0.32 * moving.lace)
      * (0.88 + 0.5 * saturate(dot(n, frame.sun.xyz)) * sun);
    color = mix(color, haze(foam, p), cover);
  }

  // It is only as much there as there is of it
  var edge = smoothstep(0.0, 0.014, straight);
  if (isStream) {
    // From the last wet cell it hangs down to the ground beside it, where there is no water
    let hangs = length(sheet.xz) / max(abs(sheet.y), 0.05) - length(here.slope);
    edge *= smoothstep(0.0015, 0.008, here.depth) * (1.0 - smoothstep(0.5, 1.2, hangs));
  }
  let clear = textureLoad(behind, bare, 0);
  let whole = textureLoad(behind, pixel, 0);
  var wet = clear.a * (1.0 - edge);
  let ringing = (1.0 - smoothstep(14.0, 42.0, away)) * onPaper();
  if (ringing > 0.0) { wet = max(wet, 0.55 * ringing * max(ripples(p.xz, 0.5, 70, footprint), ripples(p.xz + 0.4, 0.8, 700, footprint))); }
  var out: SceneOut;
  out.color = vec4f(max(whole.rgb + (1.0 - hidden) * edge * (color - clear.rgb), vec3f(0.0)), wet * (1.0 - hidden));
  out.surface = select(vec4f(n.xz, CREEK_ID, far), own, hidden > 0.5);
  out.velocity = motionVector(in.clip.xy, frame.previousViewProjection * vec4f(p, 1.0));
  out.gloss = vec2f((1.0 - hidden) * edge * (1.0 - cover) * (1.0 - 0.6 * scum) * mix(0.95, 0.80, here.white) * (1.0 - 0.72 * falls), step(0.75, n.y));
  return out;
}

@fragment
fn streamFragment(in: WaterOut) -> SceneOut {
  return waterOver(in, true);
}

@fragment
fn pondFragment(in: WaterOut) -> SceneOut {
  // Where the stream runs out into it, that is drawn there
  let cell = vec2i(floor((in.world.xz - FLOW.xy) * FINE - 0.5));
  let size = vec2i(textureDimensions(levels));
  if (all(cell >= vec2i(0)) && all(cell < size) && textureLoad(levels, cell, 0).r < STILL) { discard; }
  return waterOver(in, false);
}

struct DropletOut {
  @builtin(position) clip: vec4f,
  @location(0) uv: vec2f,
  @location(1) @interpolate(flat) world: vec3f,
  // How much there is of it to see, a number of its own, and whether it is afloat
  @location(2) @interpolate(flat) own: vec3f,
};

@vertex
fn dropsVertex(
  @location(0) place: vec4f,
  @location(1) speed: vec4f,
  @builtin(instance_index) drop: u32,
  @builtin(vertex_index) vertex: u32
) -> DropletOut {
  var out: DropletOut;
  if (place.w <= 0.0) { out.clip = vec4f(2.0, 2.0, 2.0, 1.0); return out; }
  let corner = vec2f(f32(vertex & 1u), f32(vertex >> 1u)) * 2.0 - 1.0;
  let away = distance(place.xyz, frame.camera.xyz);
  let isAfloat = speed.w < 0.0;
  let radius = abs(speed.w);
  // One smaller than a pixel is as large as one, and fainter
  let pixel = 1.1 * away / frame.viewport.y;
  let extent = max(radius, pixel);
  var world = place.xyz;
  if (isAfloat) {
    world += vec3f(corner.x, 0.0, corner.y) * extent * 1.5 + vec3f(0.0, 0.003, 0.0);
  } else {
    // Drawn out along the way it flies
    let toEye = (frame.camera.xyz - place.xyz) / away;
    let along = speed.xyz * 0.009;
    let run = along + normalize(along + vec3f(0.0, 1e-4, 0.0)) * extent;
    world += run * corner.y + normalize(cross(run, toEye)) * extent * corner.x;
  }
  out.clip = project(world);
  out.uv = corner * select(1.0, 1.5, isAfloat);
  out.world = place.xyz;
  let share = radius / extent;
  out.own = vec3f(share * select(0.75, smoothstep(0.0, 0.5, place.w) * 0.55, isAfloat), hash1(drop * 37u + 11u), f32(isAfloat));
  return out;
}

@fragment
fn dropsFragment(in: DropletOut) -> SceneOut {
  let far = 1.0 / in.clip.w;
  let soft = clamp(fwidth(in.uv.x) * 0.7, 0.06, 0.6);
  if (textureLoad(beneath, vec2i(in.clip.xy), 0).w < far - 0.01) { discard; }
  var cover = 0.0;
  var pearl = 0.0;
  if (in.own.z > 0.5) {
    // A few bubbles that hold together, with a rim to each
    let turn = TAU * in.own.y;
    let axis = vec2f(cos(turn), sin(turn));
    let q = mat2x2f(axis, vec2f(-axis.y, axis.x)) * in.uv;
    let a = length(q);
    let b = length(q - vec2f(0.86, 0.30)) * 1.55;
    let c = length(q + vec2f(0.34, 0.92)) * 1.9;
    let r = min(a, min(b, c));
    cover = (1.0 - smoothstep(1.0 - soft, 1.0 + soft, r)) * mix(0.55, 1.0, smoothstep(0.25, 0.85, r));
    pearl = 1.0 - smoothstep(0.10, 0.45, length(in.uv + vec2f(0.25, 0.35)));
  } else {
    let r = length(in.uv);
    cover = 1.0 - smoothstep(0.35, 1.0, r);
  }
  cover *= in.own.x;
  if (cover < 0.01) { discard; }
  let day = SKYLIGHT * 0.95 + SUNLIGHT * sunOnLeaf(in.world) * 0.6;
  var out: SceneOut;
  out.color = vec4f(haze(srgb(0.88, 0.91, 0.91) * day * (0.85 + 0.35 * pearl), in.world), cover);
  out.gloss = vec2f(cover, 0.0);
  return out;
}
