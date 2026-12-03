/**
 * Extended GPU shader material specifications (`shimmer`, `transition`, `vignette`,
 * `backdrop-blur`, `ripple`, `focus-glow`, `chart-glow`, `noise-field`). Every material combines a
 * GLSL ES 3.00 fragment shader with a Canvas2D fallback painter and reads all colours from live CSS
 * theme token uniforms.
 */
import type { IMaterialSpec } from './material-runtime.ts'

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

/** 1. `graphics:shimmer`: GPU loading skeleton sheen replacing CSS shimmer. */
export const SHIMMER_SPEC: IMaterialSpec = {
  id: 'shimmer',
  animated: true,
  uniforms: (p) => [num(p, 'speed', 0.85), num(p, 'intensity', 0.24), num(p, 'angle', 0.25), 0],
  fragment: `${GLSL_HEADER}
void main() {
  float sweep = fract(u_time * u_params.x + 0.48) * 1.8 - 0.4;
  float band = smoothstep(0.26, 0.0, abs(v_uv.x + v_uv.y * u_params.z - sweep));
  vec3 col = mix(u_surface.rgb, u_text.rgb, band * u_params.y);
  outColor = vec4(col, 0.65 + band * 0.25);
}`,
  draw2d: (ctx, w, h, t, pal, p) => {
    const pos = (((t * num(p, 'speed', 0.85) + 0.48) % 1) * 1.6 - 0.3) * w
    ctx.fillStyle = pal.surfaceCss
    ctx.fillRect(0, 0, w, h)
    const grad = ctx.createLinearGradient(pos - 64, 0, pos + 64, h)
    grad.addColorStop(0, 'transparent')
    grad.addColorStop(0.5, pal.textCss)
    grad.addColorStop(1, 'transparent')
    ctx.globalAlpha = num(p, 'intensity', 0.24)
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, w, h)
    ctx.globalAlpha = 1
  }
}

/**
 * 2. `graphics:transition`: one-shot route/panel dissolve or light slide (< 200ms), with looping
 *    preview when `animate: true`.
 */
export const TRANSITION_SPEC: IMaterialSpec = {
  id: 'transition',
  animated: true,
  uniforms: (p) => [
    Math.min(190, Math.max(60, num(p, 'durationMs', 160))) / 1000,
    p.mode === 'slide' ? 1 : 0,
    num(p, 'intensity', 0.22),
    p.animate === true ? 1 : 0
  ],
  fragment: `${GLSL_HEADER}
void main() {
  if (u_params.w > 0.5) {
    float prog = fract(u_time * 0.55 + 0.35);
    float side = smoothstep(prog - 0.02, prog + 0.02, v_uv.x);
    vec3 incoming = mix(u_bg.rgb, u_surface.rgb, 0.78);
    vec3 outgoing = u_bg.rgb * 0.78;
    float beam = smoothstep(0.14, 0.0, abs(v_uv.x - prog));
    float hairline = smoothstep(0.012, 0.0, abs(v_uv.x - prog));
    vec3 col = mix(incoming, outgoing, side);
    col = mix(col, u_accent.rgb, beam * 0.45 * clamp(u_params.z, 0.25, 1.0) + hairline * 0.75);
    outColor = vec4(col, 0.96);
    return;
  }
  float prog = clamp(u_time / max(0.06, u_params.x), 0.0, 1.0);
  float edge = u_params.y > 0.5
    ? smoothstep(0.24, 0.0, abs(v_uv.x - prog))
    : (1.0 - prog);
  vec3 col = mix(u_bg.rgb, u_accent.rgb, edge * 0.5);
  outColor = vec4(col, edge * (1.0 - prog) * u_params.z);
}`,
  draw2d: (ctx, w, h, t, pal, p) => {
    if (p.animate === true) {
      const prog = (t * 0.55 + 0.35) % 1
      const splitX = prog * w
      ctx.fillStyle = pal.surfaceCss
      ctx.fillRect(0, 0, splitX, h)
      ctx.fillStyle = pal.bgCss
      ctx.fillRect(splitX, 0, w - splitX, h)
      const beamW = Math.max(28, w * 0.16)
      const grad = ctx.createLinearGradient(splitX - beamW, 0, splitX + beamW, 0)
      grad.addColorStop(0, 'transparent')
      grad.addColorStop(0.5, pal.accentCss)
      grad.addColorStop(1, 'transparent')
      ctx.globalAlpha = 0.65
      ctx.fillStyle = grad
      ctx.fillRect(splitX - beamW, 0, beamW * 2, h)
      ctx.globalAlpha = 0.95
      ctx.fillStyle = pal.accentCss
      ctx.fillRect(splitX - 1, 0, 2, h)
      ctx.globalAlpha = 1
      return
    }
    const dur = Math.min(190, Math.max(60, num(p, 'durationMs', 160))) / 1000
    const prog = Math.min(1, t / dur)
    ctx.globalAlpha = (1 - prog) * num(p, 'intensity', 0.22)
    ctx.fillStyle = pal.accentCss
    if (p.mode === 'slide') {
      ctx.fillRect(prog * w - 24, 0, 48, h)
    } else {
      ctx.fillRect(0, 0, w, h)
    }
    ctx.globalAlpha = 1
  }
}

