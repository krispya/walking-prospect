// Draws the sprigs once, at every size they are seen at, to be looked up from then on. The last
// sizes are the ragged blots that a sprig is from far off.

@group(0) @binding(0) var pressings: texture_storage_2d_array<rgba8unorm, write>;

@compute @workgroup_size(8, 8, 4)
fn press(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(pressings).x;
  if (id.x >= size || id.y >= size || id.z >= arrayLength(&sheets)) { return; }
  let uv = (vec2f(id.xy) + 0.5) / f32(size);
  let pixel = 1.0 / f32(size);
  let it = sheets[id.z];
  let p = vec2f(uv.x, (uv.y - 0.5) * 0.9);
  let seed = hash1(u32(it.seed) + 5u);
  var out: vec4f;
  switch u32(it.placed) {
    case NEEDLES: { out = needlesAt(p, seed, pixel); }
    case FRONDS: { out = frondAt(p, seed, pixel); }
    case TASSEL: { out = tasselAt(p, seed, pixel); }
    case TUFT: { out = tuftAt(uv, u32(it.seed) * 977u, pixel); }
    default: { out = partsAt(p, it, pixel); }
  }
  textureStore(pressings, id.xy, id.z, out);
}
