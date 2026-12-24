// The landscape of the landing: flat pictures of stone standing at their real distance
// along a Roman road, drawn with WebGL2. The scroll walks the camera down the road, so
// each picture grows, slides and passes by at its own speed, as in a paper theatre.

/** Width against height of each picture in public/scene/day. */
const RATIOS = {
  sky: 1.777, city: 4.938, basilica: 1.389, arch: 1.475, ground: 1, trees: 1.419, angel: .821,
  colonnade: 1.792, martin: .54, homobono: .438, pancracio: .342,
}
type Name = keyof typeof RATIOS
/** What the first view needs. The rest downloads while the visitor looks at it. */
const FIRST: Name[] = ["sky", "city", "basilica", "arch", "ground", "trees", "angel"]

// Metres. The road runs along z, from the visitor to the basilica; y is up.
type Vector = [number, number, number]
type Picture = {
  image: Name
  /** Bottom left corner, and the sides that leave from it. */
  at: Vector
  right: Vector
  up: Vector
  flip?: boolean
  /** Thickness in metres, built out of darker copies behind the front. */
  depth?: number
  shadow?: boolean
}

/** Faces the visitor, centred on x. */
function facing(image: Name, x: number, z: number, height: number, more: Partial<Picture> = {}): Picture {
  const width = height * RATIOS[image]
  return { image, at: [x - width / 2, 0, z], right: [width, 0, 0], up: [0, height, 0], ...more }
}
/** Runs beside the road, away from the visitor. */
function along(image: Name, x: number, z: number, height: number, more: Partial<Picture> = {}): Picture {
  return { image, at: [x, 0, z], right: [0, 0, height * RATIOS[image]], up: [0, height, 0], ...more }
}

const HILLS = 160
// Back to front. The order is fixed: what stands farther from the road comes first.
const pictures: (Picture | { mist: number })[] = [
  // The hills go on to both sides, mirrored so that the edges meet.
  ...[-1, 0, 1].map(side => ({ ...facing("city", 0, 470, HILLS, { flip: side !== 0 }), at: [(side - .5) * HILLS * RATIOS.city, -69, 470] as Vector })),
  { mist: 400 },
  facing("trees", -66, 262, 30), facing("trees", 68, 256, 32, { flip: true }),
  facing("basilica", 0, 236, 72, { shadow: true }),
  { mist: 215 },
  facing("trees", -40, 196, 21, { flip: true }), facing("trees", 42, 186, 23),
  facing("trees", -38, 140, 19), facing("trees", 38, 128, 19, { flip: true }),
  { mist: 135 },
  along("colonnade", -17, 104, 13, { depth: 1.6 }), along("colonnade", 17, 100, 13, { depth: -1.6 }),
  facing("pancracio", -7.6, 122, 10.5, { shadow: true }),
  facing("trees", -36, 84, 17, { flip: true }), facing("trees", 35, 80, 17),
  { mist: 98 },
  facing("homobono", 7.6, 92, 10.5, { shadow: true }),
  along("colonnade", -17, 50, 13, { depth: 1.6 }), along("colonnade", 17, 46, 13, { depth: -1.6 }),
  facing("martin", -7.6, 62, 10.5, { shadow: true }),
  { mist: 52 },
  facing("trees", -27, 34, 13), facing("trees", 28, 32, 13, { flip: true }),
  facing("arch", 0, 27, 19.5, { depth: 3.4, shadow: true }),
  { mist: 24 },
  facing("angel", -11.4, 18, 8.8, { shadow: true }), facing("angel", 11.4, 18, 8.8, { flip: true, shadow: true }),
]

const vertex = `#version 300 es
uniform vec3 at, right, up, eye;
uniform vec2 lens;
uniform float horizon;
uniform int kind;
out vec2 uv;
out vec3 world;
out float away;
void main() {
  uv = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  world = at + right * uv.x + up * uv.y;
  vec3 p = world - eye;
  away = p.z;
  // Verticals stay vertical: the horizon moves down the screen, the camera never tilts.
  gl_Position = vec4(p.x * lens.x, p.y * lens.y + horizon * p.z, p.z - .4, p.z);
  if (kind == 0) gl_Position = vec4(uv * 2. - 1., 0., 1.);
}`

