/**
 * Normative 9 shader material specifications (`star-field`, `radial-map`, `trail`, `pivot-glow`,
 * `grain`, `sheen`, `gradient-field`, `dot-grid`, `pulse`) combining GLSL ES 3.00 fragment shaders
 * and Canvas2D fallback painters. All colours derive strictly from theme token uniforms.
 */
import type { IMaterialSpec, IMaterialTokenPalette } from './material-runtime.ts'

/** Shared GLSL header declaring standard resolution, time, theme token, and parameter uniforms. */
const GLSL_HEADER = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 outColor;
uniform vec2 u_resolution;
uniform float u_time;
uniform vec4 u_bg;
uniform vec4 u_surface;
uniform vec4 u_line;
uniform vec4 u_lineSoft;
uniform vec4 u_text;
uniform vec4 u_accent;
uniform vec4 u_indigo;
uniform vec4 u_params;
`

/** Extracts a finite numeric prop or falls back to `fallback`. */
function num(params: Readonly<Record<string, unknown>>, key: string, fallback: number): number {
  const value = params[key]
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

/** 1. `graphics:star-field`: sparse twinkling star/point field with density, depth, and twinkle. */
export const STAR_FIELD_SPEC: IMaterialSpec = {
  id: 'star-field',
  animated: true,
  uniforms: (p) => [num(p, 'density', 24), num(p, 'depth', 0.6), num(p, 'twinkle', 0.5), 0],
  fragment: `${GLSL_HEADER}
float hash21(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}
void main() {
  float cols = max(8.0, u_params.x);
  vec2 gv = fract(v_uv * cols) - 0.5;
  vec2 id = floor(v_uv * cols);
  float n = hash21(id);
  float mask = step(0.84, n);
  vec2 offset = vec2(fract(n * 31.7) - 0.5, fract(n * 73.1) - 0.5) * 0.6;
  float d = length(gv - offset);
  float tw = 0.55 + 0.45 * sin(u_time * (1.2 + u_params.z * 2.0) + n * 40.0);
  float glow = smoothstep(0.18, 0.02, d) * mask * tw * (0.4 + 0.6 * u_params.y);
  vec3 col = mix(u_text.rgb, u_accent.rgb, step(0.95, n));
  outColor = vec4(col, glow * 0.7);
}`,
  draw2d: (ctx, w, h, t, pal, p) => {
    const count = Math.min(180, Math.max(12, Math.round(num(p, 'density', 24) * 3)))
    const tw = num(p, 'twinkle', 0.5)
    for (let i = 0; i < count; i += 1) {
      const fx = ((i * 73.13) % 100) / 100
      const fy = ((i * 41.79) % 100) / 100
      const alpha = 0.2 + 0.45 * (0.5 + 0.5 * Math.sin(t * (1 + tw * 2) + i))
      ctx.globalAlpha = alpha
      ctx.fillStyle = i % 7 === 0 ? pal.accentCss : pal.textCss
      ctx.beginPath()
      ctx.arc(fx * w, fy * h, i % 5 === 0 ? 1.8 : 1.1, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalAlpha = 1
  }
}

/** 2. `graphics:radial-map`: concentric rings around a pivot with optional dimmed mode. */
export const RADIAL_MAP_SPEC: IMaterialSpec = {
  id: 'radial-map',
  animated: false,
  uniforms: (p) => [num(p, 'rings', 4), p.dimmed === true ? 0.35 : 0.85, num(p, 'nodes', 8), 0],
  fragment: `${GLSL_HEADER}