/** 3. `graphics:vignette`: dialog and popover soft edge darkening backdrop. */
export const VIGNETTE_SPEC: IMaterialSpec = {
  id: 'vignette',
  animated: false,
  uniforms: (p) => [num(p, 'strength', 0.52), num(p, 'radius', 0.55), 0, 0],
  fragment: `${GLSL_HEADER}
void main() {
  float d = length((v_uv - 0.5) * vec2(1.15, 1.0));
  float vig = smoothstep(max(0.1, u_params.y * 0.5), 0.92, d);
  outColor = vec4(u_bg.rgb * 0.35, clamp(vig * u_params.x + 0.16, 0.0, 0.85));
}`,
  draw2d: (ctx, w, h, _t, pal, p) => {
    const grad = ctx.createRadialGradient(
      w * 0.5,
      h * 0.5,
      Math.min(w, h) * 0.2,
      w * 0.5,
      h * 0.5,
      Math.max(w, h) * 0.72
    )
    grad.addColorStop(0, 'transparent')
    grad.addColorStop(1, pal.bgCss)
    ctx.globalAlpha = num(p, 'strength', 0.52)
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, w, h)
    ctx.globalAlpha = 1
  }
}

/** 4. `graphics:backdrop-blur`: dialog and popover frosted surface tint backdrop. */
export const BACKDROP_BLUR_SPEC: IMaterialSpec = {
  id: 'backdrop-blur',
  animated: false,
  uniforms: (p) => [num(p, 'strength', 0.42), num(p, 'tint', 0.14), 0, 0],
  fragment: `${GLSL_HEADER}
void main() {
  float grain = fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.9898, 78.233))) * 43758.5453);
  vec3 col = mix(u_bg.rgb, u_surface.rgb, u_params.y + grain * 0.03);
  outColor = vec4(col, clamp(u_params.x, 0.08, 0.85));
}`,
  draw2d: (ctx, w, h, _t, pal, p) => {
    ctx.globalAlpha = num(p, 'strength', 0.42)
    ctx.fillStyle = pal.surfaceCss
    ctx.fillRect(0, 0, w, h)
    ctx.globalAlpha = 1
  }
}

/** 5. `graphics:ripple`: subtle one-shot primary-action press feedback in token accent colour. */
export const RIPPLE_SPEC: IMaterialSpec = {
  id: 'ripple',
  animated: false,
  uniforms: (p) => [
    num(p, 'x', 0.5),
    num(p, 'y', 0.5),
    Math.max(120, num(p, 'durationMs', 360)) / 1000,
    num(p, 'intensity', 0.34)
  ],
  fragment: `${GLSL_HEADER}
void main() {
  float prog = clamp(u_time / max(0.12, u_params.z), 0.0, 1.0);
  float d = length(v_uv - vec2(u_params.x, u_params.y));
  float rad = 0.04 + prog * 0.55;
  float fill = smoothstep(rad, rad - 0.08, d);
  float ring = smoothstep(0.025, 0.004, abs(d - rad));
  float fade = (1.0 - prog) * u_params.w;
  outColor = vec4(u_accent.rgb, max(fill * 0.45, ring) * fade);
}`,
  draw2d: (ctx, w, h, t, pal, p) => {
    const dur = Math.max(0.12, num(p, 'durationMs', 360) / 1000)
    const prog = Math.min(1, t / dur)
    const cx = w * num(p, 'x', 0.5)
    const cy = h * num(p, 'y', 0.5)
    const r = Math.max(w, h) * (0.04 + prog * 0.55)
    ctx.globalAlpha = (1 - prog) * num(p, 'intensity', 0.34)
    ctx.strokeStyle = pal.accentCss
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.arc(cx, cy, r, 0, Math.PI * 2)
    ctx.stroke()
    ctx.globalAlpha = 1
  }
}

