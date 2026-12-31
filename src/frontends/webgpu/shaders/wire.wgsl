/**
 * The mesh of the fences: black wire, welded into squares of five centimeters. It is finer than a pixel from
 * a few steps off, so this works out how much of each pixel there is wire in. It goes over the finished picture,
 * like the rain. The painter would take lines so thin for dirt, and the upscaler looks for them where the
 * things behind them were in the frames before, which leaves a gray smear as soon as one walks.
 */
struct WireOut {
  @builtin(position) clip: vec4f,
  @location(0) world: vec3f,
  @location(1) normal: vec3f,
  // Meters along the fence, and up from the foot of it
  @location(2) mesh: vec2f,
};

@vertex
fn wireVertex(@location(0) position: vec3f, @location(1) normal: vec3f, @location(2) mark: vec2f) -> WireOut {
  let clip = frame.steadyViewProjection * vec4f(position, 1.0);
  return WireOut(clip, position, normal, vec2f(mark.y, fract(mark.x) / 0.98 * WIRE_HIGH));
}

/** How much of a stretch of x there are lines in, that lie one to a unit and are so wide. */
fn linesIn(x: f32, wide: f32, stretch: f32) -> f32 {
  let a = x - 0.5 * stretch;
  let b = x + 0.5 * stretch;
  return (floor(b) * wide + min(fract(b), wide) - floor(a) * wide - min(fract(a), wide)) / stretch;
}

/** How much of a point of the display has nothing before it that is nearer than this. */
fn clearTo(uv: vec2f, far: f32) -> f32 {
  let size = vec2f(textureDimensions(surfaces));
  // The scene is drawn a part of a pixel to one side, and its pixels are larger than those of the display
  let at = uv * size - frame.display.zw - 0.5;
  let f = fract(at);
  let corner = vec2i(floor(at));
  var clear = 0.0;
  for (var i = 0; i < 4; i++) {
    let o = vec2i(i & 1, i >> 1);
    let away = textureLoad(surfaces, clamp(corner + o, vec2i(0), vec2i(size) - 1), 0).w;
    let share = mix(1.0 - f, f, vec2f(o));
    // The rail that it ends in is only a centimeter thicker than it is
    clear += step(far * 0.9995, away) * share.x * share.y;
  }
  return clear;
}

@fragment
fn wireFragment(in: WireOut) -> @location(0) vec4f {
  const APART = 0.0508;
  const THICK = 0.0036;
  let q = in.mesh / APART;
  let pixel = max(fwidth(q), vec2f(1e-4));
  let ray = in.world - frame.camera.xyz;
  let away = length(ray);
  let toEye = -ray / away;
  // Seen along the fence they stand closer together than they are thick
  let square = max(abs(dot(toEye, normalize(in.normal))), 0.05);
  let lines = vec2f(linesIn(q.x, min(THICK / (APART * square), 0.9), pixel.x), linesIn(q.y, THICK / APART, pixel.y));
  let cover = 1.0 - (1.0 - lines.x) * (1.0 - lines.y);
  // Drops hang in the squares, and have the sky in them
  let bead = step(0.86, hashCell(i32(floor(q.x)), i32(floor(q.y)) + 5)) * smoothstep(0.35, 0.05, max(pixel.x, pixel.y))
    * smoothstep(0.17, 0.10, length(fract(q) - vec2f(0.5, 0.93)));
  let uv = in.clip.xy / frame.display.xy;
  let clear = clearTo(uv, 1.0 / in.clip.w);
  if (clear <= 0.0) { discard; }
  let light = mix(srgb(0.10, 0.105, 0.11) * SKYLIGHT, SKYLIGHT * 0.8, max(0.06, bead));
  let color = develop(haze(light, in.world)) * (1.0 - smoothstep(0.80, 1.0, frame.painting.y) * inCorners(uv));
  // It is painted when what is behind it is, and the paper has none of it
  var washed = 1.0;
  if (frame.painting.y < 1.0) {
    washed = smoothstep(0.0, 0.3, 1.0 - frontAt(in.world, -toEye, away) / max(pow(EVERYTHING, frame.painting.y) - 1.0, 0.001));
  }
  let shown = washed * solidAt(in.world, LEAFY) * clear;
  return vec4f(encoded(color), max(cover, 0.7 * bead) * shown);
}