const fragment = `#version 300 es
precision highp float;
precision highp int;
in vec2 uv;
in vec3 world;
in float away;
out vec4 color;
uniform sampler2D image;
uniform int kind;
uniform vec3 eye;
uniform vec2 crop;
uniform float time, day, dark, flip, seed;
float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * .1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.), f.x), f.y);
}
float fbm(vec2 p) { return .5 * noise(p) + .3 * noise(p * 2.1 + 3.7) + .2 * noise(p * 4.3 + 9.1); }
// Golden light early on, white by the end of the road.
vec3 light(vec3 c) { return c * mix(vec3(1.02, .96, .87), vec3(1.05, 1.04, 1.01), day); }
void main() {
  // The haze is what separates one distance from the next.
  vec3 haze = mix(vec3(.96, .90, .80), vec3(.86, .92, .94), day);
  float far = .8 * (1. - exp(-pow(max(away, 0.) / 330., 1.35)));
  if (kind == 0) {
    // A narrow screen looks at the clouds on the right, not at the empty middle.
    vec2 p = vec2((uv.x - .5) * crop.x + .5 + .34 * max(0., .8 - crop.x) / .8 + eye.x * .002 + .006 * sin(time * .03), (uv.y - .27) * crop.y);
    color = vec4(light(texture(image, vec2(p.x, 1. - p.y)).rgb), 1.);
  } else if (kind == 1) {
    vec4 t = texture(image, vec2(flip > .5 ? 1. - uv.x : uv.x, 1. - uv.y));
    // Feet stand in a little shade, and nothing pops as the camera goes through it.
    vec3 c = light(t.rgb) * dark * mix(.82, 1., smoothstep(0., .16, uv.y));
    color = vec4(mix(c, haze * t.a, far), t.a) * smoothstep(.6, 3., away);
  } else if (kind == 2) {
    vec3 c = texture(image, world.xz / 9.).rgb * (.8 + .35 * fbm(world.xz * .07));
    float road = smoothstep(9.5, 6.5, abs(world.x) + 1.6 * (noise(world.xz * .6) - .5));
    vec3 grass = mix(vec3(.36, .47, .17), vec3(.60, .67, .30), fbm(world.xz * .22)) * (.72 + .5 * fbm(world.xz * 2.6));
    // Daisies and poppies, only near enough to be more than a flicker.
    vec2 plot = floor(world.xz * 2.4), spot = fract(world.xz * 2.4) - .5;
    float pick = hash(plot);
    float flower = step(.8, pick) * smoothstep(.2, .1, length(spot + .5 * (vec2(hash(plot + 7.), hash(plot + 13.)) - .5)));
    grass = mix(grass, pick > .95 ? vec3(.9, .36, .25) : vec3(1., .97, .86), flower * smoothstep(45., 15., away));
    c = light(mix(grass, c, road));
    color = vec4(mix(c, haze, far), 1.);
  } else if (kind == 3) {
    color = vec4(.16, .13, .12, 1.) * .5 * smoothstep(1., .1, length(uv * 2. - 1.));
    color *= (1. - far) * smoothstep(.6, 3., away);
  } else {
    float n = fbm(vec2(world.x * .035 + time * .05 + seed, world.y * .09 - time * .02));
    float a = smoothstep(.34, .85, n) * smoothstep(1., .25, uv.y) * smoothstep(0., .06, uv.y);
    a *= .3 * smoothstep(3., 26., away);
    color = vec4(haze * a, a);
  }
  color.rgb += (hash(gl_FragCoord.xy + fract(time)) - .5) / 255. * color.a;
}`

const KIND = { sky: 0, picture: 1, ground: 2, shadow: 3, mist: 4 }
/** Where the horizon is, from -1 at the bottom of the screen to 1 at the top. */
const HORIZON = -.34
/** The height of the eyes. */
const EYE = 2.6
const SLICES = 9

const MAX_PIXELS = 2.3e6
const MIN_PIXELS = 5e5
// A GPU that takes longer than this, frame after frame, gets less to draw.
const SLOW_FRAME_MS = 26
const SLOW_FRAMES = 40

/**
 * Starts the landscape. "journey" is the tall element whose scroll moves the camera:
 * each element in it with data-z says where the camera stands when that element is
 * centred on the screen. Returns a cleanup function, or null when the browser cannot
 * run it. onLost reports a later failure.
 */
