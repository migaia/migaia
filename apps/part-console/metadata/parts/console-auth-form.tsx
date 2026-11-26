/**
 * Normative split sign-in / sign-up shell (`console-auth-form`) built on `TianshuAuthSplit` and
 * `TianshuAlert` from `@migaia/part-plugin-shadcn` with a live WebGL2 radial trajectory shader
 * (`GraphicsShader` from `@migaia/part-plugin-graphics`, automatic Canvas2D fallback): concentric
 * polar rings around the pivot, lit pointer path, and two calm moving markers (Agent & Human) that
 * pause when hidden and remain static under `prefers-reduced-motion: reduce`. Fits 100dvh with
 * zero page-level scroll.
 */
import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { GraphicsShader } from '@migaia/part-plugin-graphics'
import { TianshuAlert, TianshuAuthSplit } from '@migaia/part-plugin-shadcn'
import { tConsole } from '../messages/console.ts'

/** Props accepted by `ConsoleAuthForm`. */
type IConsoleAuthFormProps = {
  readonly title?: string
  readonly subtitle?: string
  readonly locale?: string
  readonly theme?: string
  readonly errorMessage?: string
  readonly onSubmit?: () => void
  readonly children?: ReactNode
} & IRootProps

/**
 * GLSL ES 3.00 fragment shader rendering the 天枢 radial trajectory around the pivot center with
 * concentric rings, radial spokes, lit amber pointer path, and two calm moving markers: Agent
 * (amber `--accent`) and Human (indigo/ivory) gliding smoothly along their trajectories.
 */