void main() {
  vec2 aspect = vec2(u_resolution.x / max(1.0, u_resolution.y), 1.0);
  vec2 d = (v_uv - vec2(0.5, 0.52)) * aspect;
  float r = length(d);
  float rings = max(2.0, u_params.x);
  float stepR = 0.42 / rings;
  float ringDist = abs(fract(r / stepR + 0.5) - 0.5) * stepR;
  float ringLine = smoothstep(0.004, 0.001, ringDist) * step(r, 0.44) * step(0.04, r);
  float pivot = smoothstep(0.022, 0.01, r);
  float halo = smoothstep(0.07, 0.02, r) * 0.25;
  vec3 col = mix(u_line.rgb, u_accent.rgb, clamp(pivot + halo, 0.0, 1.0));
  float alpha = max(ringLine * 0.75, pivot + halo) * u_params.y;
  outColor = vec4(col, alpha);
}`,
  draw2d: (ctx, w, h, _t, pal, p) => {
    const cx = w * 0.5
    const cy = h * 0.52
    const maxR = Math.min(w, h) * 0.42
    const rings = Math.max(2, Math.round(num(p, 'rings', 4)))
    ctx.globalAlpha = p.dimmed === true ? 0.35 : 0.85
    ctx.strokeStyle = pal.lineSoftCss
    ctx.lineWidth = 1
    for (let i = 1; i <= rings; i += 1) {
      ctx.beginPath()
      ctx.arc(cx, cy, (maxR * i) / rings, 0, Math.PI * 2)
      ctx.stroke()
    }
    ctx.fillStyle = pal.accentCss
    ctx.beginPath()
    ctx.arc(cx, cy, 4.5, 0, Math.PI * 2)
    ctx.fill()
    ctx.globalAlpha = 1
  }
}

/** 3. `graphics:trail`: lit path along pivot trajectory with moving Agent and Human heads. */
export const TRAIL_SPEC: IMaterialSpec = {
  id: 'trail',
  animated: true,
  uniforms: (p) => [num(p, 'speed', 0.22), p.showHuman === false ? 0 : 1, 0, 0],
  fragment: `${GLSL_HEADER}
float segDist(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / max(0.0001, dot(ba, ba)), 0.0, 1.0);
  return length(pa - ba * h);
}
void main() {
  vec2 p0 = vec2(0.50, 0.52);
  vec2 p1 = vec2(0.62, 0.44);
  vec2 p2 = vec2(0.75, 0.34);
  float dPath = min(segDist(v_uv, p0, p1), segDist(v_uv, p1, p2));
  float line = smoothstep(0.005, 0.001, dPath) * 0.85;
  float tA = fract(u_time * u_params.x);
  vec2 agentPos = tA < 0.5 ? mix(p0, p1, tA * 2.0) : mix(p1, p2, (tA - 0.5) * 2.0);
  float agentHead = smoothstep(0.018, 0.006, length(v_uv - agentPos));
  float tH = fract(u_time * u_params.x * 0.72 + 0.35);
  vec2 humanPos = tH < 0.5 ? mix(p0, vec2(0.36, 0.60), tH * 2.0) : mix(vec2(0.36, 0.60), vec2(0.24, 0.72), (tH - 0.5) * 2.0);
  float humanHead = smoothstep(0.016, 0.005, length(v_uv - humanPos)) * u_params.y;
  vec3 col = u_accent.rgb * max(line, agentHead) + u_indigo.rgb * humanHead;
  float alpha = clamp(max(max(line, agentHead), humanHead), 0.0, 1.0);
  outColor = vec4(col, alpha);
}`,
  draw2d: (ctx, w, h, t, pal, p) => {
    const speed = num(p, 'speed', 0.22)
    const p0x = w * 0.5
    const p0y = h * 0.52
    const p1x = w * 0.62
    const p1y = h * 0.44
    const p2x = w * 0.75
    const p2y = h * 0.34
    ctx.strokeStyle = pal.accentCss
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.moveTo(p0x, p0y)
    ctx.lineTo(p1x, p1y)
    ctx.lineTo(p2x, p2y)
    ctx.stroke()
    const phase = (t * speed) % 1
    const ax = phase < 0.5 ? p0x + (p1x - p0x) * phase * 2 : p1x + (p2x - p1x) * (phase - 0.5) * 2
    const ay = phase < 0.5 ? p0y + (p1y - p0y) * phase * 2 : p1y + (p2y - p1y) * (phase - 0.5) * 2
    ctx.fillStyle = pal.accentCss
    ctx.beginPath()
    ctx.arc(ax, ay, 4.5, 0, Math.PI * 2)
    ctx.fill()
    if (p.showHuman !== false) {
      const hp = (t * speed * 0.72 + 0.35) % 1
      const hx = w * (0.5 - 0.26 * hp)
      const hy = h * (0.52 + 0.2 * hp)
      ctx.fillStyle = pal.indigoCss
      ctx.beginPath()
      ctx.arc(hx, hy, 4, 0, Math.PI * 2)
      ctx.fill()
    }
  }
}

/** 4. `graphics:pivot-glow`: soft radial light behind a focal element. */
export const PIVOT_GLOW_SPEC: IMaterialSpec = {
  id: 'pivot-glow',
  animated: false,
  uniforms: (p) => [
    num(p, 'x', 0.5),
    num(p, 'y', 0.5),
    num(p, 'radius', 0.45),
    num(p, 'intensity', 0.22)
  ],
  fragment: `${GLSL_HEADER}