export function startLandscape(canvas: HTMLCanvasElement, journey: HTMLElement, onReady: () => void, onLost: () => void) {
  const context = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false })
  if (!context || context.isContextLost()) return null
  const gl = context

  const program = gl.createProgram()
  for (const [type, text] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(type)
    if (!shader) return null
    gl.shaderSource(shader, text)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
    gl.deleteShader(shader)
  }
  gl.linkProgram(program)

  const uniforms = new Map<string, WebGLUniformLocation | null>()
  function place(name: string) {
    let location = uniforms.get(name)
    if (location === undefined) uniforms.set(name, location = gl.getUniformLocation(program, name))
    return location
  }
  function set(name: string, ...value: number[]) {
    if (value.length === 1) gl.uniform1fv(place(name), value)
    else if (value.length === 2) gl.uniform2fv(place(name), value)
    else gl.uniform3fv(place(name), value)
  }

  const textures = new Map<Name, WebGLTexture>()
  const abort = new AbortController()
  const { signal } = abort
  const sharpest = gl.getExtension("EXT_texture_filter_anisotropic")
  // Browsers keep these for days (next.config.ts): new pictures need a new folder or name.
  const folder = innerWidth * devicePixelRatio < 1300 ? "/scene/day/small/" : "/scene/day/"
  async function load(name: Name) {
    const response = await fetch(`${folder}${name}.webp`, { signal })
    if (!response.ok) throw new Error(`${name}: ${response.status}`)
    const bitmap = await createImageBitmap(await response.blob(), { premultiplyAlpha: "premultiply" })
    if (signal.aborted) return bitmap.close()
    const texture = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bitmap)
    bitmap.close()
    gl.generateMipmap(gl.TEXTURE_2D)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    const wrap = name === "ground" ? gl.MIRRORED_REPEAT : gl.CLAMP_TO_EDGE
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap)
    if (sharpest) gl.texParameterf(gl.TEXTURE_2D, sharpest.TEXTURE_MAX_ANISOTROPY_EXT, 8)
    textures.set(name, texture)
  }

  // Where the camera is at each scroll position, read from the page.
  let stops: { scroll: number; z: number }[] = []
  let pixels = MAX_PIXELS
  function measure() {
    const width = canvas.clientWidth, height = canvas.clientHeight
    if (!width || !height) return
    const scale = Math.min(devicePixelRatio, Math.sqrt(pixels / (width * height)))
    const w = Math.round(width * scale), h = Math.round(height * scale)
    // Setting the size clears the canvas, so draw again at once.
    if (w !== canvas.width || h !== canvas.height) {
      canvas.width = w
      canvas.height = h
      if (begun) draw()
    }
    const top = journey.getBoundingClientRect().top
    stops = Array.from(journey.querySelectorAll<HTMLElement>("[data-z]"), stop => {
      const box = stop.getBoundingClientRect()
      return { scroll: box.top - top + (box.height - height) / 2, z: Number(stop.dataset.z) }
    })
  }
  function destination() {
    if (!stops.length) return 0
    const scroll = -journey.getBoundingClientRect().top
    const next = stops.findIndex(stop => stop.scroll > scroll)
    if (next === 0) return stops[0].z
    if (next < 0) return stops[stops.length - 1].z
    const from = stops[next - 1], to = stops[next]
    return from.z + (to.z - from.z) * (scroll - from.scroll) / (to.scroll - from.scroll)
  }

  const pointer = { x: 0, y: 0 }
  const eye = { x: 0, y: EYE, z: 0 }
  let clock = 0

  function quad(corner: Vector, right: Vector, up: Vector) {
    set("at", ...corner)
    set("right", ...right)
    set("up", ...up)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
  }
  function pick(name: Name) {
    const texture = textures.get(name)
    if (texture) gl.bindTexture(gl.TEXTURE_2D, texture)
    return !!texture
  }
  const kind = (name: keyof typeof KIND) => gl.uniform1i(place("kind"), KIND[name])

  function draw() {
    const aspect = canvas.width / canvas.height
    // Narrow screens see a wider angle, and the road narrows with them.
    const zoom = 1.62 * Math.min(1, Math.max(.46, aspect / 1.35))
    const squeeze = Math.min(1, Math.max(.6, aspect / 1.35))
    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.useProgram(program)
    set("eye", eye.x, eye.y, eye.z)
    set("lens", zoom / aspect, zoom)
    set("horizon", HORIZON)
    set("time", clock)
    // The visit starts in the gold of the early morning and ends in full daylight.
    set("day", Math.min(1, eye.z / (stops[stops.length - 1]?.z || 1)))

    kind("sky")
    // Its light is at the foot of the picture, which rests a little under the horizon.
    const wide = aspect / .73 / RATIOS.sky
    set("crop", .96 * Math.min(1, wide), .96 / Math.max(1, wide) / .73)
    if (pick("sky")) gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)

    let grounded = false
    for (const [index, item] of pictures.entries()) {
      if ("mist" in item) {
        const away = item.mist - eye.z
        if (away < 2) continue
        kind("mist")
        set("seed", index * 7.3)
        const reach = away * aspect / zoom + 20
        quad([-reach, 0, item.mist], [2 * reach, 0, 0], [0, 9 + item.mist * .06, 0])
        continue
      }
      // The hills stand behind the plain, and everything else on it.
      if (!grounded && item.image !== "city") {
        grounded = true
        if (pick("ground")) {
          kind("ground")
          quad([-420, 0, eye.z + .3], [840, 0, 0], [0, 0, 460 - eye.z])
        }
      }
      const { image, at, right, up, depth = 0 } = item
      if (at[2] + right[2] - eye.z < .5) continue
      const [width, , length] = right
      const x = (at[0] + width / 2) * squeeze - width / 2
      if (item.shadow) {
        kind("shadow")
        const deep = Math.min(9, width * .8)
        quad([x - width * .175, .02, at[2] - deep * .55], [width * 1.35, 0, 0], [0, 0, deep])
      }
      if (!pick(image)) continue
      kind("picture")
      set("flip", item.flip ? 1 : 0)
      for (let i = depth ? SLICES : 0; i >= 0; i--) {
        const back = depth * i / SLICES
        set("dark", i ? .72 - .2 * i / SLICES : 1)
        // The back of a wall beside the road is on the far side of it.
        quad(length ? [x - back, at[1], at[2]] : [x, at[1], at[2] + back], right, up)
      }
    }
  }

  let frame = 0
  let last = 0
  let slowFrames = 0
  let visible = true
  let begun = false
  let ready = false
  // Metres run ahead of the scroll, on the way to another page.
  let rush = 0
  function tick(now: number) {
    frame = requestAnimationFrame(tick)
    const gap = now - last
    last = now
    slowFrames = gap > SLOW_FRAME_MS ? slowFrames + 1 : Math.max(0, slowFrames - 1)
    if (slowFrames > SLOW_FRAMES && pixels > MIN_PIXELS) {
      pixels /= 2
      slowFrames = 0
      measure()
    }
    const dt = Math.min(.05, gap / 1000)
    clock += dt
    rush = "leaving" in document.documentElement.dataset ? rush + dt * (14 + rush * 3) : 0
    eye.z += (destination() + rush - eye.z) * (1 - Math.exp(-dt * 7))
    const ease = 1 - Math.exp(-dt * 2.6)
    eye.x += (pointer.x * 1.3 + .22 * Math.sin(clock * .23) - eye.x) * ease
    eye.y += (EYE + pointer.y * .55 + .07 * Math.sin(clock * .37) - eye.y) * ease
    draw()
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
  function fail() {
    cancelAnimationFrame(frame)
    if (!signal.aborted) onLost()
  }

  const sizes = new ResizeObserver(measure)
  const sight = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting
    run()
  })
  Promise.all(FIRST.map(load)).then(() => {
    if (signal.aborted) return
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return fail()
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    measure()
    eye.z = destination()
    begun = true
    sizes.observe(journey)
    sizes.observe(canvas)
    sight.observe(canvas)
    // A picture that never comes only leaves its place empty.
    for (const name of Object.keys(RATIOS) as Name[]) if (!FIRST.includes(name)) load(name).catch(() => {})
  }).catch(fail)

  window.addEventListener("pointermove", event => {
    if (event.pointerType !== "mouse") return
    pointer.x = event.clientX / innerWidth * 2 - 1
    pointer.y = 1 - event.clientY / innerHeight * 2
  }, { signal, passive: true })
  document.addEventListener("visibilitychange", run, { signal })
  canvas.addEventListener("webglcontextlost", event => {
    event.preventDefault()
    fail()
  }, { signal })

  return () => {
    cancelAnimationFrame(frame)
    abort.abort()
    sizes.disconnect()
    sight.disconnect()
    for (const texture of textures.values()) gl.deleteTexture(texture)
    gl.deleteProgram(program)
    // Free the context once the canvas is really gone (React may reuse it at once).
    setTimeout(() => { if (!canvas.isConnected) gl.getExtension("WEBGL_lose_context")?.loseContext() })
  }
}
