// Liquid reveal: a small GPU fluid simulation whose dye acts as a mask
// between two images. The cursor pushes the fluid; where fluid is, the
// bottom image shows through. Dye fades over time so the top image heals.

const VERT = `#version 300 es
in vec2 p; out vec2 v;
void main(){ v = p * .5 + .5; gl_Position = vec4(p, 0., 1.); }`

const HEAD = `#version 300 es
precision highp float; precision highp sampler2D;
in vec2 v; out vec4 o;`

// Adds a soft capsule between the previous and current cursor position, so
// fast movements leave a continuous trail.
const SPLAT = `${HEAD}
uniform sampler2D uTex; uniform vec2 uA, uB; uniform vec3 uValue;
uniform float uAspect, uRadius, uMax;
void main(){
  vec2 s = vec2(uAspect, 1.);
  vec2 pa = (v - uA) * s, ba = (uB - uA) * s;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0., 1.);
  vec2 d = pa - ba * h;
  vec3 c = texture(uTex, v).xyz + uValue * exp(-dot(d, d) / uRadius);
  o = vec4(clamp(c, -uMax, uMax), 1.);
}`

// Pins a fixed-size opening at the cursor. Taking the max instead of adding
// keeps its size constant however long the cursor stays.
const HOLD = `${HEAD}
uniform sampler2D uTex; uniform vec2 uA, uB; uniform float uAspect, uRadius, uLevel;
void main(){
  vec2 s = vec2(uAspect, 1.);
  vec2 pa = (v - uA) * s, ba = (uB - uA) * s;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0., 1.);
  vec2 d = pa - ba * h;
  o = vec4(max(texture(uTex, v).x, uLevel * exp(-dot(d, d) / uRadius)), 0., 0., 1.);
}`

// Stills the fluid around a resting cursor so the opening stops moving.
const CALM = `${HEAD}
uniform sampler2D uTex; uniform vec2 uA; uniform float uAspect, uRadius, uAmount;
void main(){
  vec2 d = (v - uA) * vec2(uAspect, 1.);
  o = texture(uTex, v) * (1. - uAmount * exp(-dot(d, d) / uRadius));
}`

const ADVECT = `${HEAD}
uniform sampler2D uVel, uSrc; uniform float uDt, uAspect, uFade;
void main(){
  vec2 vel = texture(uVel, v).xy / vec2(uAspect, 1.);
  o = texture(uSrc, v - uDt * vel) * uFade;
}`

const CURL = `${HEAD}
uniform sampler2D uVel; uniform vec2 uTexel;
void main(){
  float l = texture(uVel, v - vec2(uTexel.x, 0.)).y, r = texture(uVel, v + vec2(uTexel.x, 0.)).y;
  float b = texture(uVel, v - vec2(0., uTexel.y)).x, t = texture(uVel, v + vec2(0., uTexel.y)).x;
  o = vec4(r - l - t + b, 0., 0., 1.);
}`

const VORTICITY = `${HEAD}
uniform sampler2D uVel, uCurl; uniform vec2 uTexel; uniform float uDt, uStrength;
void main(){
  float l = texture(uCurl, v - vec2(uTexel.x, 0.)).x, r = texture(uCurl, v + vec2(uTexel.x, 0.)).x;
  float b = texture(uCurl, v - vec2(0., uTexel.y)).x, t = texture(uCurl, v + vec2(0., uTexel.y)).x;
  vec2 f = vec2(abs(t) - abs(b), abs(l) - abs(r));
  f = f / (length(f) + 1e-4) * uStrength * texture(uCurl, v).x;
  o = vec4(texture(uVel, v).xy + f * uDt, 0., 1.);
}`

const DIVERGENCE = `${HEAD}
uniform sampler2D uVel; uniform vec2 uTexel;
void main(){
  float l = texture(uVel, v - vec2(uTexel.x, 0.)).x, r = texture(uVel, v + vec2(uTexel.x, 0.)).x;
  float b = texture(uVel, v - vec2(0., uTexel.y)).y, t = texture(uVel, v + vec2(0., uTexel.y)).y;
  o = vec4(.5 * (r - l + t - b), 0., 0., 1.);
}`

const PRESSURE = `${HEAD}
uniform sampler2D uPre, uDiv; uniform vec2 uTexel;
void main(){
  float l = texture(uPre, v - vec2(uTexel.x, 0.)).x, r = texture(uPre, v + vec2(uTexel.x, 0.)).x;
  float b = texture(uPre, v - vec2(0., uTexel.y)).x, t = texture(uPre, v + vec2(0., uTexel.y)).x;
  o = vec4((l + r + b + t - texture(uDiv, v).x) * .25, 0., 0., 1.);
}`

