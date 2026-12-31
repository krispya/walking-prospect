// What stands between the eye and the child, or right before the eye, is seen through. It keeps its size and
// its shadow, and only some of its pixels are painted. Those that are go by a fine even pattern, which the
// painter makes one with what is behind. See dabs in paint.wgsl.

/** How near the eye things are when nothing is left of them and when they are whole, next to how far off the child is. */
const LEAFY = vec2f(0.13, 0.6);
/** What is built is not so easily walked into, and the floor has to stay under the child. */
const BUILT = vec2f(0.07, 0.24);

/** Where things in front of the child begin to show, and are whole, in metres round them. */
const ASIDE = vec2f(0.42, 1.5);

/** How solid something is, from 0 to 1. */
fn solidAt(p: vec3f, near: vec2f) -> f32 {
  let eye = frame.camera.xyz;
  let foot = frame.child.xyz;
  let ahead = foot + vec3f(0.0, 0.8, 0.0) - eye;
  let far = max(length(ahead), 0.01);
  let along = dot(p - eye, ahead) / far;
  // Where it is seen, out where the child is
  let seen = eye + (p - eye) * far / max(along, 0.05);
  let body = vec3f(foot.x, clamp(seen.y, foot.y + 0.35, foot.y + frame.child.w - 0.15), foot.z);
  let aside = smoothstep(ASIDE.x, ASIDE.y, distance(seen, body));
  // Nothing beside them or behind them is in the way, nor is anything as low as their feet
  let beside = smoothstep(far - 0.6, far, along);
  let low = 1.0 - smoothstep(0.3, 0.6, p.y - foot.y);
  return max(max(aside, beside), low) * smoothstep(near.x * far, near.y * far, distance(p, eye));
}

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
