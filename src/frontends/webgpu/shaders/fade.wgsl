// What stands between the eye and the child, or right before the eye, is seen through. It keeps its size and
// its shadow, and only some of its pixels are painted. Those that are go by a fine even pattern, which the
// painter makes one with what is behind. See dabs in paint.wgsl.

/**
 * Which samples of a pixel are left of something so solid. Everything in the same pixel goes by the same ones, so that
 * one leaf behind another is no harder to see through than one alone.
 */
fn leftOf(pixel: vec2f, solid: f32) -> u32 {
  if (solid >= 1.0) { return (1u << SAMPLES) - 1u; }
  // Any few pixels next to each other have numbers spread evenly from 0 to 1. Where the upscaler makes one
  // picture of many frames each has another every time, and the shift of the frame is as evenly spread.
  let own = fract(52.9829189 * fract(dot(floor(pixel), vec2f(0.06711056, 0.00583715))) + frame.display.z + frame.display.w * 0.618);
  if (SAMPLES == 1u) { return select(0u, 1u, solid > own); }
  // So many of the four, and one more in some pixels than in others
  return array<u32, 5>(0u, 1u, 9u, 7u, 15u)[u32(solid * 4.0 + own)];
}

/** Whether something is so near the eye that there is nothing left of it. */
fn isAtEye(p: vec3f) -> bool {
  return viewer == 0u && distance(p, frame.camera.xyz) < LEAFY.x * distance(frame.child.xyz + vec3f(0.0, 0.8, 0.0), frame.camera.xyz);
}
