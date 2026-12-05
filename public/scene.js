const TAU = 2 * Math.PI
const DEFAULT_YAW = -0.42
const HEIGHT = 680
const ASSEMBLY_MS = 3750
const LIGHT_SWEEP_SECONDS = 1.95
const LIGHT_SWEEP_INTERVAL = 10
const LEAVES = 8000
const TRUNK = 380
const GROUND = 500
const FLAKES = 290
const SNOWFALL = 144
const BASE_POINTS = LEAVES + TRUNK + GROUND + FLAKES
export const defaultScene = { version: 2, seed: 20261225, star: null, palette: 0 }

const starNames = [
  '树冠 · 雪线', '树冠 · 远灯', '树冠 · 晨星', '树冠 · 北风',
  '树腰 · 冬青', '树腰 · 铜铃', '树腰 · 松针', '树腰 · 冬月',
  '下枝 · 初雪', '下枝 · 炉火', '下枝 · 金穗', '下枝 · 回声',
]
export const stars = starNames.map((name, i) => {
  const row = Math.floor(i / 4)
  const angle = (i % 4) * TAU / 4 + row * 0.53 + 0.36
  const distance = [0.37, 0.58, 0.87][row]
  return { name, x: Math.sin(angle) * distance, y: [0.55, -0.02, -0.60][row], z: Math.cos(angle) * distance }
})