void main() {
  float d = length(v_uv - vec2(u_params.x, u_params.y));
  float g = smoothstep(max(0.05, u_params.z), 0.0, d);
  outColor = vec4(u_accent.rgb, g * g * u_params.w);
}`,
  draw2d: (ctx, w, h, _t, pal, p) => {
    const cx = w * num(p, 'x', 0.5)
    const cy = h * num(p, 'y', 0.5)
    const r = Math.max(16, Math.min(w, h) * num(p, 'radius', 0.45))
    const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, r)
    grad.addColorStop(0, pal.accentCss)
    grad.addColorStop(1, 'transparent')
    ctx.globalAlpha = num(p, 'intensity', 0.22)
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, w, h)
    ctx.globalAlpha = 1
  }
}

/** 5. `graphics:grain`: subtle film-grain / noise surface overlay. */
export const GRAIN_SPEC: IMaterialSpec = {
  id: 'grain',
  animated: false,
  uniforms: (p) => [num(p, 'opacity', 0.06), num(p, 'scale', 1.0), 0, 0],
  fragment: `${GLSL_HEADER}
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
void main() {
  float n = hash12(floor(gl_FragCoord.xy / max(0.5, u_params.y)));
  outColor = vec4(u_text.rgb, n * u_params.x);
}`,
  draw2d: (ctx, w, h, _t, pal, p) => {
    ctx.globalAlpha = num(p, 'opacity', 0.06)
    ctx.fillStyle = pal.textCss
    const step = Math.max(4, Math.round(num(p, 'scale', 1) * 6))
    for (let y = 0; y < h; y += step) {
      for (let x = 0; x < w; x += step) {
        if ((x * 13 + y * 29) % 7 === 0) ctx.fillRect(x, y, 1, 1)
      }
    }
    ctx.globalAlpha = 1
  }
}

/** Compile-time wrap tile offsets ensuring tilted Canvas2D sheen sweeps cover every corner. */
const SHEEN_WRAP_OFFSETS = [-1, 0, 1, 2] as const

/** Formats a normalized RGBA token tuple with `alpha` so Canvas2D fades without black fringing. */
function rgbaTokenCss(color: readonly [number, number, number, number], alpha: number): string {
  return `rgba(${Math.round(color[0] * 255)}, ${Math.round(color[1] * 255)}, ${Math.round(color[2] * 255)}, ${alpha})`
}

/** Draws a periodic diagonal sheen sweep in Canvas2D matching `SHEEN_SPEC`'s WebGL2 shader. */
function drawSheenCanvas2d(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
  pal: IMaterialTokenPalette,
  p: Readonly<Record<string, unknown>>
): void {
  /** Clamped diagonal slope matching the WebGL2 projection (`v_uv.x + (v_uv.y - 0.5) * slant`). */
  const slant = Math.max(-1.5, Math.min(1.5, num(p, 'angle', 0.45)))
  /** Continuous sweep phase centered at `0.5` on frame zero with zero off-screen dead zone. */
  const phase = (((t * 0.28 + 0.5) % 1) + 1) % 1
  /** Opacity multiplier keeping inactive surfaces subtle while highlighting hovered/active cards. */
  const activeWeight = p.active === true ? 1 : 0.25
  /** Clamped peak sheen alpha preserving readability when layered over cards and buttons. */
  const baseAlpha = Math.max(0, Math.min(0.92, num(p, 'intensity', 0.18) * activeWeight))
  if (baseAlpha <= 0 || w <= 0 || h <= 0) return

  /** Relative luminance of `--bg` keeping specular highlights vivid on both dark and light themes. */
  const bgLuma = pal.bg[0] * 0.2126 + pal.bg[1] * 0.7152 + pal.bg[2] * 0.0722
  /** Transparent-edge accent CSS colour preventing grey fringing on light themes. */
  const accentFade = rgbaTokenCss(pal.accent, 0)
  /** Solid accent CSS colour matching the resolved theme token. */
  const accentSolid = rgbaTokenCss(pal.accent, 1)
  /** Normalized RGB token tuple used for the crisp primary specular core streak. */
  const coreTuple = bgLuma < 0.5 ? pal.text : pal.accent
  /** Transparent-edge core CSS colour matching `coreTuple`. */
  const coreFade = rgbaTokenCss(coreTuple, 0)
  /** Solid core CSS colour matching `coreTuple`. */
  const coreSolid = rgbaTokenCss(coreTuple, 1)
  /** Horizontal shear per vertical pixel aligning top-left-to-bottom-right slant with WebGL2. */
  const shearX = (slant * w) / Math.max(1, h)
  /** Horizontal anchor shift keeping the diagonal centered at vertical midpoint. */
  const shiftX = -0.5 * slant * w
  /** Half-width of the soft satin halo band in CSS pixels. */
  const haloHalf = w * 0.24
  /** Half-width of the crisp primary specular core in CSS pixels. */
  const coreHalf = w * 0.065
  /** Half-width of the trailing companion specular reflection line in CSS pixels. */
  const trailHalf = w * 0.045
  /** Horizontal trailing distance of the companion specular line in CSS pixels. */
  const trailLag = w * 0.13

  ctx.save()
  ctx.transform(1, 0, shearX, 1, shiftX, 0)
  // Fixed 4-element compile-time constant (`SHEEN_WRAP_OFFSETS`) covers every slant in `[-1.5, 1.5]`.
  for (const offset of SHEEN_WRAP_OFFSETS) {
    const cx = (phase + offset) * w
    const haloGrad = ctx.createLinearGradient(cx - haloHalf, 0, cx + haloHalf, 0)
    haloGrad.addColorStop(0, accentFade)
    haloGrad.addColorStop(0.5, accentSolid)
    haloGrad.addColorStop(1, accentFade)
    ctx.globalAlpha = baseAlpha * 0.55
    ctx.fillStyle = haloGrad
    ctx.fillRect(cx - haloHalf, 0, haloHalf * 2, h)

    const coreGrad = ctx.createLinearGradient(cx - coreHalf, 0, cx + coreHalf, 0)
    coreGrad.addColorStop(0, coreFade)
    coreGrad.addColorStop(0.5, coreSolid)
    coreGrad.addColorStop(1, coreFade)
    ctx.globalAlpha = baseAlpha * 0.72
    ctx.fillStyle = coreGrad
    ctx.fillRect(cx - coreHalf, 0, coreHalf * 2, h)

    const trailCx = cx - trailLag
    const trailGrad = ctx.createLinearGradient(trailCx - trailHalf, 0, trailCx + trailHalf, 0)
    trailGrad.addColorStop(0, accentFade)
    trailGrad.addColorStop(0.5, accentSolid)
    trailGrad.addColorStop(1, accentFade)
    ctx.globalAlpha = baseAlpha * 0.28
    ctx.fillStyle = trailGrad
    ctx.fillRect(trailCx - trailHalf, 0, trailHalf * 2, h)
  }
  ctx.restore()
  ctx.globalAlpha = 1
}

/** 6. `graphics:sheen`: purposeful hover/focus light sweep for cards and buttons. */
export const SHEEN_SPEC: IMaterialSpec = {
  id: 'sheen',
  animated: true,
  uniforms: (p) => [p.active === true ? 1 : 0, num(p, 'intensity', 0.18), num(p, 'angle', 0.45), 0],
  fragment: `${GLSL_HEADER}