/** 6. `graphics:focus-glow`: GPU `--accent-glow` perimeter halo for large surfaces (map, canvas). */
export const FOCUS_GLOW_SPEC: IMaterialSpec = {
  id: 'focus-glow',
  animated: false,
  uniforms: (p) => [
    p.active === false ? 0 : 1,
    num(p, 'intensity', 0.45),
    num(p, 'spread', 0.06),
    0
  ],
  fragment: `${GLSL_HEADER}
void main() {
  float edge = min(min(v_uv.x, 1.0 - v_uv.x), min(v_uv.y, 1.0 - v_uv.y));
  float halo = smoothstep(max(0.01, u_params.z), 0.0, edge);
  outColor = vec4(u_accent.rgb, halo * u_params.y * u_params.x);
}`,
  draw2d: (ctx, w, h, _t, pal, p) => {
    if (p.active === false) return
    ctx.globalAlpha = num(p, 'intensity', 0.45)
    ctx.strokeStyle = pal.accentCss
    ctx.lineWidth = Math.max(2, Math.round(Math.min(w, h) * num(p, 'spread', 0.06)))
    ctx.strokeRect(1, 1, w - 2, h - 2)
    ctx.globalAlpha = 1
  }
}

/** 7. `graphics:chart-glow`: GPU series emphasis / highlight band for `part-plugin-chart`. */
export const CHART_GLOW_SPEC: IMaterialSpec = {
  id: 'chart-glow',
  animated: false,
  uniforms: (p) => [
    Math.max(0, num(p, 'activeIndex', 0)),
    Math.max(1, num(p, 'count', 6)),
    num(p, 'intensity', 0.24),
    0
  ],
  fragment: `${GLSL_HEADER}
void main() {
  float center = (u_params.x + 0.5) / max(1.0, u_params.y);
  float bandW = 0.65 / max(1.0, u_params.y);
  float glow = smoothstep(bandW, 0.0, abs(v_uv.x - center)) * (0.35 + 0.65 * v_uv.y);
  outColor = vec4(mix(u_indigo.rgb, u_accent.rgb, v_uv.y), glow * u_params.z);
}`,
  draw2d: (ctx, w, h, _t, pal, p) => {
    const count = Math.max(1, num(p, 'count', 6))
    const idx = Math.max(0, Math.min(count - 1, num(p, 'activeIndex', 0)))
    const bandW = w / count
    const cx = (idx + 0.5) * bandW
    const grad = ctx.createLinearGradient(cx, 0, cx, h)
    grad.addColorStop(0, pal.accentCss)
    grad.addColorStop(1, 'transparent')
    ctx.globalAlpha = num(p, 'intensity', 0.24)
    ctx.fillStyle = grad
    ctx.fillRect(cx - bandW * 0.5, 0, bandW, h)
    ctx.globalAlpha = 1
  }
}

/** 8. `graphics:noise-field`: animated low-frequency noise replacing ad-hoc gradient bands. */
export const NOISE_FIELD_SPEC: IMaterialSpec = {
  id: 'noise-field',
  animated: true,
  uniforms: (p) => [num(p, 'speed', 0.18), num(p, 'scale', 2.4), num(p, 'intensity', 0.16), 0],
  fragment: `${GLSL_HEADER}
float h2(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(h2(i), h2(i + vec2(1.0, 0.0)), u.x),
    mix(h2(i + vec2(0.0, 1.0)), h2(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}
void main() {
  float t = u_time * u_params.x;
  vec2 p = v_uv * max(0.5, u_params.y);
  float n = 0.65 * vnoise(p + vec2(t, t * 0.6)) + 0.35 * vnoise(p * 2.0 - vec2(t * 0.5, t));
  vec3 col = mix(u_indigo.rgb, u_accent.rgb, smoothstep(0.3, 0.8, n));
  outColor = vec4(col, n * u_params.z);
}`,
  draw2d: (ctx, w, h, t, pal, p) => {
    const cx = w * (0.5 + 0.08 * Math.sin(t * num(p, 'speed', 0.18)))
    const cy = h * (0.5 + 0.08 * Math.cos(t * num(p, 'speed', 0.18)))
    const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(w, h) * 0.6)
    grad.addColorStop(0, pal.indigoCss)
    grad.addColorStop(1, 'transparent')
    ctx.globalAlpha = num(p, 'intensity', 0.16)
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, w, h)
    ctx.globalAlpha = 1
  }
}