const PROJECT = `${HEAD}
uniform sampler2D uVel, uPre; uniform vec2 uTexel;
void main(){
  float l = texture(uPre, v - vec2(uTexel.x, 0.)).x, r = texture(uPre, v + vec2(uTexel.x, 0.)).x;
  float b = texture(uPre, v - vec2(0., uTexel.y)).x, t = texture(uPre, v + vec2(0., uTexel.y)).x;
  o = vec4(texture(uVel, v).xy - .5 * vec2(r - l, t - b), 0., 1.);
}`

// Thresholding the dye gives a crisp liquid edge. Its gradient is used as a
// surface normal for refraction and the molten rim.
const DISPLAY = `${HEAD}
#define FIGURE_DROP .047
uniform sampler2D uDye, uTop, uBottom; uniform vec2 uTexel;
uniform vec2 uCursor; uniform float uAspect, uImgAspect, uGlow;
vec2 cover(vec2 p){
  vec2 s = uAspect > uImgAspect ? vec2(1., uImgAspect / uAspect) : vec2(uAspect / uImgAspect, 1.);
  // Centre on the figure; when height is cropped, keep the head in frame.
  vec2 focus = vec2(.505, .62);
  return clamp((p - .5) * s + mix(focus, vec2(.5), s), 0., 1.);
}
// The man stands higher in his frame than the mask does. Slide only him down
// so the eyes line up, easing to zero before the panel seams so the skyline
// still matches in both images.
vec2 alignFigure(vec2 uv){
  float w = (1. - smoothstep(.135, .19, abs(uv.x - .505))) * (1. - smoothstep(.82, 1., uv.y));
  return vec2(uv.x, uv.y + FIGURE_DROP * w);
}
// Darkness over the top image. Only the glowing eyes cut through it.
vec3 darken(vec3 c, float light){
  float eyes = smoothstep(.12, .3, c.g - max(c.r, c.b));
  return c * mix(mix(vec3(.7, .77, .73), vec3(1.), light), vec3(1.4), eyes);
}
void main(){
  vec2 e = uTexel * 1.5;
  float d = texture(uDye, v).x;
  vec2 g = vec2(texture(uDye, v + vec2(e.x, 0.)).x - texture(uDye, v - vec2(e.x, 0.)).x,
                texture(uDye, v + vec2(0., e.y)).x - texture(uDye, v - vec2(0., e.y)).x);
  vec2 n = g / (length(g) + .02);
  float mask = smoothstep(.27, .31, d);
  float lens = smoothstep(.1, .3, d) * (1. - smoothstep(.3, .62, d));
  vec2 uv = cover(v - n * lens * .022 / vec2(uAspect, 1.));
  vec2 q = (v - uCursor) * vec2(uAspect, 1.);
  float halo = exp(-dot(q, q) / .04) * uGlow * .75;
  float light = clamp(max(halo, smoothstep(.02, .3, d) * .8), 0., 1.);
  vec3 c = mix(darken(texture(uTop, uv).rgb, light), texture(uBottom, alignFigure(uv)).rgb, mask);

  float rim = smoothstep(.2, .29, d) * (1. - smoothstep(.3, .4, d));
  float facing = dot(n, normalize(vec2(.55, -.83))) * .5 + .5;
  vec3 steel = mix(vec3(.05, .13, .08), vec3(.72, .86, .77), pow(facing, 3.));
  c = mix(c, steel, rim * .62);
  c += vec3(.16, .55, .27) * rim * pow(1. - facing, 4.) * .5;
  o = vec4(c, 1.);
}`

// Area of the opening around the cursor.
const REVEAL_SIZE = 0.0125

const loadImage = (src) =>
  new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error(`Could not load ${src}`))
    img.src = src
  })

/**
 * Starts the effect on `canvas`, listening for the pointer on `surface`.
 * Returns a cleanup function, or null when WebGL2 float targets are missing
 * (the plain <img> underneath stays visible in that case).
 */
