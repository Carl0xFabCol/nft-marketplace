// A small WebGL2 fluid (semi-Lagrangian advection + pressure projection) that
// covers the hero with green smoke. The pointer adds momentum and a pressure
// source, so the smoke is pushed apart and then drifts back.

const vertex = `#version 300 es
out vec2 uv;
void main() {
  uv = vec2(gl_VertexID == 1 ? 2. : 0., gl_VertexID == 2 ? 2. : 0.);
  gl_Position = vec4(uv * 2. - 1., 0., 1.);
}`

// Positions and velocities use the hero height as their unit, so x runs 0..aspect.
const head = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 uv;
out vec4 color;
uniform sampler2D velocity, field;
uniform vec2 texel;
uniform float aspect, dt, time;
uniform vec2 from, to, push;
uniform float radius, power;
float brush(float size) {
  vec2 p = vec2(uv.x * aspect, uv.y), line = to - from;
  float along = clamp(dot(p - from, line) / max(dot(line, line), 1e-6), 0., 1.);
  vec2 away = p - from - line * along;
  return power * exp(-dot(away, away) / (size * size));
}
`

const programs = {
  advect: `void main() {
    vec2 v = texture(velocity, uv).xy;
    v = texture(velocity, uv - dt * v / vec2(aspect, 1.)).xy * exp(-1.1 * dt);
    v += push * brush(radius);
    color = vec4(clamp(v, -4., 4.), 0., 1.);
  }`,
  curl: `void main() {
    float l = texture(velocity, uv - vec2(texel.x, 0.)).y, r = texture(velocity, uv + vec2(texel.x, 0.)).y;
    float b = texture(velocity, uv - vec2(0., texel.y)).x, t = texture(velocity, uv + vec2(0., texel.y)).x;
    color = vec4(.5 * (r - l - t + b) / texel.y, 0., 0., 1.);
  }`,
  swirl: `void main() {
    float l = abs(texture(field, uv - vec2(texel.x, 0.)).x), r = abs(texture(field, uv + vec2(texel.x, 0.)).x);
    float b = abs(texture(field, uv - vec2(0., texel.y)).x), t = abs(texture(field, uv + vec2(0., texel.y)).x);
    vec2 slope = vec2(r - l, t - b);
    slope /= length(slope) + 1e-3;
    float spin = texture(field, uv).x;
    vec2 v = texture(velocity, uv).xy + dt * 22. * texel.y * spin * vec2(slope.y, -slope.x);
    color = vec4(clamp(v, -4., 4.), 0., 1.);
  }`,
  divergence: `void main() {
    float l = texture(velocity, uv - vec2(texel.x, 0.)).x, r = texture(velocity, uv + vec2(texel.x, 0.)).x;
    float b = texture(velocity, uv - vec2(0., texel.y)).y, t = texture(velocity, uv + vec2(0., texel.y)).y;
    color = vec4(.5 * (r - l + t - b) / texel.y - 3.2 * brush(radius * .8), 0., 0., 1.);
  }`,
  pressure: `uniform sampler2D source;
  void main() {
    float sum = texture(field, uv - vec2(texel.x, 0.)).x + texture(field, uv + vec2(texel.x, 0.)).x
      + texture(field, uv - vec2(0., texel.y)).x + texture(field, uv + vec2(0., texel.y)).x;
    color = vec4((sum - texel.y * texel.y * texture(source, uv).x) * .25, 0., 0., 1.);
  }`,
  project: `void main() {
    float l = texture(field, uv - vec2(texel.x, 0.)).x, r = texture(field, uv + vec2(texel.x, 0.)).x;
    float b = texture(field, uv - vec2(0., texel.y)).x, t = texture(field, uv + vec2(0., texel.y)).x;
    color = vec4(texture(velocity, uv).xy - .5 * vec2(r - l, t - b) / texel.y, 0., 1.);
  }`,
  // r: how much smoke is here. gb: how far this smoke has been carried, so its
  // texture travels with the flow instead of staying pinned to the page.
  smoke: `void main() {
    vec2 back = dt * texture(velocity, uv).xy;
    vec4 s = texture(field, uv - back / vec2(aspect, 1.));
    s.gb = (s.gb - back) * exp(-.3 * dt);
    s.r += (1. - s.r) * (1. - exp(-.3 * dt));
    s.r *= 1. - min(.97, 9. * dt * brush(radius));
    color = s;
  }`,
  draw: `float hash(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * .1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * f * (f * (f * 6. - 15.) + 10.);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.), f.x), f.y);
  }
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
    vec4 s = texture(field, uv);
    vec2 p = vec2(uv.x * aspect, uv.y) + s.gb;
    vec2 q = p * 1.9 + vec2(time * .02, -time * .035);
    vec2 warp = vec2(fbm(q + vec2(0., time * .03)), fbm(q + vec2(5.2, 1.3 - time * .025)));
    vec2 at = q * 1.15 + 2.3 * warp;
    float n = fbm(at);
    float cover = smoothstep(.12, .8, s.r + (n - .48) * .6 * (1.25 - s.r));
    // One flat green (--smoke in landing.css). Only its brightness moves, and barely.
    vec3 tint = vec3(.071, .286, .235) * (1. + .22 * (n - .48));
    tint += (hash(gl_FragCoord.xy + fract(time)) - .5) / 255.;
    color = vec4(tint * cover, cover);
  }`,
}

type Point = { x: number; y: number }
type Target = { texture: WebGLTexture; buffer: WebGLFramebuffer; width: number; height: number }
type Program = { id: WebGLProgram; uniforms: Map<string, WebGLUniformLocation> }

/** Starts the smoke. Returns a cleanup function, or null when the browser cannot run it. */
export function startSmoke(canvas: HTMLCanvasElement, area: HTMLElement, onReady: () => void, onLost: () => void) {
  const context = canvas.getContext("webgl2", { alpha: true, antialias: false, depth: false, powerPreference: "low-power" })
  if (!context || context.isContextLost()) return null
  const gl = context
  if (!gl.getExtension("EXT_color_buffer_float") && !gl.getExtension("EXT_color_buffer_half_float")) return null

  const vertexArray = gl.createVertexArray()
  gl.bindVertexArray(vertexArray)

  function compile(source: string): Program | null {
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
    if (!gl.getProgramParameter(id, gl.LINK_STATUS)) return null
    const uniforms = new Map<string, WebGLUniformLocation>()
    const count = gl.getProgramParameter(id, gl.ACTIVE_UNIFORMS) as number
    for (let i = 0; i < count; i++) {
      const name = gl.getActiveUniform(id, i)?.name
      const location = name && gl.getUniformLocation(id, name)
      if (name && location) uniforms.set(name, location)
    }
    return { id, uniforms }
  }
  const compiled = {} as Record<keyof typeof programs, Program>
  for (const name of Object.keys(programs) as (keyof typeof programs)[]) {
    const program = compile(programs[name])
    if (!program) return null
    compiled[name] = program
  }

  let targets: Target[] = []
  function target(width: number, height: number, fill = 0): Target {
    const texture = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, width, height, 0, gl.RGBA, gl.HALF_FLOAT, null)
    for (const key of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, key, gl.LINEAR)
    for (const key of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, key, gl.CLAMP_TO_EDGE)
    const buffer = gl.createFramebuffer()
    gl.bindFramebuffer(gl.FRAMEBUFFER, buffer)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0)
    gl.clearColor(fill, 0, 0, 1)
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

  let aspect = 1
  let velocity: Target[] = [], pressure: Target[] = [], smoke: Target[] = []
  let scratch: Target
  function resize() {
    const { width, height } = area.getBoundingClientRect()
    if (!width || !height) return
    // Smoke is soft: about a million pixels is plenty at any screen size.
    const scale = Math.min(1, Math.sqrt(1e6 / (width * height)))
    const w = Math.round(width * scale), h = Math.round(height * scale)
    if (w === canvas.width && h === canvas.height && targets.length) return
    canvas.width = w
    canvas.height = h
    aspect = width / height
    release()
    const cells = Math.round(Math.sqrt(26000 / aspect))
    const across = Math.round(cells * aspect)
    velocity = [target(across, cells), target(across, cells)]
    pressure = [target(across, cells), target(across, cells)]
    scratch = target(across, cells)
    smoke = [target(across * 3, cells * 3, 1), target(across * 3, cells * 3, 1)]
  }

  type Values = Record<string, number | Point | Target>
  function pass(name: keyof typeof programs, output: Target | null, values: Values) {
    const { id, uniforms } = compiled[name]
    gl.useProgram(id)
    gl.bindFramebuffer(gl.FRAMEBUFFER, output?.buffer ?? null)
    gl.viewport(0, 0, output?.width ?? canvas.width, output?.height ?? canvas.height)
    let unit = 0
    const all: Values = { aspect, ...values }
    for (const [key, value] of Object.entries(all)) {
      const location = uniforms.get(key)
      if (!location) continue
      if (typeof value === "number") gl.uniform1f(location, value)
      else if ("texture" in value) {
        gl.activeTexture(gl.TEXTURE0 + unit)
        gl.bindTexture(gl.TEXTURE_2D, value.texture)
        gl.uniform1i(location, unit++)
      } else gl.uniform2f(location, value.x, value.y)
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }

  const touch = window.matchMedia("(hover: none)").matches
  let pointer: Point | null = null
  let previous: Point | null = null
  let lastTouched = -Infinity
  let used = false
  let clock = 0

  function guide(): Point | null {
    if (pointer) return pointer
    // One pass on arrival shows that the smoke moves. Touch screens have no
    // hover, so there it keeps wandering slowly.
    const t = clock - .5
    if (t > 0 && t < 2.6 && !used) {
      const k = t / 2.6
      return { x: aspect * (.2 + .6 * k), y: .6 + .13 * Math.sin(k * Math.PI * 2) }
    }
    if (touch && t > 2.6 && clock - lastTouched > 2) {
      return { x: aspect * (.5 + .36 * Math.sin(t * .55)), y: .62 + .2 * Math.sin(t * .83) }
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
    const limit = Math.min(1, 2.5 / (speed || 1)) * .3
    const values = {
      dt, time: clock, from, to, radius: Math.min(.12, aspect * .15),
      push: { x: pushX * limit, y: pushY * limit },
      // A resting pointer still holds the smoke open, just more gently.
      power: now ? Math.min(1, .3 + speed * 1.4) : 0,
      texel: { x: 1 / scratch.width, y: 1 / scratch.height },
    }
    pass("advect", velocity[1], { ...values, velocity: velocity[0] })
    pass("curl", scratch, { ...values, velocity: velocity[1] })
    pass("swirl", velocity[0], { ...values, velocity: velocity[1], field: scratch })
    pass("divergence", scratch, { ...values, velocity: velocity[0] })
    for (let i = 0; i < 18; i++) {
      pass("pressure", pressure[1], { ...values, field: pressure[0], source: scratch })
      pressure.reverse()
    }
    pass("project", velocity[1], { ...values, velocity: velocity[0], field: pressure[0] })
    velocity.reverse()
    pass("smoke", smoke[1], { ...values, velocity: velocity[0], field: smoke[0] })
    smoke.reverse()
  }

  let frame = 0
  let last = 0
  let visible = true
  let ready = false
  function tick(now: number) {
    frame = requestAnimationFrame(tick)
    const dt = Math.min(1 / 30, Math.max(1 / 240, (now - last) / 1000))
    last = now
    clock += dt
    step(dt)
    pass("draw", null, { field: smoke[0], time: clock })
    if (!ready) {
      ready = true
      onReady()
    }
  }
  function run() {
    cancelAnimationFrame(frame)
    if (!visible || document.hidden || gl.isContextLost()) return
    last = performance.now()
    frame = requestAnimationFrame(tick)
  }

  function move(event: PointerEvent) {
    const box = area.getBoundingClientRect()
    const x = (event.clientX - box.left) / box.height
    const y = 1 - (event.clientY - box.top) / box.height
    const inside = y >= 0 && y <= 1 && x >= 0 && x <= aspect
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

  resize()
  if (!targets.length || gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
    release()
    return null
  }
  const sizes = new ResizeObserver(resize)
  sizes.observe(area)
  const sight = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting
    run()
  })
  sight.observe(area)
  const listeners = new AbortController()
  const { signal } = listeners
  window.addEventListener("pointermove", move, { signal, passive: true })
  window.addEventListener("pointerup", lift, { signal })
  window.addEventListener("pointercancel", lift, { signal })
  window.addEventListener("blur", leave, { signal })
  document.documentElement.addEventListener("pointerleave", leave, { signal })
  document.addEventListener("visibilitychange", run, { signal })
  canvas.addEventListener("webglcontextlost", lost, { signal })
  run()

  return () => {
    cancelAnimationFrame(frame)
    listeners.abort()
    sizes.disconnect()
    sight.disconnect()
    release()
    for (const { id } of Object.values(compiled)) gl.deleteProgram(id)
    gl.deleteVertexArray(vertexArray)
  }
}