function randomSource(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let value = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    value ^= value + Math.imul(value ^ (value >>> 7), 61 | value)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

const pine = [
  [0.16, 0.36, 0.27], [0.25, 0.57, 0.39], [0.34, 0.72, 0.51],
  [0.52, 0.81, 0.63], [0.72, 0.88, 0.77],
]
const snow = [[0.62, 0.76, 0.64], [0.80, 0.88, 0.73], [0.99, 0.94, 0.77]]
const gold = [[0.76, 0.48, 0.21], [0.98, 0.72, 0.39], [1.0, 0.88, 0.64]]

function treeV1(seed) {
  const random = randomSource(seed)
  const points = []
  const push = (x, y, z, color, size, light = 0) => points.push(x, y, z, ...color, size, light)
  const pick = list => list[Math.floor(random() * list.length)]
  for (let i = 0; i < LEAVES; i++) {
    const tier = Math.floor(random() * 11)
    const t = tier / 10
    const base = 1.11 - t * 2.12
    const angle = random() * TAU
    const radius = (0.12 + t * 0.96) * Math.pow(random(), 0.42)
    const cluster = 0.84 + 0.16 * Math.cos(angle * (5 + tier % 3) + tier * 1.9)
    const x = Math.sin(angle) * radius * cluster
    const z = Math.cos(angle) * radius * cluster
    const y = base + tier * 0.005 + (random() - 0.5) * (0.13 + t * 0.11) - radius * 0.14
    const chance = random()
    const color = chance > .967 ? pick(gold) : chance > .74 ? pick(snow) : pick(pine)
    push(x, y, z, color, 1.1 + random() * (chance > .967 ? 4.2 : 2.5), chance > .967 ? 1 : 0)
  }
  for (let i = 0; i < TRUNK; i++) {
    const angle = random() * TAU
    const radius = random() * 0.09
    push(Math.sin(angle) * radius, -1.28 + random() * 0.54, Math.cos(angle) * radius,
      [0.56, 0.39, 0.25], 1.2 + random() * 1.4)
  }
  for (let i = 0; i < GROUND; i++) {
    const angle = random() * TAU
    const radius = 0.22 + Math.pow(random(), 0.65) * 1.16
    push(Math.sin(angle) * radius, -1.28 - random() * 0.035, Math.cos(angle) * radius * 0.72,
      pick(pine), 1.1 + random() * 2)
  }
  for (let i = 0; i < FLAKES; i++) {
    const y = random() * 2.9 - 1.15
    const angle = random() * TAU
    const radius = 0.4 + random() * 1.6
    push(Math.sin(angle) * radius, y, Math.cos(angle) * radius * 0.8,
      pick(snow), random() * 1.9 + 1, 2)
  }
  return new Float32Array(points)
}

function shapeShowcaseFoliage(points, seed) {
  const random = randomSource(seed ^ 0x299acf18)
  const needles = [
    [.18, .36, .29], [.23, .46, .35], [.30, .57, .43],
    [.40, .70, .53], [.55, .79, .64], [.69, .87, .73],
  ]
  const frostTips = [.79, .91, .87]
  const warmTips = [.94, .77, .51]

  for (let i = 0; i < LEAVES; i++) {
    const tier = Math.floor(Math.pow(random(), .80) * 16)
    const t = tier / 15
    const arms = 5 + Math.floor(t * 7)
    const arm = Math.floor(random() * arms)
    const tip = .09 + .96 * Math.pow(t, .87)
    const along = .12 + .88 * Math.sqrt(random())
    const angle = tier * .47 + arm * TAU / arms + (random() - .5) * (.59 - along * .25)
    const reach = tip * along * (.76 + .24 * Math.cos(arm * 2.37 + tier * 1.82) ** 2)
    const y = 1.17 - 2.20 * t - .19 * reach + (random() - .5) * (.104 + t * .09)
    const texture = random()
    const bright = along > .58 && texture > .984
    const iced = along > .63 && texture > .80
    const shade = Math.min(5, Math.floor(texture * 4.8 + along * 1.15))
    const color = bright ? warmTips : iced ? frostTips : needles[shade]
    const size = 1.25 + random() * 2.64 + along * .48
    points.set([Math.sin(angle) * reach, y, Math.cos(angle) * reach, ...color, size, Number(bright)], i * 8)
  }
}

function treeV2(seed, showcase = false) {
  const original = treeV1(seed)
  if (showcase) shapeShowcaseFoliage(original, seed)
  const random = randomSource(seed ^ 0x619e1d11)
  const decor = []
  const amber = showcase ? [1, .80, .50] : [1, .76, .39]
  const ruby = [.94, .29, .28]
  const frost = [.92, .99, .94]
  const ornaments = showcase
    ? [[.91, .72, .47], [.84, .89, .88], [.66, .23, .30], [.43, .66, .60]]
    : [ruby, amber, [.96, .51, .34], frost]
  const add = (theta, y, radius, color, size, kind) => {
    decor.push(Math.sin(theta) * radius, y, Math.cos(theta) * radius, ...color, size, kind)
  }

  const twist = random() * TAU
  const knots = showcase ? 582 : 640
  for (let i = 0; i <= knots; i++) {
    const t = i / knots
    const theta = twist + t * TAU * (showcase ? 3.8 : 4.15)
    const y = .92 - 2.02 * t - .035 * Math.sin(theta)
    const radius = showcase ? .205 + .81 * t : .22 + .82 * t
    add(theta, y, radius, amber, (showcase ? 1.75 : 2.8) + random() * 1.7, 3)
    if (i % (showcase ? 13 : 11) === 0) {
      add(theta, y, radius, i % 5 ? amber : frost, (showcase ? 6.8 : 9) + random() * 4, 5)
    }
  }

  for (let tier = 0; tier < 8; tier++) {
    const t = tier / 7
    const count = showcase ? 3 + Math.floor(t * 2) : 4 + Math.floor(t * 5)
    const phase = random() * TAU
    for (let i = 0; i < count; i++) {
      const theta = phase + (i + random() * .3) * TAU / count
      const y = .78 - 1.75 * t + (random() - .5) * .1
      const radius = .23 + .76 * t + random() * .075
      const color = ornaments[(i + tier * 3) % ornaments.length]
      const kind = showcase ? 11 + Number((i + tier) % 3 === 1) : 4
      add(theta, y, radius, kind === 12 ? frost : color, (showcase ? 10 : 13) + t * 6 + random() * 6, kind)
      if (i % 3 === 0) add(theta + .13, y - .11, radius, frost, (showcase ? 6.4 : 9) + random() * 4, 6)
    }
  }

  add(0, 1.27, 0, amber, 106, 8)
  add(0, 1.27, 0, [1, .88, .59], 132, 10)
  const sparkleRandom = randomSource(seed ^ 0x725bfa21)
  for (let i = 0; i < 48; i++) {
    const level = sparkleRandom()
    const theta = i / 48 * TAU * 5.7 + sparkleRandom() * .64
    add(theta, 1.05 - 2.16 * level, .20 + .93 * level,
      i % 4 ? amber : frost, 10 + sparkleRandom() * 9, 9)
  }
  for (let i = 0; i < SNOWFALL; i++) {
    const theta = random() * TAU
    const y = -1.52 + random() * 3.05
    const radius = .64 + Math.pow(random(), .62) * 1.35
    add(theta, y, radius, i % 9 === 0 ? amber : frost, 2 + random() ** 2 * 5, 7)
  }

  const points = new Float32Array(original.length + decor.length)
  points.set(original)
  points.set(decor, original.length)
  return points
}

const sceneTrees = { 1: treeV1, 2: treeV2 }

function sweepHeight(time) {
  const elapsed = time - ASSEMBLY_MS / 1000
  if (elapsed < 0) return -4
  const beat = elapsed % LIGHT_SWEEP_INTERVAL
  if (beat > LIGHT_SWEEP_SECONDS) return -4
  return -1.49 + 3.06 * (beat / LIGHT_SWEEP_SECONDS)
}

function scale(width, height, zoom) {
  return Math.min(width * 0.254, height * 0.292) * zoom
}

function project(point, view, yaw, zoom) {
  const sin = Math.sin(yaw)
  const cos = Math.cos(yaw)
  const depth = point.x * sin + point.z * cos
  const size = scale(view.width, view.height, zoom) * 4.6 / (4.8 - depth)
  return {
    x: view.x + view.width / 2 + (point.x * cos - point.z * sin) * size,
    y: view.y + view.height / 2 - point.y * size,
    depth, size,
  }
}

const vertex = `
  attribute vec3 position, color;
  attribute vec2 detail;
  uniform vec2 resolution, rotation;
  uniform vec4 framing;
  uniform float zoom, time, pixelScale, quality, assembly, sweepY, celebration;
  varying vec4 tint;
  varying float kind;
  void main() {
    kind = detail.y;
    bool ornament = kind == 4.0 || kind == 11.0 || kind == 12.0;
    vec3 moving = position;
    if (kind == 7.0) {
      float speed = .10 + .16 * fract(position.x * 1.79 + position.z * 2.37);
      float phase = position.y * 5.5 + position.z * 9.0;
      moving.y = mod(position.y + 1.6 - time * speed, 3.2) - 1.6;
      moving.x += .11 * (sin(time * .67 + phase) - sin(phase));
      moving.z += .055 * (cos(time * .52 + phase) - cos(phase));
    } else if (ornament) {
      moving.y += .009 * sin(time * 1.55 + position.z * 13.0);
    } else if (kind == 9.0) {
      moving.x += .024 * sin(time * 1.16 + position.y * 7.0);
      moving.y += .033 * sin(time * .94 + position.z * 7.7);
    }
    float depth = moving.x * rotation.x + moving.z * rotation.y;
    float x = moving.x * rotation.y - moving.z * rotation.x;
    vec2 viewportSize = resolution * framing.zw;
    float size = zoom * min(viewportSize.x * .254, viewportSize.y * .292) * 4.6 / (4.8 - depth);
    vec2 ndc = framing.xy + vec2(x, moving.y) * size * 2.0 / resolution;
    vec3 pointColor = color;
    float assemblyOpacity = 1.0;
    if (assembly < 1.0 && (kind < 7.0 || ornament)) {
      float seed = fract(sin(dot(position, vec3(63.61, 83.27, 28.39))) * 43758.55);
      float vertical = fract(sin(dot(position, vec3(58.37, 10.91, 12.97))) * 35719.16);
      float delay = seed * .15 + clamp((position.y + 1.25) * .044, 0.0, .11);
      float gather = smoothstep(.13 + delay, .72 + delay, assembly);
      vec2 scatter = vec2(seed, vertical) * 2.08 - 1.04;
      vec2 aspect = vec2(resolution.x / resolution.y, 1.0);
      float phase = seed * 6.283185;
      vec2 drift = vec2(sin(time * .78 + phase), cos(time * .62 + phase)) * .011;
      vec2 travel = (ndc - scatter) * aspect;
      vec2 tangent = vec2(-travel.y, travel.x);
      float arc = sin(gather * 3.141593) * (.052 + .083 * seed);
      ndc = mix(scatter + drift, ndc, gather) + tangent * arc / aspect;
      vec3 scatteredColor = mix(vec3(.64, .85, .98), vec3(1.0, .83, .57), seed * .76);
      pointColor = mix(scatteredColor, color, gather);
      if (kind >= 3.0) {
        assemblyOpacity = smoothstep(.72, .98, assembly) * smoothstep(.83, 1.0, gather);
      }
    } else if (kind == 7.0 && (framing.z < .99 || framing.w < .99)) {
      float seed = fract(sin(dot(position, vec3(48.73, 12.01, 38.19))) * 16538.28);
      ndc = vec2(seed * 2.08 - 1.04 + .045 * sin(time * .50 + seed * 11.0), moving.y / 1.6);
    } else if (kind == 8.0) {
      assemblyOpacity = smoothstep(.72, .98, assembly);
    }
    gl_Position = vec4(ndc, 0.0, 1.0);
    gl_PointSize = detail.x * pixelScale * (1.0 + .1 * depth);
    float pulse = kind == 0.0 ? 1.0 : .78 + .22 * sin(time * 1.8 + position.x * 23.0 + position.y * 11.0);
    float opacity = kind == 2.0 ? .27 * quality : kind == 1.0 ? .80 : .60 + depth * .15;
    float sweep = 1.0 - smoothstep(.04, .28, abs(position.y - sweepY));
    if (kind == 0.0 && sweep > 0.0) {
      pointColor = mix(pointColor, pointColor * 1.25 + vec3(.18, .11, .03), sweep * .52);
    } else if ((kind >= 3.0 && kind <= 6.0) || ornament) {
      float visible = .17 + .83 * smoothstep(-.47, .32, depth);
      opacity = visible * (kind == 3.0 ? .66 : .98);
      pulse = 1.0;
      if (kind == 3.0 || kind == 5.0) {
        float wave = .5 + .5 * sin(time * 2.38 + position.y * 8.8);
        float glint = pow(wave, 3.2);
        pulse = kind == 3.0 ? .48 + .60 * glint : .51 + .49 * glint;
        gl_PointSize *= 1.0 + (kind == 5.0 ? .40 : .20) * glint;
      }
      if (sweep > 0.0) {
        pointColor = mix(pointColor, vec3(1.0, .94, .74), sweep * (ornament ? .28 : .65));
        pulse = mix(pulse, 1.0, sweep);
        opacity = mix(opacity, max(opacity, visible * .92), sweep);
        if (kind == 3.0 || kind == 5.0) gl_PointSize *= 1.0 + sweep * .46;
      }
    } else if (kind == 7.0) {
      float edge = smoothstep(-1.6, -1.35, moving.y) * (1.0 - smoothstep(1.31, 1.6, moving.y));
      opacity = (.34 + .24 * smoothstep(-.72, .56, depth)) * edge;
      pulse = 1.0;
    } else if (kind == 8.0) {
      float glow = .5 + .5 * sin(time * 1.73);
      opacity = .23 + .24 * glow + sweep * .30;
      gl_PointSize *= .96 + .20 * glow + sweep * .35;
      pulse = 1.0;
    } else if (kind == 9.0) {
      float seed = fract(sin(dot(position, vec3(42.7, 82.1, 18.8))) * 31703.31);
      float twinkle = fract(time * .39 + seed);
      float flash = smoothstep(.68, .82, twinkle) * (1.0 - smoothstep(.84, 1.0, twinkle));
      opacity = celebration * smoothstep(.89, 1.0, assembly) * max(flash * .62, sweep) * (.64 + .36 * quality);
      gl_PointSize *= .78 + .37 * max(flash, sweep);
      pulse = 1.0;
    } else if (kind == 10.0) {
      opacity = celebration * sweep * .93;
      gl_PointSize *= .76 + .40 * sweep;
      pulse = 1.0;
    }
    tint = vec4(pointColor, opacity * pulse * assemblyOpacity);
  }
`
const fragment = `
  precision mediump float;
  varying vec4 tint;
  varying float kind;
  void main() {
    vec2 p = gl_PointCoord * 2.0 - 1.0;
    float radius = length(p);
    float opacity = 1.0 - smoothstep(.10, 1.0, radius);
    vec3 color = tint.rgb;
    if (kind == 4.0 || kind == 11.0) {
      float shade = clamp(1.12 - .40 * radius - .22 * p.x - .20 * p.y, .35, 1.0);
      float reflection = 1.0 - smoothstep(.055, .45, length(p + vec2(.32,.36)));
      color = mix(color * shade, vec3(1.0,.94,.80), reflection * .77);
      if (kind == 11.0) {
        float rim = smoothstep(.74, .98, radius) * (.5 - p.y * .30);
        float sheen = 1.0 - smoothstep(.03, .21, length(p * vec2(.8, 1.4) + vec2(.24,.50)));
        color = mix(color, vec3(.94,.88,.73), rim * .35 + sheen * .28);
      }
      opacity = 1.0 - smoothstep(.81, 1.0, radius);
    } else if (kind == 12.0) {
      vec2 a = abs(p);
      float crystal = a.x * 1.46 + a.y * .90;
      float facet = p.x > p.y * .36 ? .55 : .88;
      float seam = 1.0 - smoothstep(.035, .10, abs(p.x - p.y * .36));
      color = mix(tint.rgb * facet, vec3(.93, 1.0, .99), seam * .65 + .12);
      opacity = 1.0 - smoothstep(.90, 1.03, crystal);
    } else if (kind == 5.0) {
      float core = 1.0 - smoothstep(.04, .48, radius);
      color = mix(color, vec3(1.0,.96,.85), core);
      opacity = opacity * .6 + core * .4;
    } else if (kind == 6.0 || kind == 9.0) {
      vec2 a = abs(p);
      float cross = max(a.x, a.y) + 3.1 * min(a.x, a.y);
      opacity = 1.0 - smoothstep(.69, 1.0, cross);
    } else if (kind == 8.0) {
      opacity = pow(1.0 - smoothstep(0.0, 1.0, radius), 2.8);
    } else if (kind == 10.0) {
      vec2 a = abs(p);
      float vertical = exp(-a.x * 30.0) * (1.0 - smoothstep(.09, .95, a.y));
      float horizontal = exp(-a.y * 29.0) * (1.0 - smoothstep(.05, .70, a.x));
      float halo = pow(1.0 - smoothstep(0.0, 1.0, radius), 4.0) * .56;
      opacity = max(halo, max(vertical * .85, horizontal * .70));
    }
    gl_FragColor = vec4(color, tint.a * opacity);
  }
`

function webgl(canvas) {
  const gl = canvas.getContext('webgl', { alpha: true, antialias: false, depth: false, powerPreference: 'low-power' })
  if (!gl) return null
  const program = gl.createProgram()
  for (const [kind, text] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(kind)
    gl.shaderSource(shader, text)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return null
    gl.attachShader(program, shader)
    gl.deleteShader(shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null
  gl.useProgram(program)
  const uniforms = Object.fromEntries(['resolution', 'rotation', 'framing', 'zoom', 'time', 'pixelScale', 'quality', 'assembly', 'sweepY', 'celebration']
    .map(name => [name, gl.getUniformLocation(program, name)]))
  const buffer = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  for (const [name, size, offset] of [['position', 3, 0], ['color', 3, 12], ['detail', 2, 24]]) {
    const attribute = gl.getAttribLocation(program, name)
    gl.enableVertexAttribArray(attribute)
    gl.vertexAttribPointer(attribute, size, gl.FLOAT, false, 32, offset)
  }
  gl.enable(gl.BLEND)
  gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
  gl.clearColor(0, 0, 0, 0)

  return {
    update(points) { gl.bufferData(gl.ARRAY_BUFFER, points, gl.STATIC_DRAW) },
    draw(width, height, view, yaw, zoom, time, count, quality, assembly, celebrate = false) {
      gl.viewport(0, 0, width, height)
      gl.clear(gl.COLOR_BUFFER_BIT)
      gl.uniform2f(uniforms.resolution, width, height)
      gl.uniform2f(uniforms.rotation, Math.sin(yaw), Math.cos(yaw))
      gl.uniform4f(uniforms.framing,
        (view.x * 2 + view.width) / width - 1,
        1 - (view.y * 2 + view.height) / height,
        view.width / width, view.height / height)
      gl.uniform1f(uniforms.zoom, zoom)
      gl.uniform1f(uniforms.time, time)
      gl.uniform1f(uniforms.pixelScale, view.height / HEIGHT)
      gl.uniform1f(uniforms.quality, quality)
      gl.uniform1f(uniforms.assembly, assembly)
      gl.uniform1f(uniforms.sweepY, celebrate ? sweepHeight(time) : -4)
      gl.uniform1f(uniforms.celebration, Number(celebrate))
      if (quality === 1) gl.drawArrays(gl.POINTS, 0, count)
      else {
        gl.drawArrays(gl.POINTS, 0, Math.floor(LEAVES * quality))
        gl.drawArrays(gl.POINTS, LEAVES, TRUNK + Math.floor(GROUND * quality))
        if (count > BASE_POINTS) {
          const backgroundReduction = Math.floor(SNOWFALL * (1 - quality))
          gl.drawArrays(gl.POINTS, BASE_POINTS, count - BASE_POINTS - backgroundReduction)
        }
      }
    },
  }
}

function flatTree(ctx, points, width, height, view, yaw, zoom) {
  ctx.clearRect(0, 0, width, height)
  const point = {}
  for (let i = 0; i < points.length; i += i < BASE_POINTS * 8 ? 16 : 8) {
    const kind = points[i + 7]
    if (kind === 9 || kind === 10) continue
    const [x, y, z] = [points[i], points[i + 1], points[i + 2]]
    Object.assign(point, { x, y, z })
    const pos = project(point, view, yaw, zoom)
    const color = [3, 4, 5].map(offset => Math.round(255 * points[i + offset]))
    const radius = Math.max(0.35, points[i + 6] * view.height / HEIGHT * .58)
    const alpha = kind === 8 ? .28 : kind === 7 ? .42
      : kind >= 3 ? Math.min(1, Math.max(.18, .51 + pos.depth)) : kind === 2 ? .28 : .62
    ctx.fillStyle = `rgba(${color.join(',')},${alpha})`
    if (kind === 4 || kind === 5 || kind === 8 || kind === 11) {
      const glow = ctx.createRadialGradient(pos.x - radius * .28, pos.y - radius * .31, 0, pos.x, pos.y, radius)
      glow.addColorStop(0, kind === 8 ? ctx.fillStyle : `rgba(255, 249, 214, ${alpha})`)
      glow.addColorStop(.38, ctx.fillStyle)
      glow.addColorStop(1, `rgba(${color.join(',')},${kind === 4 || kind === 11 ? alpha * .60 : 0})`)
      ctx.fillStyle = glow
    }
    ctx.beginPath()
    if (kind === 6) {
      for (let tip = 0; tip < 8; tip++) {
        const length = radius * (tip % 2 ? .24 : 1)
        ctx.lineTo(pos.x + Math.cos(tip * TAU / 8) * length, pos.y + Math.sin(tip * TAU / 8) * length)
      }
    } else if (kind === 12) {
      ctx.moveTo(pos.x, pos.y - radius)
      ctx.lineTo(pos.x + radius * .63, pos.y)
      ctx.lineTo(pos.x, pos.y + radius)
      ctx.lineTo(pos.x - radius * .63, pos.y)
    } else ctx.arc(pos.x, pos.y, radius, 0, TAU)
    ctx.fill()
  }
}

function paintStar(ctx, point, size, color) {
  ctx.save()
  ctx.translate(point.x, point.y)
  ctx.shadowColor = '#e9b66a'
  ctx.shadowBlur = size * 0.9
  ctx.fillStyle = color
  ctx.beginPath()
  for (let i = 0; i < 10; i++) {
    const angle = i * TAU / 10 - TAU / 4
    const r = size * (i % 2 ? 0.44 : 1)
    const x = Math.cos(angle) * r
    const y = Math.sin(angle) * r
    if (i === 0) ctx.moveTo(x, y)
    else ctx.lineTo(x, y)
  }
  ctx.closePath()
  ctx.fill()
  ctx.restore()
}

export function makeForestBackdrop() {
  const random = randomSource(1225)
  const firs = (count, baseline, size, near = false) => {
    const trees = []
    for (let i = 0; i < count; i++) {
      const x = Math.round((i + random() * 1.8) / count * 1690 - 48)
      const distance = Math.min(1, Math.abs(x - 993) / 565)
      const scale = size * (.38 + random() * .75) * (near ? .26 + .74 * distance : 1)
      const y = Math.round(baseline + 14 * Math.sin(x * .008 + size * 4) + 7 * Math.sin(x * .019) + random() * 24)
      const type = random() > .52 ? 'spruce' : 'fir'
      const width = scale * (.71 + random() * .47)
      const tilt = Math.round(random() * 8 - 4)
      trees.push(`<use href="#snow-night-${type}" transform="translate(${x} ${y}) rotate(${tilt}) scale(${width.toFixed(3)} ${scale.toFixed(3)})" opacity="${(.65 + random() * .35).toFixed(2)}"/>`)
    }
    return trees.join('')
  }

  const backdrop = document.createElement('div')
  backdrop.className = 'scene-landscape'
  backdrop.setAttribute('aria-hidden', 'true')
  backdrop.innerHTML = `
    <svg viewBox="0 0 1600 920" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg" focusable="false">
      <defs>
        <linearGradient id="snow-night-sky" x2=".16" y2="1">
          <stop stop-color="#182942"/>
          <stop offset=".45" stop-color="#294f65"/>
          <stop offset=".73" stop-color="#66848d"/>
          <stop offset="1" stop-color="#334b62"/>
        </linearGradient>
        <radialGradient id="snow-night-sky-glow">
          <stop stop-color="#b1c7bb" stop-opacity=".32"/>
          <stop offset="1" stop-color="#9cbcbb" stop-opacity="0"/>
        </radialGradient>
        <linearGradient id="snow-night-aurora" x2=".24" y2="1">
          <stop stop-color="#a5cabd" stop-opacity="0"/>
          <stop offset=".55" stop-color="#97c8c4" stop-opacity=".06"/>
          <stop offset=".81" stop-color="#a2d5bb" stop-opacity=".14"/>
          <stop offset="1" stop-color="#c0dec2" stop-opacity="0"/>
        </linearGradient>
        <filter id="snow-night-soft-aurora" x="-.05" y="-.3" width="1.1" height="1.6" color-interpolation-filters="sRGB">
          <feGaussianBlur stdDeviation="10"/>
        </filter>
        <filter id="snow-night-grain" x="0" y="0" width="1" height="1" color-interpolation-filters="sRGB">
          <feTurbulence type="fractalNoise" baseFrequency=".52" numOctaves="2" seed="7" stitchTiles="stitch"/>
          <feColorMatrix type="saturate" values="0"/>
        </filter>
        <linearGradient id="snow-night-ridge" x2=".17" y2="1">
          <stop stop-color="#778e9a"/>
          <stop offset=".62" stop-color="#506c80"/>
          <stop offset="1" stop-color="#3e5c73"/>
        </linearGradient>
        <linearGradient id="snow-night-slope" x2=".13" y2="1">
          <stop stop-color="#a3b7bf" stop-opacity=".66"/>
          <stop offset=".64" stop-color="#8199a6" stop-opacity=".27"/>
          <stop offset="1" stop-color="#466175" stop-opacity="0"/>
        </linearGradient>
        <linearGradient id="snow-night-drift" x2=".14" y2="1">
          <stop stop-color="#617f89"/>
          <stop offset=".53" stop-color="#3f5e72"/>
          <stop offset="1" stop-color="#293f55"/>
        </linearGradient>
        <radialGradient id="snow-night-mist">
          <stop stop-color="#c4d8dd" stop-opacity=".37"/>
          <stop offset=".59" stop-color="#a9c8d3" stop-opacity=".14"/>
          <stop offset="1" stop-color="#a9c8d3" stop-opacity="0"/>
        </radialGradient>
        <g id="snow-night-fir">
          <path d="M-2 0v-12l-28 6 13-13-9 2 15-15-11 4 14-17-9 4L-4-61l-8 4 9-16-5 3L0-104l7 31-4-2 12 18-9-4 14 17-9-4 15 18-11-5 14 17-9-2 11 13L3-13V0Z"/>
          <path d="m0-99 1 30-8 6 7-2-1 14-11 11 10-4-2 15-13 10 13-5-1 12 4-2Z" fill="#a9c2cf" opacity=".16"/>
        </g>
        <g id="snow-night-spruce">
          <path d="M-1 0l-1-18-16 7 6-9-12 4 12-11-9 3 11-10-8 2 11-12-10 4 12-13-9 3 11-16-6 4 7-11-6 4 7-13 1-19 4 19 7 12-5-3 9 14-6-2 10 13-7-2 11 12-9-3 13 12-10-2 15 11-10-1 10 9-24-7-1 19Z"/>
          <path d="m2-92 2 25 9 14-8-6 1 11 12 12-13-6 2 12 15 11-16-6 1 10-5-4Z" fill="#a9c2cf" opacity=".14"/>
        </g>
      </defs>
      <rect width="1600" height="920" fill="url(#snow-night-sky)"/>
      <ellipse cx="1014" cy="411" rx="715" ry="335" fill="url(#snow-night-sky-glow)"/>
      <g class="forest-aurora" fill="url(#snow-night-aurora)" filter="url(#snow-night-soft-aurora)">
        <path d="M83 216C270 184 407 117 638 138s326 89 532 59c155-22 264-92 469-136l-10 84c-209 29-309 110-479 136-212 32-336-50-521-63-243-16-368 40-546-2Z"/>
        <path d="M397 115c184 17 296 103 515 125 203 20 421-81 746-138l-18 38c-306 55-513 123-727 119-219-4-330-96-516-144Z" opacity=".55"/>
      </g>
      <path d="M0 523 80 480l55 5 60-28 52-13 23 9 80-55 48 16 27-26 54 29 39 7 53 31 43-8 38 22 68-12 70 47 95-21 71 12 81-50 47 10 48-35 52-8 46-23 34 18 20-6 43 30 58 14 37-19 40 20 67 5 62 20v424H0Z"
            fill="url(#snow-night-ridge)" opacity=".63"/>
      <path d="m161 477 34-20 52-13 23 9 80-55 34 12 14 4 27-26 23 17-16 9-17 30-28-11-28-12-29 7-25 28-23 14-37-10-40 17-14-4Zm857-30 66-28 52-8 46-23 34 18 20-6 43 30 58 14-22 6-54-7-23-19-25 4-42-16-16 13-30 3-33 20-15-4-43 14Z"
            fill="url(#snow-night-slope)" opacity=".6"/>
      <path d="M351 399 328 462l-50 37 61-18 38-46 30 27 15-25 3-49 53 29 39 7 53 31 43-8 33 21-78 6-49 31-39-16-70 39-43 47-95 3 40-66-29-74Zm832-12-18 55-49 21 36 4-64 77 68-20 44-71 33 19 34-16 72 49 47-16-49-18-58-41-43-30-20 6Z"
            fill="#243f57" opacity=".29"/>
      <path d="M0 579c89 11 142-10 213-29 61-17 111-24 184-13 98 15 161 54 258 44 122-13 146-51 243-48 79 3 111 28 166 23 107-9 153-40 236-35 117 7 183 33 300 37v362H0Z"
            fill="#37576b" opacity=".68"/>
      <ellipse cx="936" cy="551" rx="833" ry="94" fill="url(#snow-night-mist)" opacity=".8"/>
      <g fill="#365568" opacity=".87">${firs(94, 646, .45)}</g>
      <path d="M0 719c117-46 249-50 347-28 146 34 261 49 398 26 98-17 224-35 330-27 109 8 219 36 336 28 70-5 125-20 189-20v222H0Z" fill="url(#snow-night-drift)"/>
      <g fill="#294759">${firs(56, 726, .79)}</g>
      <ellipse cx="999" cy="729" rx="752" ry="110" fill="url(#snow-night-mist)" opacity=".74"/>
      <path d="M0 787c195-51 274-28 402-9 150 22 235 30 398 7 156-22 263-41 397-17 163 29 248 8 403-19v171H0Z"
            fill="url(#snow-night-drift)"/>
      <g fill="#162d42">${firs(32, 828, 1.44, true)}</g>
      <path d="M0 846c246-46 378 3 579 2 175-1 336-39 489-39 149 0 305 38 532-5v116H0Z"
            fill="url(#snow-night-drift)"/>
      <path d="M-46 866c208-45 402-6 587-9 235-4 343-40 520-39 191 1 342 16 588-20M-18 909c227-40 470-14 663-17 189-3 389-37 567-29"
            stroke="#a6c2cf" stroke-opacity=".18" stroke-width="1.8" fill="none"/>
      <path d="M0 914c268-31 474-9 691-16 236-8 432-36 610-21 95 8 205 12 299-1v44H0Z"
            fill="#192f42" opacity=".78"/>
      <rect class="forest-grain" width="1600" height="920" fill="#fff" opacity=".073" filter="url(#snow-night-grain)"/>
    </svg>`
  return backdrop
}

export function makeStage(root) {
  const gpuCanvas = root.querySelector('.scene-gpu')
  const flatCanvas = root.querySelector('.scene-flat')
  const topStar = root.querySelector('.tree-top')
  const topLight = document.createElement('button')
  topLight.className = 'tree-light'
  topLight.type = 'button'
  topLight.hidden = true
  topLight.setAttribute('aria-label', '树顶彩灯')
  topLight.addEventListener('click', () => settings.light?.())
  topStar.append(topLight)
  const spots = root.querySelector('.scene-spots')
  const frameBounds = document.createElement('div')
  frameBounds.className = 'scene-framing'
  frameBounds.setAttribute('aria-hidden', 'true')
  root.append(frameBounds)
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  let config = defaultScene
  let points
  let showcase = false
  let renderer = null
  let settings = {}
  let yaw = DEFAULT_YAW
  let zoom = 1
  let stopped = false
  let frame = 0
  let last = 0
  let slow = 0
  let quality = 1
  let transition = null
  let drag = null
  let time = 0
  let assembly = 1
  let dirty = true
  let snowLayer

  function resizeCanvas(canvas, width, height) {
    if (canvas.width !== width) canvas.width = width
    if (canvas.height !== height) canvas.height = height
  }

  function draw(now = performance.now()) {
    frame = 0
    const width = root.clientWidth
    const height = root.clientHeight
    if (!width || !height || document.hidden || (settings.assemble && !gpuAttempted)) {
      last = 0
      return
    }
    const elapsed = last ? now - last : 0
    last = now
    const active = renderer && !motion.matches && !stopped
    if (motion.matches || (!renderer && gpuAttempted)) assembly = 1
    const assembling = active && assembly < 1
    if (assembling) {
      assembly = Math.min(1, assembly + Math.min(elapsed, 40) / ASSEMBLY_MS)
      dirty = true
    }
    const rotating = active && settings.auto && !drag
    if (rotating) {
      yaw += Math.min(elapsed, 40) * 0.00029
      dirty = true
    }
    if (transition) {
      const t = motion.matches || !renderer ? 1 : Math.min((now - transition.start) / 650, 1)
      const eased = 1 - (1 - t) ** 3
      yaw = transition.yaw + transition.delta * eased
      zoom = transition.zoom + (1.06 - transition.zoom) * eased
      if (t === 1) transition = null
      dirty = true
    }
    if (active && (assembling || rotating || transition || settings.glow)) {
      time += Math.min(elapsed, 40) / 1000
      if (elapsed > 34) slow += 1
      else slow = Math.max(0, slow - 1)
      if (slow >= 24 && quality > .5) {
        quality -= .25
        slow = 0
      }
      dirty = true
    }
    if (dirty) {
      const dpr = Math.min(devicePixelRatio || 1, quality === 1 ? 1.6 : 1.15)
      const w = Math.round(width * dpr)
      const h = Math.round(height * dpr)
      const view = {
        x: frameBounds.offsetLeft, y: frameBounds.offsetTop,
        width: frameBounds.offsetWidth, height: frameBounds.offsetHeight,
      }
      const pixelView = { x: view.x * dpr, y: view.y * dpr, width: view.width * dpr, height: view.height * dpr }
      if (renderer) {
        resizeCanvas(gpuCanvas, w, h)
        renderer.draw(w, h, pixelView, yaw, zoom, time, points.length / 8, quality, assembly,
          Boolean(settings.assemble && !motion.matches))
      } else {
        resizeCanvas(flatCanvas, w, h)
        flatTree(flatCanvas.getContext('2d'), points, w, h, pixelView, yaw, zoom)
      }
      const crown = project({ x: 0, y: 1.27, z: 0 }, view, yaw, zoom)
      topStar.style.transform = `translate(${crown.x}px, ${crown.y}px)`
      topStar.style.opacity = renderer && assembly < 1
        ? Math.max(0, (assembly - .72) / .28)
        : ''
      root.classList.toggle('scene-gathering', assembly < .8)
      for (const spot of spots.children) {
        const pos = project(stars[Number(spot.dataset.star)], view, yaw, zoom)
        spot.style.transform = `translate(${pos.x}px, ${pos.y}px)`
        spot.style.zIndex = Math.round((pos.depth + 2) * 100)
        spot.classList.toggle('distant', pos.depth < -0.13)
      }
      root.classList.add('ready')
      dirty = false
    }
    if (transition || assembling || rotating || (active && settings.glow)) schedule()
    else last = 0
  }

  function schedule() {
    if (!frame) frame = requestAnimationFrame(draw)
  }

  function refresh() {
    dirty = true
    schedule()
  }

  function marks() {
    spots.replaceChildren()
    const ids = settings.explore?.keys() ??
      (settings.pick ? stars.map((_, i) => i) : config.star === null ? [] : [config.star])
    for (const id of ids) {
      const story = settings.explore?.get(id)
      const button = story || settings.pick || settings.open
      const spot = document.createElement(button ? 'button' : 'span')
      spot.dataset.star = id
      spot.className = 'scene-spot'
      spot.classList.toggle('selected', id === config.star)
      spot.classList.toggle('invitation', !!settings.open)
      spot.classList.toggle('story-star', !!story)
      if (button) {
        spot.type = 'button'
        spot.setAttribute('aria-label', story?.label ?? (settings.open ? '拆开来信' : stars[id].name))
        if (settings.pick) spot.setAttribute('aria-pressed', id === config.star)
        if (story) spot.setAttribute('aria-haspopup', 'dialog')
        spot.addEventListener('click', story?.open ?? (() => settings.pick ? settings.pick(id) : settings.open()))
      } else {
        spot.setAttribute('aria-hidden', 'true')
      }
      spot.append(document.createElement('i'))
      spots.append(spot)
    }
  }

  function clearEffects() {
    root.classList.remove('bright-lights')
    topLight.setAttribute('aria-pressed', 'false')
    snowLayer?.remove()
    snowLayer = undefined
  }

  let gpuAttempted = false
  function beginGpu() {
    if (gpuAttempted || !settings.visible) return
    gpuAttempted = true
    try { renderer = webgl(gpuCanvas) } catch { renderer = null }
    if (renderer) {
      renderer.update(points)
      root.classList.add('accelerated')
      root.classList.remove('static-tree')
    } else root.classList.add('static-tree')
    refresh()
  }

  root.addEventListener('pointerdown', event => {
    if (!settings.rotate || event.button !== 0 || event.target.closest('button')) return
    drag = { id: event.pointerId, x: event.clientX, yaw }
    root.setPointerCapture(event.pointerId)
  })
  root.addEventListener('pointermove', event => {
    if (drag?.id !== event.pointerId) return
    yaw = drag.yaw + (event.clientX - drag.x) * 0.01
    refresh()
  })
  function endDrag(event) {
    if (drag?.id === event.pointerId) {
      drag = null
      refresh()
    }
  }
  root.addEventListener('pointerup', endDrag)
  root.addEventListener('pointercancel', endDrag)
  root.addEventListener('lostpointercapture', endDrag)
  root.addEventListener('keydown', event => {
    if (!settings.auto || !settings.rotate || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return
    event.preventDefault()
    yaw += (event.key === 'ArrowLeft' ? -1 : 1) * Math.PI / 12
    refresh()
  })
  gpuCanvas.addEventListener('webglcontextlost', event => {
    event.preventDefault()
    renderer = null
    root.classList.remove('accelerated')
    root.classList.add('static-tree')
    refresh()
  })
  gpuCanvas.addEventListener('webglcontextrestored', () => {
    gpuAttempted = false
    beginGpu()
  })
  new ResizeObserver(refresh).observe(root)
  document.addEventListener('visibilitychange', () => {
    last = 0
    refresh()
  })
  motion.addEventListener('change', refresh)

  return {
    show(next, options = {}) {
      const generate = sceneTrees[next.version]
      if (typeof generate !== 'function' || next.palette !== 0) throw new Error('不支持的树景版本')
      const nextShowcase = next.version === 2 && Boolean(options.assemble)
      if (!points || config.seed !== next.seed || config.version !== next.version || showcase !== nextShowcase) {
        points = generate(next.seed, nextShowcase)
        renderer?.update(points)
      }
      showcase = nextShowcase
      config = next
      settings = { ...options, visible: true }
      clearEffects()
      topLight.hidden = !options.light
      topStar.setAttribute('aria-hidden', String(!options.light))
      assembly = options.assemble && !motion.matches ? 0 : 1
      root.classList.toggle('scene-gathering', assembly < .8)
      if (options.assemble) time = 0
      if (!options.keep) {
        yaw = next.star === null || options.pick ? DEFAULT_YAW : Math.atan2(stars[next.star].x, stars[next.star].z) - 0.48
        zoom = 1
        transition = null
        stopped = false
      }
      if (options.rotate) {
        zoom = 1
        transition = null
      }
      root.classList.toggle('can-rotate', !!options.rotate)
      root.classList.toggle('festive-scene', next.version === 2)
      if (options.auto && options.rotate) {
        root.tabIndex = 0
        root.setAttribute('role', 'group')
        root.setAttribute('aria-label', '使用左右方向键转动圣诞树')
      } else {
        root.removeAttribute('tabindex')
        root.removeAttribute('role')
        root.removeAttribute('aria-label')
      }
      marks()
      refresh()
      requestAnimationFrame(() => requestAnimationFrame(beginGpu))
    },

    hide() {
      settings = {}
      transition = null
      clearEffects()
    },

    toggleLights() {
      const lit = root.classList.toggle('bright-lights')
      topLight.setAttribute('aria-pressed', String(lit))
      return lit
    },

    snowfall() {
      snowLayer?.remove()
      const layer = document.createElement('div')
      layer.className = 'scene-snowfall'
      const random = randomSource(config.seed ^ Math.floor(performance.now()))
      for (let i = 0; i < 36; i++) {
        const flake = document.createElement('i')
        flake.style.left = `${Math.round(random() * 100)}%`
        flake.style.top = `${Math.round(random() * 95)}%`
        flake.style.width = `${1.5 + random() * 3}px`
        layer.append(flake)
      }
      layer.addEventListener('animationend', () => {
        layer.remove()
        if (snowLayer === layer) snowLayer = undefined
      }, { once: true })
      snowLayer = layer
      frameBounds.append(layer)
    },

    pause() {
      stopped = !stopped
      refresh()
      return stopped
    },

    choose(id) {
      config = { ...config, star: id }
      for (const spot of spots.children) {
        const selected = Number(spot.dataset.star) === id
        spot.classList.toggle('selected', selected)
        spot.setAttribute('aria-pressed', selected)
      }
      refresh()
    },

    focus(id) {
      const spot = stars[id]
      const delta = Math.atan2(spot.x, spot.z) - yaw
      transition = { yaw, delta: Math.atan2(Math.sin(delta), Math.cos(delta)), zoom, start: performance.now() }
      refresh()
    },

    turn(change) {
      yaw += change
      refresh()
    },

    picture(ctx, width, height) {
      const view = { x: 0, y: 0, width, height }
      const backdrop = ctx.createRadialGradient(width * .52, height * .58, 0, width * .53, height * .58, width * .68)
      const theme = getComputedStyle(root)
      backdrop.addColorStop(0, theme.getPropertyValue('--scene-light').trim())
      backdrop.addColorStop(.65, theme.getPropertyValue('--scene-mid').trim())
      backdrop.addColorStop(1, theme.getPropertyValue('--scene-shadow').trim())
      ctx.fillStyle = backdrop
      ctx.fillRect(0, 0, width, height)

      if (renderer) {
        resizeCanvas(gpuCanvas, width, height)
        renderer.draw(width, height, view, yaw, zoom, time, points.length / 8, quality, 1)
        ctx.drawImage(gpuCanvas, 0, 0)
        refresh()
      } else {
        const layer = document.createElement('canvas')
        layer.width = width
        layer.height = height
        flatTree(layer.getContext('2d'), points, width, height, view, yaw, zoom)
        ctx.drawImage(layer, 0, 0)
      }
      const crown = project({ x: 0, y: 1.27, z: 0 }, view, yaw, zoom)
      paintStar(ctx, crown, 15 * height / HEIGHT, '#ffe0a1')
      if (config.star !== null) {
        const position = project(stars[config.star], view, yaw, zoom)
        paintStar(ctx, position, 15 * height / HEIGHT, '#ffcc76')
      }
    },
  }
}