export function createLiquidReveal({ canvas, surface, top, bottom, intro, onReady }) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false })
  if (!gl) return null
  if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) {
    return null
  }

  const resources = { programs: [], textures: [], fbos: [] }

  const compile = (type, source) => {
    const shader = gl.createShader(type)
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    return shader
  }

  const program = (frag) => {
    const prog = gl.createProgram()
    const shaders = [compile(gl.VERTEX_SHADER, VERT), compile(gl.FRAGMENT_SHADER, frag)]
    shaders.forEach((s) => gl.attachShader(prog, s))
    gl.bindAttribLocation(prog, 0, 'p')
    gl.linkProgram(prog)
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS) && !gl.isContextLost()) {
      console.error(gl.getShaderInfoLog(shaders[1]) || gl.getProgramInfoLog(prog))
    }
    shaders.forEach((s) => gl.deleteShader(s))
    const uniforms = {}
    const count = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS) || 0
    for (let i = 0; i < count; i++) {
      const { name, type } = gl.getActiveUniform(prog, i)
      uniforms[name] = { loc: gl.getUniformLocation(prog, name), type }
    }
    resources.programs.push(prog)
    return { prog, uniforms }
  }

  const passes = {
    splat: program(SPLAT),
    hold: program(HOLD),
    calm: program(CALM),
    advect: program(ADVECT),
    curl: program(CURL),
    vorticity: program(VORTICITY),
    divergence: program(DIVERGENCE),
    pressure: program(PRESSURE),
    project: program(PROJECT),
    display: program(DISPLAY),
  }

  const quad = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, quad)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)

  const texture = (filter) => {
    const tex = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    resources.textures.push(tex)
    return tex
  }

  const target = (w, h) => {
    const tex = texture(gl.LINEAR)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null)
    const fbo = gl.createFramebuffer()
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0)
    gl.clearColor(0, 0, 0, 1)
    gl.clear(gl.COLOR_BUFFER_BIT)
    resources.fbos.push(fbo)
    return { tex, fbo, w, h }
  }

  const pair = (w, h) => ({
    read: target(w, h),
    write: target(w, h),
    swap() {
      ;[this.read, this.write] = [this.write, this.read]
    },
  })

  const draw = ({ prog, uniforms }, values, out) => {
    gl.useProgram(prog)
    let unit = 0
    for (const [name, value] of Object.entries(values)) {
      const u = uniforms[name]
      if (!u) continue
      if (u.type === gl.SAMPLER_2D) {
        gl.activeTexture(gl.TEXTURE0 + unit)
        gl.bindTexture(gl.TEXTURE_2D, value)
        gl.uniform1i(u.loc, unit++)
      } else if (u.type === gl.FLOAT) gl.uniform1f(u.loc, value)
      else if (u.type === gl.FLOAT_VEC2) gl.uniform2fv(u.loc, value)
      else gl.uniform3fv(u.loc, value)
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, out ? out.fbo : null)
    gl.viewport(0, 0, out ? out.w : canvas.width, out ? out.h : canvas.height)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }

  // Simulation grids are fixed-size; aspect correction happens in the shaders.
  const velocity = pair(224, 128)
  const pressure = pair(224, 128)
  const curl = target(224, 128)
  const divergence = target(224, 128)
  const dye = pair(896, 512)
  const texel = [1 / 224, 1 / 128]

  let aspect = 1
  let images = null
  let frame = 0
  let last = 0
  let idleAt = 0
  let disposed = false
  let introStart = 0
  let glow = 0
  let stillness = 0
  const cursor = { x: 0.5, y: 0.5, px: 0.5, py: 0.5, inside: false }

  const splat = (field, a, b, value, radius, max) => {
    draw(
      passes.splat,
      { uTex: field.read.tex, uA: a, uB: b, uValue: value, uAspect: aspect, uRadius: radius, uMax: max },
      field.write,
    )
    field.swap()
  }

  const step = (dt) => {
    if (cursor.inside) {
      const a = [cursor.px, cursor.py]
      const b = [cursor.x, cursor.y]
      const vx = ((b[0] - a[0]) * aspect) / dt
      const vy = (b[1] - a[1]) / dt
      // On narrow screens the figure is smaller relative to height.
      const size = Math.min(1, 0.45 + aspect * 0.4)
      splat(velocity, a, b, [vx * 0.16, vy * 0.16, 0], 0.004 * size, 3)
      draw(
        passes.hold,
        {
          uTex: dye.read.tex,
          uA: a,
          uB: b,
          uAspect: aspect,
          uRadius: REVEAL_SIZE * size,
          uLevel: Math.min(1, glow * 1.5),
        },
        dye.write,
      )
      dye.swap()

      const still = 1 - Math.min(1, Math.hypot(vx, vy) / 0.5)
      stillness += (still - stillness) * (1 - Math.exp(-dt * 8))
      draw(
        passes.calm,
        {
          uTex: velocity.read.tex,
          uA: b,
          uAspect: aspect,
          uRadius: 0.04 * size,
          uAmount: 1 - Math.exp(-dt * 18 * stillness),
        },
        velocity.write,
      )
      velocity.swap()
      cursor.px = cursor.x
      cursor.py = cursor.y
    }

    draw(passes.curl, { uVel: velocity.read.tex, uTexel: texel }, curl)
    draw(
      passes.vorticity,
      { uVel: velocity.read.tex, uCurl: curl.tex, uTexel: texel, uDt: dt, uStrength: 6 },
      velocity.write,
    )
    velocity.swap()

    draw(passes.divergence, { uVel: velocity.read.tex, uTexel: texel }, divergence)
    for (let i = 0; i < 18; i++) {
      draw(passes.pressure, { uPre: pressure.read.tex, uDiv: divergence.tex, uTexel: texel }, pressure.write)
      pressure.swap()
    }
    draw(passes.project, { uVel: velocity.read.tex, uPre: pressure.read.tex, uTexel: texel }, velocity.write)
    velocity.swap()

    const advect = (field, fade) => {
      draw(
        passes.advect,
        { uVel: velocity.read.tex, uSrc: field.read.tex, uDt: dt, uAspect: aspect, uFade: Math.exp(-dt * fade) },
        field.write,
      )
      field.swap()
    }
    advect(dye, 0.85)
    advect(velocity, 2.2)
  }

  const render = () =>
    draw(passes.display, {
      uDye: dye.read.tex,
      uTop: images.top,
      uBottom: images.bottom,
      uTexel: [1 / 896, 1 / 512],
      uCursor: [cursor.x, cursor.y],
      uGlow: glow,
      uAspect: aspect,
      uImgAspect: images.aspect,
    })

  const tick = (now) => {
    frame = 0
    const dt = Math.min(Math.max((now - last) / 1000, 1 / 240), 1 / 30)
    last = now

    // One-time opening sweep across the mask, so visitors discover the effect.
    if (introStart) {
      const t = (now - introStart) / 1300
      if (t >= 1) {
        introStart = 0
        cursor.inside = false
      } else if (t >= 0) {
        const ease = t * t * (3 - 2 * t)
        cursor.x = 0.4 + ease * 0.2
        cursor.y = 0.76 - ease * 0.14 + Math.sin(t * Math.PI * 2) * 0.05
        if (!cursor.inside) {
          cursor.px = cursor.x
          cursor.py = cursor.y
          cursor.inside = true
        }
      }
      idleAt = now + 7000
    }

    glow += ((cursor.inside ? 1 : 0) - glow) * (1 - Math.exp(-dt * 4))
    step(dt)
    render()
    if (cursor.inside) idleAt = now + 7000
    if (now < idleAt) frame = requestAnimationFrame(tick)
  }

  const wake = () => {
    if (!images || disposed || frame) return
    last = performance.now()
    idleAt = last + 7000
    frame = requestAnimationFrame(tick)
  }

  const onMove = (event) => {
    const box = canvas.getBoundingClientRect()
    const x = (event.clientX - box.left) / box.width
    const y = 1 - (event.clientY - box.top) / box.height
    if (!cursor.inside || introStart) {
      cursor.px = x
      cursor.py = y
    }
    introStart = 0
    cursor.x = x
    cursor.y = y
    cursor.inside = true
    wake()
  }

  const onLeave = () => {
    if (!introStart) cursor.inside = false
  }

  const resize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const { clientWidth, clientHeight } = canvas
    if (!clientWidth || !clientHeight) return
    canvas.width = Math.round(clientWidth * dpr)
    canvas.height = Math.round(clientHeight * dpr)
    aspect = clientWidth / clientHeight
    if (images) render()
  }

  const observer = new ResizeObserver(resize)
  observer.observe(canvas)
  resize()

  surface.addEventListener('pointermove', onMove)
  surface.addEventListener('pointerdown', onMove)
  surface.addEventListener('pointerleave', onLeave)
  surface.addEventListener('pointercancel', onLeave)

  Promise.all([loadImage(top), loadImage(bottom)])
    .then(([topImg, bottomImg]) => {
      if (disposed) return
      const upload = (img) => {
        const tex = texture(gl.LINEAR_MIPMAP_LINEAR)
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img)
        gl.generateMipmap(gl.TEXTURE_2D)
        return tex
      }
      images = {
        top: upload(topImg),
        bottom: upload(bottomImg),
        aspect: topImg.naturalWidth / topImg.naturalHeight,
      }
      render()
      onReady?.()
      if (intro) introStart = performance.now() + 700
      wake()
    })
    .catch((error) => console.error(error))

  return () => {
    disposed = true
    cancelAnimationFrame(frame)
    observer.disconnect()
    surface.removeEventListener('pointermove', onMove)
    surface.removeEventListener('pointerdown', onMove)
    surface.removeEventListener('pointerleave', onLeave)
    surface.removeEventListener('pointercancel', onLeave)
    // The context itself is left alive: StrictMode remounts on the same canvas.
    resources.programs.forEach((p) => gl.deleteProgram(p))
    resources.textures.forEach((t) => gl.deleteTexture(t))
    resources.fbos.forEach((f) => gl.deleteFramebuffer(f))
    gl.deleteBuffer(quad)
  }
}
