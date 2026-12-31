// How much is left of what stands between the eye and the child, or right before the eye. See fade.wgsl.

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