void main() {
  float slant = clamp(u_params.z, -1.5, 1.5);
  float coord = v_uv.x + (v_uv.y - 0.5) * slant;
  float phase = fract(u_time * 0.28 + 0.5);
  float dist = abs(fract(coord - phase + 0.5) - 0.5);
  float trailDist = abs(fract(coord - phase + 0.13 + 0.5) - 0.5);
  float halo = 1.0 - smoothstep(0.0, 0.24, dist);
  float core = 1.0 - smoothstep(0.0, 0.065, dist);
  float trail = 1.0 - smoothstep(0.0, 0.045, trailDist);
  float band = clamp(halo * 0.55 + core * 0.65 + trail * 0.25, 0.0, 1.0);
  float activeWeight = max(0.25, u_params.x);
  float bgLuma = dot(u_bg.rgb, vec3(0.2126, 0.7152, 0.0722));
  float isDark = step(bgLuma, 0.5);
  vec3 coreCol = mix(u_accent.rgb, u_text.rgb, isDark * 0.65);
  vec3 col = mix(u_accent.rgb, coreCol, core);
  float alpha = clamp(band * u_params.y * activeWeight, 0.0, 0.92);
  outColor = vec4(col, alpha);
}`,
  draw2d: drawSheenCanvas2d
}

/** 7. `graphics:gradient-field`: slow token-coloured ambient gradient mesh for large surfaces. */
export const GRADIENT_FIELD_SPEC: IMaterialSpec = {
  id: 'gradient-field',
  animated: true,
  uniforms: (p) => [num(p, 'speed', 0.15), num(p, 'intensity', 0.22), 0, 0],
  fragment: `${GLSL_HEADER}