const TIANSHU_RADIAL_SHADER = `#version 300 es
precision highp float;
uniform float u_time;
uniform vec2 u_resolution;
uniform float u_speed;
uniform float u_mix;
out vec4 outColor;

float segDist(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a;
  vec2 ba = b - a;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 0.0001), 0.0, 1.0);
  return length(pa - ba * h);
}

void main() {
  vec2 res = max(u_resolution, vec2(1.0));
  float minDim = min(res.x, res.y);
  vec2 uv = (gl_FragCoord.xy - vec2(res.x * 0.5, res.y * 0.46)) / minDim;

  float isLight = step(0.5, u_mix);
  vec3 bgCol = mix(vec3(0.082, 0.092, 0.125), vec3(0.953, 0.958, 0.972), isLight);
  vec3 ringCol = mix(vec3(0.175, 0.192, 0.245), vec3(0.845, 0.858, 0.892), isLight);
  vec3 lineCol = mix(vec3(0.245, 0.265, 0.325), vec3(0.765, 0.785, 0.835), isLight);
  vec3 accentCol = mix(vec3(0.915, 0.775, 0.435), vec3(0.725, 0.510, 0.140), isLight);
  vec3 humanCol = mix(vec3(0.585, 0.625, 0.945), vec3(0.325, 0.365, 0.780), isLight);
  vec3 nodeCol = mix(vec3(0.550, 0.575, 0.640), vec3(0.470, 0.500, 0.565), isLight);

  vec3 col = bgCol;

  /* Single reference ambient radial glow around the pivot. */
  float r = length(uv);
  col = mix(col, accentCol, exp(-r * r * 7.5) * mix(0.065, 0.055, isLight));

  /* Four concentric rings around the pivot. */
  float px = 1.35 / minDim;
  float rings = 0.0;
  rings = max(rings, smoothstep(px, 0.0, abs(r - 0.145)));
  rings = max(rings, smoothstep(px, 0.0, abs(r - 0.275)));
  rings = max(rings, smoothstep(px, 0.0, abs(r - 0.405)));
  rings = max(rings, smoothstep(px, 0.0, abs(r - 0.535)));
  col = mix(col, ringCol, rings * 0.9);

  /* Key trajectory nodes matching the 天枢 radial layout. */
  vec2 p0 = vec2(0.0, 0.0);
  vec2 p1 = vec2(0.115, 0.088);
  vec2 p2 = vec2(0.242, 0.205);
  vec2 p3 = vec2(-0.135, -0.078);
  vec2 p4 = vec2(-0.255, -0.215);
  vec2 p5 = vec2(0.028, 0.272);
  vec2 p6 = vec2(0.415, 0.285);
  vec2 p7 = vec2(-0.340, 0.005);

  /* Radial spokes. */
  float dSpoke = 1.0;
  dSpoke = min(dSpoke, segDist(uv, p0, p1));
  dSpoke = min(dSpoke, segDist(uv, p1, p2));
  dSpoke = min(dSpoke, segDist(uv, p0, p3));
  dSpoke = min(dSpoke, segDist(uv, p3, p4));
  dSpoke = min(dSpoke, segDist(uv, p0, p5));
  dSpoke = min(dSpoke, segDist(uv, p2, p6));
  dSpoke = min(dSpoke, segDist(uv, p3, p7));
  col = mix(col, lineCol, smoothstep(px * 1.1, 0.0, dSpoke) * 0.85);

  /* Lit pointer path from pivot -> waypoint -> star. */
  float dLit = min(segDist(uv, p0, p1), segDist(uv, p1, p2));
  col = mix(col, accentCol, smoothstep(px * 1.45, 0.0, dLit) * 0.88);

  /* Static constellation nodes. */
  float dNodes = min(
    min(length(uv - p3), length(uv - p4)),
    min(min(length(uv - p5), length(uv - p6)), length(uv - p7))
  );
  col = mix(col, nodeCol, smoothstep(0.0065, 0.004, dNodes));

  /* Pivot star + subtle halo. */
  col = mix(col, accentCol, smoothstep(0.011, 0.008, length(uv - p0)));
  col = mix(col, accentCol, smoothstep(px * 1.4, 0.0, abs(length(uv - p0) - 0.024)) * 0.35);

  /* Calm moving markers: Agent glides along lit pointer path, Human orbits the inner-mid arc. */
  float t = u_time * max(u_speed, 0.0);
  float agentPhase = 0.5 - 0.5 * cos(t * 0.55);
  vec2 agentPos = agentPhase < 0.5
    ? mix(p0, p1, agentPhase * 2.0)
    : mix(p1, p2, (agentPhase - 0.5) * 2.0);
  float dAgent = length(uv - agentPos);
  col = mix(col, accentCol, exp(-dAgent * dAgent * 2800.0) * 0.55);
  col = mix(col, accentCol, smoothstep(0.0095, 0.0065, dAgent));
  col = mix(col, accentCol, smoothstep(px * 1.3, 0.0, abs(dAgent - 0.019)) * 0.45);

  float humanAngle = 2.45 + 0.55 * sin(t * 0.38);
  vec2 humanPos = vec2(cos(humanAngle), sin(humanAngle)) * 0.275;
  float dHuman = length(uv - humanPos);
  col = mix(col, humanCol, exp(-dHuman * dHuman * 2600.0) * 0.55);
  col = mix(col, humanCol, smoothstep(0.009, 0.006, dHuman));
  col = mix(col, humanCol, smoothstep(px * 1.3, 0.0, abs(dHuman - 0.018)) * 0.45);

  outColor = vec4(col, 1.0);
}`

