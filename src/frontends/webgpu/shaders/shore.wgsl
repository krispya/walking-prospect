// Stones along the edge of the stream: low, rounded and half sunk in the mud.
struct ShoreOut {
  @builtin(position) clip: vec4f,
  @location(0) world: vec3f,
  @location(1) normal: vec3f,
  @location(2) uv: vec2f,
  @location(3) @interpolate(flat) material: vec4f,
};

@vertex
fn shoreVertex(
  @location(0) base: vec4f,
  @location(1) shape: vec4f,
  @builtin(vertex_index) vertex: u32,
  @builtin(instance_index) instance: u32
) -> ShoreOut {
  let key = instance * 7919u;
  let seed = hash1(key);
  let side = (max(1u, vertex) - 1u) / 2u;
  let edge = vertex > 0u && (vertex & 1u) == 0u;
  let jitter = hash1(key + 2u * side + 1u);
  let angle = TAU * ((f32(side) + jitter * 0.52) / SHORE_SIDES + seed);
  let radial = vec2f(cos(angle), sin(angle));
  let variation = (hash1(key + 2u * side + 2u) - 0.5) * 0.43;
  let ring = select(0.62, 1.06, edge);
  let uv = select(radial * ring * (1.0 + variation), vec2f(0.0), vertex == 0u);
  let forward = normalize(shape.xy);
  let across = vec2f(-forward.y, forward.x);
  let near = 1.0 - smoothstep(15.0, 25.0, distance(base.xyz, frame.camera.xyz));
  let xz = base.xz + (shape.xy * uv.x + across * shape.z * uv.y) * near;
  var rise = select(0.68 + 0.28 * jitter, -0.56, edge);
  if (vertex == 0u) { rise = 1.0; }
  let h = base.w * rise * near;
  let world = vec3f(xz.x, base.y + h, xz.y);
  let slope = (forward * uv.x + across * uv.y * 1.42) * select(0.79, 2.5, edge);
  var out: ShoreOut;
  out.clip = project(world);
  out.world = world;
  out.normal = vec3f(slope.x, 1.0, slope.y);
  out.uv = uv;
  out.material = vec4f(base.w, shape.w, seed, hash1(key + 93u));
  return out;
}

@fragment
fn shoreFragment(in: ShoreOut) -> SceneOut {
  let seed = in.material.z;
  let p = in.world;
  let r = length(in.uv);
  let n = normalize(in.normal);
  let q = in.uv + 41.0 * seed;
  let tuft = noise(q * 5.7);
  let grit = noise(q * 22.0);
  let facing = dot(n, frame.sun.xyz);
  let rim = smoothstep(0.38, 0.95, r);
  let light = sunOnLeaf(p);
  // Dark where the water laps at it, and the rain has wet the rest
  let wet = max(1.0 - smoothstep(0.012, 0.115, in.material.y), currentAt(p.xz).soak);
  let quartz = mix(srgb(0.25, 0.24, 0.23), srgb(0.55, 0.52, 0.47), seed);
  let slate = mix(srgb(0.20, 0.205, 0.21), srgb(0.47, 0.465, 0.445), seed);
  var color = mix(quartz, slate, smoothstep(0.46, 0.69, in.material.w));
  color *= (0.82 + 0.35 * grit) * (0.70 - 0.30 * wet);
  let gloss = 0.14 + 0.36 * wet;
  let sun = saturate(0.22 + 0.75 * facing + 0.42 * (tuft - 0.5));
  let lit = color * (SKYLIGHT * (0.55 + 0.45 * n.y) + SUNLIGHT * light * sun) * (1.0 - 0.45 * rim);
  var out: SceneOut;
  out.color = vec4f(haze(lit, p), 0.0);
  out.surface = vec4f(n.xz, 1.42 + 0.11 * seed, 1.0 / in.clip.w);
  out.gloss = vec2f(gloss * saturate(n.y), 0.0);
  out.velocity = motionVector(in.clip.xy, frame.previousViewProjection * vec4f(p, 1.0));
  return out;
}
