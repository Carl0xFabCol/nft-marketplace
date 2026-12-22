// A small WebGL2 fluid (semi-Lagrangian advection + pressure projection) that
// covers the whole landing façade with one sheet of dark, dense smoke. The pointer
// adds momentum and a pressure source, so the smoke is pushed apart and closes again.

const vertex = `#version 300 es
out vec2 uv;
void main() {
  uv = vec2(gl_VertexID == 1 ? 2. : 0., gl_VertexID == 2 ? 2. : 0.);
  gl_Position = vec4(uv * 2. - 1., 0., 1.);
}`

// Positions and velocities use the hero height as their unit, measured from the
// bottom left of the whole area. "size" is that area.
const head = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 uv;
out vec4 color;
uniform sampler2D velocity, field;
uniform vec2 texel;
uniform vec2 size;
uniform float dt, time;
uniform vec2 from, to, push;
uniform float radius, power;
float brush(float reach) {
  vec2 p = uv * size, line = to - from;
  float along = clamp(dot(p - from, line) / max(dot(line, line), 1e-6), 0., 1.);
  vec2 away = p - from - line * along;
  return power * exp(-dot(away, away) / (reach * reach));
}
float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * .1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * f * (f * (f * 6. - 15.) + 10.);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.), f.x), f.y);
}
`

const programs = {
  advect: `void main() {
    vec2 v = texture(velocity, uv).xy;
    v = texture(velocity, uv - dt * v / size).xy * exp(-1.1 * dt);
    v += push * brush(radius);
    color = vec4(clamp(v, -4., 4.), 0., 1.);
  }`,
  curl: `void main() {
    float l = texture(velocity, uv - vec2(texel.x, 0.)).y, r = texture(velocity, uv + vec2(texel.x, 0.)).y;
    float b = texture(velocity, uv - vec2(0., texel.y)).x, t = texture(velocity, uv + vec2(0., texel.y)).x;
    color = vec4(.5 * (r - l - t + b) / (texel.y * size.y), 0., 0., 1.);
  }`,
  swirl: `void main() {
    float l = abs(texture(field, uv - vec2(texel.x, 0.)).x), r = abs(texture(field, uv + vec2(texel.x, 0.)).x);
    float b = abs(texture(field, uv - vec2(0., texel.y)).x), t = abs(texture(field, uv + vec2(0., texel.y)).x);
    vec2 slope = vec2(r - l, t - b);
    slope /= length(slope) + 1e-3;
    float spin = texture(field, uv).x;
    vec2 v = texture(velocity, uv).xy + dt * 22. * texel.y * size.y * spin * vec2(slope.y, -slope.x);
    color = vec4(clamp(v, -4., 4.), 0., 1.);
  }`,
  divergence: `void main() {
    float l = texture(velocity, uv - vec2(texel.x, 0.)).x, r = texture(velocity, uv + vec2(texel.x, 0.)).x;
    float b = texture(velocity, uv - vec2(0., texel.y)).y, t = texture(velocity, uv + vec2(0., texel.y)).y;
    color = vec4(.5 * (r - l + t - b) / (texel.y * size.y) - 3.2 * brush(radius * .8), 0., 0., 1.);
  }`,
  pressure: `uniform sampler2D source;
  void main() {
    float sum = texture(field, uv - vec2(texel.x, 0.)).x + texture(field, uv + vec2(texel.x, 0.)).x
      + texture(field, uv - vec2(0., texel.y)).x + texture(field, uv + vec2(0., texel.y)).x;
    color = vec4((sum - texel.y * texel.y * size.y * size.y * texture(source, uv).x) * .25, 0., 0., 1.);
  }`,
  project: `void main() {
    float l = texture(field, uv - vec2(texel.x, 0.)).x, r = texture(field, uv + vec2(texel.x, 0.)).x;
    float b = texture(field, uv - vec2(0., texel.y)).x, t = texture(field, uv + vec2(0., texel.y)).x;
    color = vec4(texture(velocity, uv).xy - .5 * vec2(r - l, t - b) / (texel.y * size.y), 0., 1.);
  }`,
  fill: `void main() { color = vec4(1., 0., 0., 1.); }`,
  // r: how much smoke is here. gb: how far this smoke has been carried, so its
  // texture travels with the flow instead of staying pinned to the page.
  smoke: `void main() {
    vec2 back = dt * texture(velocity, uv).xy;
    vec4 s = texture(field, uv - back / size);
    s.gb = (s.gb - back) * exp(-.3 * dt);
    s.r += (1. - s.r) * (1. - exp(-.74 * dt));
    s.r *= 1. - min(.97, 6.4 * dt * brush(radius));
    color = s;
  }`,
  draw: `uniform vec2 viewAt, viewSize;
  uniform float thin;
  float fbm(vec2 p) {
    float sum = 0., size = .5;
    for (int i = 0; i < 3; i++) {
      sum += size * noise(p);
      p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.3;
      size *= .5;
    }
    return sum;
  }
  void main() {
    vec2 at = viewAt + uv * viewSize;
    vec4 s = texture(field, at / size);
    vec2 p = at + s.gb;
    vec2 q = p * 1.9 + vec2(time * .02, -time * .035);
    vec2 warp = vec2(fbm(q + vec2(0., time * .03)), fbm(q + vec2(5.2, 1.3 - time * .025)));
    float n = fbm(q * 1.15 + 2.3 * warp);
    float cover = smoothstep(.12, .8, s.r + (n - .48) * .6 * (1.25 - s.r) - thin * (.6 + 1.2 * (1. - n)));
    cover *= 1. - smoothstep(.75, 1., thin);
    // The same tone as --smoke in landing.css, with visible folds.
    vec3 tint = vec3(.018, .086, .074) * (1. + 1.32 * (n - .48));
    tint += (hash(gl_FragCoord.xy + fract(time)) - .5) / 255.;
    color = vec4(tint * cover, cover);
  }`,
}

type Point = { x: number; y: number }
type Target = { texture: WebGLTexture; buffer: WebGLFramebuffer; width: number; height: number }
/** Each sampler reads the texture unit of its place in the list. */
type Program = { id: WebGLProgram; samplers: string[]; uniforms: [string, WebGLUniformLocation][] }

// Leaving the landing: the smoke holds while the façade fades behind it, then thins
// out. Keep in step with [data-leaving] in transition.css and LEAVE_MS.
const HOLD_MS = 450
const THIN_MS = 650

// Fast screens would run the fluid twice as often for the same look.
const MIN_FRAME_MS = 10.5
// A GPU that takes longer than this, frame after frame, gets less to draw.
const SLOW_FRAME_MS = 24
const SLOW_FRAMES = 30
const MAX_PIXELS = 1e6
const MIN_PIXELS = 2.5e5

/**
 * Starts the smoke. Returns a cleanup function, or null when the browser cannot
 * run it. onLost reports a later failure: shaders that do not link, or a lost context.
 */
export function startSmoke(canvas: HTMLCanvasElement, area: HTMLElement, onReady: () => void, onLost: () => void) {
  const context = canvas.getContext("webgl2", { alpha: true, antialias: false, depth: false, powerPreference: "low-power" })
  if (!context || context.isContextLost()) return null
  const gl = context
  if (!gl.getExtension("EXT_color_buffer_float") && !gl.getExtension("EXT_color_buffer_half_float")) return null

  const vertexArray = gl.createVertexArray()
  gl.bindVertexArray(vertexArray)

  function link(source: string) {
    const id = gl.createProgram()
    for (const [type, text] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, head + source]] as const) {
      const shader = gl.createShader(type)
      if (!shader) return null
      gl.shaderSource(shader, text)
      gl.compileShader(shader)
      gl.attachShader(id, shader)
      gl.deleteShader(shader)
    }
    gl.linkProgram(id)
    return id
  }
  function inspect(id: WebGLProgram): Program | null {
    if (!gl.getProgramParameter(id, gl.LINK_STATUS)) return null
    const samplers: string[] = [], uniforms: Program["uniforms"] = []
    const count = gl.getProgramParameter(id, gl.ACTIVE_UNIFORMS) as number
    gl.useProgram(id)
    for (let i = 0; i < count; i++) {
      const info = gl.getActiveUniform(id, i)
      const location = info && gl.getUniformLocation(id, info.name)
      if (!location) continue
      if (info.type === gl.SAMPLER_2D) gl.uniform1i(location, samplers.push(info.name) - 1)
      else uniforms.push([info.name, location])
    }
    return { id, samplers, uniforms }
  }
  // The driver compiles in the background; asking for a result too early would
  // freeze the page, right when it is animating in.
  const names = Object.keys(programs) as (keyof typeof programs)[]
  const linked = names.map(name => link(programs[name]))
  if (linked.includes(null)) return null
  const parallel = gl.getExtension("KHR_parallel_shader_compile")
  const compiled = {} as Record<keyof typeof programs, Program>

  let targets: Target[] = []
  function target(width: number, height: number): Target {
    const texture = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, width, height, 0, gl.RGBA, gl.HALF_FLOAT, null)
    for (const key of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, key, gl.LINEAR)
    for (const key of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, key, gl.CLAMP_TO_EDGE)
    const buffer = gl.createFramebuffer()
    gl.bindFramebuffer(gl.FRAMEBUFFER, buffer)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0)
    gl.clearColor(0, 0, 0, 1)
    gl.clear(gl.COLOR_BUFFER_BIT)
    const made = { texture, buffer, width, height }
    targets.push(made)
    return made
  }
  function release() {
    for (const { texture, buffer } of targets) {
      gl.deleteTexture(texture)
      gl.deleteFramebuffer(buffer)
    }
    targets = []
  }

  let pixels = MAX_PIXELS
  // In CSS pixels: the height of the hero.
  let unit = 1
  let size: Point = { x: 1, y: 1 }
  let velocity: Target[] = [], pressure: Target[] = [], smoke: Target[] = []
  let scratch: Target
  function resize() {
    const box = area.getBoundingClientRect()
    if (!box.width || !box.height || !canvas.clientHeight) return
    // Smoke is soft: about a million pixels is plenty at any screen size.
    const scale = Math.min(1, Math.sqrt(pixels / (canvas.clientWidth * canvas.clientHeight)))
    const w = Math.round(canvas.clientWidth * scale), h = Math.round(canvas.clientHeight * scale)
    if (w !== canvas.width || h !== canvas.height) {
      canvas.width = w
      canvas.height = h
    }
    unit = area.firstElementChild?.clientHeight || box.height
    const next = { x: box.width / unit, y: box.height / unit }
    if (targets.length && Math.abs(next.x - size.x) + Math.abs(next.y - size.y) < 1e-3) return
    size = next
    release()
    const cell = Math.max(Math.sqrt(size.x / 26000), Math.sqrt(size.x * size.y / 90000), size.y / 1300)
    const across = Math.round(size.x / cell), cells = Math.round(size.y / cell)
    velocity = [target(across, cells), target(across, cells)]
    pressure = [target(across, cells), target(across, cells)]
    scratch = target(across, cells)
    smoke = [target(across * 3, cells * 3), target(across * 3, cells * 3)]
    pass("fill", smoke[0], {})
  }

  type Values = Record<string, number | Point | Target>
  function pass(name: keyof typeof programs, output: Target | null, values: Values) {
    const { id, samplers, uniforms } = compiled[name]
    gl.useProgram(id)
    gl.viewport(0, 0, output?.width ?? canvas.width, output?.height ?? canvas.height)
    for (const [key, location] of uniforms) {
      const value = key === "size" ? size : values[key]
      if (typeof value === "number") gl.uniform1f(location, value)
      else if (value && "x" in value) gl.uniform2f(location, value.x, value.y)
    }
    for (const [unit, key] of samplers.entries()) bind(unit, values[key] as Target)
    draw(output)
  }
  function bind(unit: number, { texture }: Target) {
    gl.activeTexture(gl.TEXTURE0 + unit)
    gl.bindTexture(gl.TEXTURE_2D, texture)
  }
  function draw(output: Target | null) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, output?.buffer ?? null)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }

  const touch = window.matchMedia("(hover: none)").matches
  let pointer: Point | null = null
  let previous: Point | null = null
  let lastTouched = -Infinity
  let used = false
  let clock = 0

  /** The part of the area that the canvas shows right now. */
  function view() {
    const seen = canvas.getBoundingClientRect()
    return { y: (area.getBoundingClientRect().bottom - seen.bottom) / unit, height: seen.height / unit }
  }

  function guide(): Point | null {
    if (pointer) return pointer
    // One pass on arrival shows that the smoke moves. Touch screens have no
    // hover, so there it keeps wandering slowly.
    const t = clock - .5
    if (t > 0 && t < 2.6 && !used) {
      const k = t / 2.6
      return { x: size.x * (.2 + .6 * k), y: size.y - .4 + .13 * Math.sin(k * Math.PI * 2) }
    }
    if (touch && t > 2.6 && clock - lastTouched > 2) {
      const { y, height } = view()
      return { x: size.x * (.5 + .36 * Math.sin(t * .55)), y: y + height * (.62 + .2 * Math.sin(t * .83)) }
    }
    return null
  }

  function step(dt: number) {
    const now = guide()
    const start = previous ?? now
    previous = now
    const idle = { x: 0, y: 0 }
    const to = now ?? idle, from = start && now ? start : to
    const pushX = (to.x - from.x) / dt, pushY = (to.y - from.y) / dt
    const speed = Math.hypot(pushX, pushY)
    const limit = Math.min(1, 2.5 / (speed || 1)) * .16
    const values: Values = {
      dt, time: clock, from, to, radius: Math.min(.07, size.x * .1),
      push: { x: pushX * limit, y: pushY * limit },
      // A resting pointer still holds the smoke open, just more gently.
      power: now ? Math.min(1, .3 + speed * 1.4) : 0,
      texel: { x: 1 / scratch.width, y: 1 / scratch.height },
    }
    values.velocity = velocity[0]
    pass("advect", velocity[1], values)
    values.velocity = velocity[1]
    pass("curl", scratch, values)
    values.field = values.source = scratch
    pass("swirl", velocity[0], values)
    values.velocity = velocity[0]
    pass("divergence", scratch, values)
    values.field = pressure[0]
    pass("pressure", pressure[1], values)
    pressure.reverse()
    // Most of the passes of a frame: only the field changes from one to the next.
    const field = compiled.pressure.samplers.indexOf("field")
    for (let i = pixels < MAX_PIXELS ? 10 : 18; i > 1; i--) {
      bind(field, pressure[0])
      draw(pressure[1])
      pressure.reverse()
    }
    values.field = pressure[0]
    pass("project", velocity[1], values)
    velocity.reverse()
    values.velocity = velocity[0]
    values.field = smoke[0]
    pass("smoke", smoke[1], values)
    smoke.reverse()
  }

  let frame = 0
  let last = 0
  let visible = true
  let begun = false
  let ready = false
  // Milliseconds into the exit. It runs back if the page is not left after all.
  let exit = 0
  let slowFrames = 0
  function tick(now: number) {
    frame = requestAnimationFrame(tick)
    const gap = now - last
    if (gap < MIN_FRAME_MS) return
    slowFrames = gap > SLOW_FRAME_MS ? slowFrames + 1 : Math.max(0, slowFrames - 1)
    if (slowFrames > SLOW_FRAMES && pixels > MIN_PIXELS) {
      pixels /= 2
      slowFrames = 0
      resize()
    }
    // Real time, not the capped step, so it ends with the rest of the dissolve.
    const leaving = "leaving" in document.documentElement.dataset
    exit = Math.min(HOLD_MS + THIN_MS, Math.max(0, exit + (leaving ? 1 : -1) * (now - last)))
    const thin = Math.max(0, exit - HOLD_MS) / THIN_MS
    const dt = Math.min(1 / 30, Math.max(1 / 240, (now - last) / 1000))
    last = now
    clock += dt
    step(dt)
    const { y, height } = view()
    pass("draw", null, { field: smoke[0], time: clock, thin, viewAt: { x: 0, y }, viewSize: { x: size.x, y: height } })
    if (!ready) {
      ready = true
      onReady()
    }
  }
  function run() {
    cancelAnimationFrame(frame)
    if (!begun || !visible || document.hidden || gl.isContextLost()) return
    last = performance.now()
    frame = requestAnimationFrame(tick)
  }

  function move(event: PointerEvent) {
    const box = area.getBoundingClientRect()
    const x = (event.clientX - box.left) / unit
    const y = (box.bottom - event.clientY) / unit
    const inside = y >= 0 && y <= size.y && x >= 0 && x <= size.x
    if (inside && !pointer) previous = null
    pointer = inside ? { x, y } : null
    if (inside) used = true
    lastTouched = clock
  }
  function leave() {
    pointer = previous = null
    lastTouched = clock
  }
  function lift(event: PointerEvent) {
    if (event.pointerType !== "mouse") leave()
  }
  function lost(event: Event) {
    event.preventDefault()
    cancelAnimationFrame(frame)
    onLost()
  }

  const sizes = new ResizeObserver(resize)
  const sight = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting
    run()
  })
  function begin() {
    if (parallel && !linked.every(id => gl.getProgramParameter(id!, parallel.COMPLETION_STATUS_KHR))) {
      frame = requestAnimationFrame(begin)
      return
    }
    for (const [i, name] of names.entries()) {
      const program = inspect(linked[i]!)
      if (!program) return onLost()
      compiled[name] = program
    }
    resize()
    if (!targets.length || gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) return onLost()
    begun = true
    sizes.observe(area)
    sizes.observe(canvas)
    sight.observe(area)
    run()
  }
  const listeners = new AbortController()
  const { signal } = listeners
  window.addEventListener("pointermove", move, { signal, passive: true })
  window.addEventListener("pointerup", lift, { signal })
  window.addEventListener("pointercancel", lift, { signal })
  window.addEventListener("blur", leave, { signal })
  document.documentElement.addEventListener("pointerleave", leave, { signal })
  document.addEventListener("visibilitychange", run, { signal })
  canvas.addEventListener("webglcontextlost", lost, { signal })
  frame = requestAnimationFrame(begin)

  return () => {
    cancelAnimationFrame(frame)
    listeners.abort()
    sizes.disconnect()
    sight.disconnect()
    release()
    for (const id of linked) gl.deleteProgram(id)
    gl.deleteVertexArray(vertexArray)
    // Free the context once the canvas is really gone (React may reuse it at once).
    setTimeout(() => { if (!canvas.isConnected) gl.getExtension("WEBGL_lose_context")?.loseContext() })
  }
}