/** Returns true when the user prefers reduced motion. */
function prefersReducedMotion(): boolean {
  if (typeof globalThis.matchMedia !== 'function') return false
  return globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** Detects whether the active document theme is currently `light`. */
function isLightThemeActive(themeProp?: string): boolean {
  if (themeProp === 'light') return true
  if (themeProp === 'dark') return false
  if (typeof globalThis.document === 'object') {
    return globalThis.document.documentElement.dataset.theme === 'light'
  }
  return false
}

export default definePart({
  component: 'ConsoleAuthForm',
  container: true,
  props: {
    title: 'string',
    subtitle: 'string',
    locale: 'string',
    theme: 'string',
    errorMessage: 'string'
  },
  events: ['submit'],
  eventPayloads: {
    submit: { type: 'shape', fields: {} }
  }
})

/** Tracks document visibility to pause ambient WebGL motion when the tab is hidden. */
class AmbientVisibilityWatcher {
  /** React state setter updated on visibility changes. */
  readonly #setAmbientActive: (active: boolean) => void

  /** Creates a visibility watcher forwarding changes to `setAmbientActive`. */
  constructor(setAmbientActive: (active: boolean) => void) {
    this.#setAmbientActive = setAmbientActive
  }

  /** Recomputes ambient active flag on `visibilitychange`. */
  readonly handleVisibility = (): void => {
    this.#setAmbientActive(!prefersReducedMotion() && !globalThis.document.hidden)
  }

  /** Attaches the listener and returns a cleanup disposer. */
  attach(): () => void {
    if (typeof globalThis.document === 'undefined') return () => undefined
    globalThis.document.addEventListener('visibilitychange', this.handleVisibility)
    return () => globalThis.document.removeEventListener('visibilitychange', this.handleVisibility)
  }
}

/** Prevents default browser navigation and forwards form submit to `onSubmit`. */
function submitAuthForm(event: FormEvent<HTMLFormElement>, onSubmit?: () => void): void {
  event.preventDefault()
  onSubmit?.()
}

/** Normative split auth shell with WebGL radial trajectory art and in-form `TianshuAlert`. */
export function ConsoleAuthForm(props: IConsoleAuthFormProps) {
  /** Active locale (`zh` or `en`). */
  const locale = props.locale === 'en' ? 'en' : 'zh'
  /** Whether ambient motion is allowed (`false` under reduced motion or hidden tab). */
  const [ambientActive, setAmbientActive] = useState(
    () => !prefersReducedMotion() && (typeof document === 'undefined' || !document.hidden)
  )
  /** Active light/dark shader blend uniform (`1` = light, `0` = dark). */
  const lightMix = isLightThemeActive(props.theme) ? 1 : 0
  /** Non-empty auth error message displayed inside the form via `TianshuAlert`. */
  const errorMessage = (props.errorMessage ?? '').trim()

  useEffect(() => new AmbientVisibilityWatcher(setAmbientActive).attach(), [])

  /** Live WebGL2 (with Canvas2D fallback) radial trajectory canvas + tiny Agent/Human legend. */
  const webglArt = (
    <>
      <GraphicsShader
        testId="signin-webgl-art"
        fragment={TIANSHU_RADIAL_SHADER}
        speed={ambientActive ? 1 : 0}
        mix={lightMix}
        height={900}
        animate={ambientActive}
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%'
        }}
      />
      <div className="ts-auth-art-legend" data-testid="signin-art-legend">
        <span>
          <span className="ts-dot ts-dot-acc" />
          {tConsole(locale, 'auth.legendAgent')}
        </span>
        <span>
          <span className="ts-dot" style={{ background: 'var(--indigo)' }} />
          {tConsole(locale, 'auth.legendHuman')}
        </span>
      </div>
    </>
  )

  return (
    <div
      {...(props.attrs as object)}
      style={props.style}
      data-ambient-active={ambientActive ? 'true' : 'false'}
    >
      <TianshuAuthSplit
        brandTitle={tConsole(locale, 'app.title')}
        title={props.title ?? tConsole(locale, 'auth.loginTitle')}
        subtitle={props.subtitle ?? tConsole(locale, 'auth.loginSubtitle')}
        art={webglArt}
      >
        <form
          className="ts-auth-form-body"
          onSubmit={(e) => submitAuthForm(e, props.onSubmit)}
          noValidate
        >
          {errorMessage !== '' ? (
            <div data-testid="auth-error-alert">
              <TianshuAlert lead={tConsole(locale, 'auth.alertLead')} message={errorMessage} />
            </div>
          ) : null}
          {props.children}
        </form>
      </TianshuAuthSplit>
    </div>
  )
}
