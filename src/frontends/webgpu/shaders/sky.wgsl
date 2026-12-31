// What is too far off to walk to: the woods on the far side of everything, in the mist, and over them one
// gray cloud that it rains out of.

struct SkyOut {
  @builtin(position) clip: vec4f,
  @location(0) ndc: vec2f,
};

@vertex
fn skyVertex(@builtin(vertex_index) vertex: u32) -> SkyOut {
  var out: SkyOut;
  let corner = vec2f(f32((vertex << 1u) & 2u), f32(vertex & 2u));
  out.ndc = corner * 2.0 - 1.0;
  out.clip = vec4f(out.ndc, 1.0, 1.0);
  return out;
}

// Round on top with creases in between, at every size.
fn heaps(p: vec2f) -> f32 {
  let bent = p + 0.35 * vec2f(noise(p * 1.3 + 3.0), noise(p * 1.3 + 41.0));
  var sum = 0.0;
  var share = 0.5;
  var q = bent;
  for (var i = 0; i < 5; i++) {
    let n = noise(q);
    sum += share * mix(n, abs(2.0 * n - 1.0), select(0.55, 0.0, i == 0));
    q = vec2f(q.x * 1.68 - q.y * 1.27, q.x * 1.27 + q.y * 1.68) + 11.0;
    share *= 0.52;
  }
  return sum;
}

/** How high the woods stand all round, as the tangent of the angle over the horizon, by how far round it is. */
fn treetopsAt(turn: f32) -> f32 {
  let groves = noise(vec2f(turn * 34.0, 3.0));
  let crowns = noise(vec2f(turn * 230.0, 8.0));
  let boughs = noise(vec2f(turn * 900.0, 5.0));
  let twigs = noise(vec2f(turn * 3700.0, 5.0));
  return 0.022 + 0.024 * groves + 0.017 * sqrt(crowns) * (0.5 + groves) + 0.005 * boughs + 0.0025 * twigs;
}

@fragment
fn skyFragment(in: SkyOut) -> SceneOut {
  let far = frame.inverseViewProjection * vec4f(in.ndc, 1.0, 1.0);
  let dir = normalize(far.xyz / far.w - frame.camera.xyz);
  // How far round it is, clockwise from a little east of north, where there is no seeing past the trees
  let turn = fract(atan2(dir.z, dir.x) / TAU + 1.0 / 6.0);
  let up = dir.y / max(length(dir.xz), 0.001);
  let pixel = max(fwidth(up), 0.0008);
  let time = frame.camera.w;
  let toSun = frame.sun.xyz;
  let near = saturate(dot(dir, toSun));
  let sunny = frame.detail.z;
  var color = clearSky(dir);

  // One cloud from side to side, that comes in off the sea. It hangs in folds, dark where it is thick, and
  // they crowd together further off.
  let high = dir.xz / (max(dir.y, 0.0) + 0.17);
  let drift = vec2f(3.0, 1.5) + time * vec2f(0.011, -0.006);
  let heap = heaps(high * vec2f(0.55, 0.80) + drift);
  let toLight = heap - heaps(high * vec2f(0.55, 0.80) + drift + normalize(toSun.xz) * 0.16);
  let bank = noise(high * 0.36 + 7.0 + drift * 0.5);
  let deep = smoothstep(0.26, 0.60, heap * 0.62 + bank * 0.40 - 0.10 * sunny * pow(near, 5.0));
  let fold = mix(vec3f(0.80, 0.86, 0.91), DARK_CLOUD, deep);
  color = mix(color, fold, 0.62 * smoothstep(-0.02, 0.22, dir.y));
  // In a flat tone and a lighter one, as if laid on with a wide brush
  color *= 1.0 + 0.11 * smoothstep(0.01, 0.07, toLight) - 0.07 * smoothstep(-0.01, -0.07, toLight);
  // Rags of it lower down go by faster, darker than what is over them
  let rag = heaps(high * 1.35 + drift * 2.6 + 40.0) * 0.7 + 0.3 * noise(high * 0.8 + drift * 2.2 + 11.0);
  color = mix(color, vec3f(0.40, 0.455, 0.52), 0.42 * smoothstep(0.42, 0.60, rag) * smoothstep(0.03, 0.30, dir.y));

  // Under it hangs the rain that is on its way, in thin veils that the wind drags to one side and that go
  // all the way round without a seam
  let hang = turn * TAU + up * 0.30;
  let circle = vec2f(cos(hang), sin(hang));
  let curtain = 0.48 * noise(circle * 5.0 + time * 0.007 + 3.0) + 0.34 * noise(circle * 17.0 + time * 0.011 + up + 9.0)
    + 0.18 * noise(circle * 61.0 + up * 1.7 + 31.0);
  let falling = smoothstep(0.32, 0.68, curtain) * smoothstep(0.70, 0.15, up + 0.12 * bank);
  color = mix(color, vec3f(0.64, 0.71, 0.76), falling * 0.45);
  // The sun is a pale place in it, and that comes and goes
  color += sunburst(dir) * mix(1.0, 0.35, deep);
  var id = 40.0;
  var away = 820.0;

  // Past the last of the trees that are drawn as trees there are only more of them, in the mist
  let treetops = treetopsAt(turn);
  let wood = smoothstep(0.0, pixel, treetops - up);
  if (wood > 0.0) {
    // Rounded, and in no rows
    let at = vec2f(turn * TAU, up) * 150.0;
    let slanted = vec2f(at.x * 0.8 - at.y * 0.6, at.x * 0.6 + at.y * 0.8);
    let crown = 0.65 * noise(slanted) + 0.35 * noise(vec2f(at.x * 0.6 + at.y * 1.9, at.y * 0.6 - at.x * 1.9) + 17.0);
    let light = smoothstep(0.46, 0.60, crown + 0.5 * smoothstep(0.016, 0.0, treetops - up) - 0.15);
    let leaves = mix(srgb(0.25, 0.33, 0.24), srgb(0.50, 0.58, 0.34), light) * 1.1;
    color = mix(color, mix(leaves, airToward(near), airOver(300.0, near) * mix(1.0, 0.92, smoothstep(0.0, 0.05, up))), wood);
    id = mix(id, 6.0, wood);
    away = mix(away, 390.0, wood);
  }

  let world = frame.camera.xyz + dir * away;
  let old = frame.previousViewProjection * vec4f(world, 1.0);
  var out: SceneOut;
  out.color = vec4f(color, 0.0);
  out.surface = vec4f(0.0, 0.0, id, away * max(dot(dir, facing()), 0.01));
  out.velocity = motionVector(in.clip.xy, old);
  out.gloss = vec2f(0.0);
  return out;
}