void main() {
  float t = u_time * u_params.x;
  vec2 c1 = vec2(0.32 + 0.08 * sin(t), 0.38 + 0.06 * cos(t * 0.8));
  vec2 c2 = vec2(0.72 + 0.07 * cos(t * 0.9), 0.64 + 0.07 * sin(t * 0.7));
  float g1 = smoothstep(0.65, 0.0, length(v_uv - c1));
  float g2 = smoothstep(0.65, 0.0, length(v_uv - c2));
  vec3 col = mix(u_bg.rgb, u_accent.rgb, g1 * u_params.y);
  col = mix(col, u_indigo.rgb, g2 * u_params.y);
  outColor = vec4(col, 1.0);
}`,
  draw2d: (ctx, w, h, _t, pal, p) => {
    ctx.fillStyle = pal.bgCss
    ctx.fillRect(0, 0, w, h)
    const g1 = ctx.createRadialGradient(
      w * 0.32,
      h * 0.38,
      0,
      w * 0.32,
      h * 0.38,
      Math.max(w, h) * 0.5
    )
    g1.addColorStop(0, pal.accentCss)
    g1.addColorStop(1, 'transparent')
    ctx.globalAlpha = num(p, 'intensity', 0.22)
    ctx.fillStyle = g1
    ctx.fillRect(0, 0, w, h)
    ctx.globalAlpha = 1
  }
}

/** 8. `graphics:dot-grid`: editor canvas dot grid matching `snapStep`. */
export const DOT_GRID_SPEC: IMaterialSpec = {
  id: 'dot-grid',
  animated: false,
  uniforms: (p) => [
    Math.max(4, num(p, 'snapStep', 8)),
    Math.max(0.5, num(p, 'dotRadius', 1.1)),
    0,
    0
  ],
  fragment: `${GLSL_HEADER}
void main() {
  float stepPx = max(4.0, u_params.x);
  vec2 cell = mod(gl_FragCoord.xy, stepPx) - stepPx * 0.5;
  float d = length(cell);
  float dotMask = smoothstep(u_params.y + 0.6, u_params.y - 0.3, d);
  outColor = vec4(u_lineSoft.rgb, dotMask * 0.9);
}`,
  draw2d: (ctx, w, h, _t, pal, p) => {
    const step = Math.max(4, Math.round(num(p, 'snapStep', 8)))
    const r = Math.max(0.6, num(p, 'dotRadius', 1.1))
    ctx.fillStyle = pal.lineSoftCss
    for (let y = step * 0.5; y < h; y += step) {
      for (let x = step * 0.5; x < w; x += step) {
        ctx.beginPath()
        ctx.arc(x, y, r, 0, Math.PI * 2)
        ctx.fill()
      }
    }
  }
}

/** 9. `graphics:pulse`: one-shot expanding ring pulse for "changed here" highlights. */
export const PULSE_SPEC: IMaterialSpec = {
  id: 'pulse',
  animated: false,
  uniforms: (p) => [
    num(p, 'x', 0.5),
    num(p, 'y', 0.5),
    Math.max(100, num(p, 'durationMs', 700)) / 1000,
    0
  ],
  fragment: `${GLSL_HEADER}
void main() {
  float prog = clamp(u_time / max(0.1, u_params.z), 0.0, 1.0);
  float d = length(v_uv - vec2(u_params.x, u_params.y));
  float radius = 0.05 + prog * 0.38;
  float ring = smoothstep(0.015, 0.002, abs(d - radius));
  float fade = 1.0 - prog * 0.85;
  outColor = vec4(u_accent.rgb, ring * fade);
}`,
  draw2d: (ctx, w, h, t, pal, p) => {
    const dur = Math.max(0.1, num(p, 'durationMs', 700) / 1000)
    const prog = Math.min(1, t / dur)
    const cx = w * num(p, 'x', 0.5)
    const cy = h * num(p, 'y', 0.5)
    const r = Math.min(w, h) * (0.05 + prog * 0.38)
    ctx.globalAlpha = 1 - prog * 0.85
    ctx.strokeStyle = pal.accentCss
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.arc(cx, cy, r, 0, Math.PI * 2)
    ctx.stroke()
    ctx.globalAlpha = 1
  }
}
