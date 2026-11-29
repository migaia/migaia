import { themeFeature } from '@migaia/part-plugin-dom'
import { defineEffect, type IEffectContext } from '@migaia/part-host'
import type { IBrowserDemoState } from '../stores/browser-demo.ts'

/** Named CSS token themes registered onto `themeFeature` for the `/browser` runtime theme demo. */
const BROWSER_DEMO_THEMES = {
  light: {
    '--partom-demo-surface': '#ffffff',
    '--partom-demo-accent': '#0f172a',
    '--partom-demo-badge': '#e2e8f0'
  },
  dark: {
    '--partom-demo-surface': '#0f172a',
    '--partom-demo-accent': '#f8fafc',
    '--partom-demo-badge': '#1e293b'
  },
  ocean: {
    '--partom-demo-surface': '#0c4a6e',
    '--partom-demo-accent': '#e0f2fe',
    '--partom-demo-badge': '#0369a1'
  }
} as const

/** Tracks whether demo themes have already been registered on `themeFeature`. */
let themesRegistered = false

/** Registers `light`, `dark`, and `ocean` themes once and ensures the active stylesheet is mounted. */
function ensureDemoThemes(): void {
  if (!themesRegistered) {
    themesRegistered = true
    themeFeature.registerThemes(BROWSER_DEMO_THEMES)
  }
  /** Active theme name applied onto `document.documentElement.dataset.theme`. */
  const current = themeFeature.getTheme()
  themeFeature.setTheme(current || 'light')
}

/** Formats numeric gesture payload coordinates safely. */
function roundCoord(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : 0
}

/**
 * Handles `/browser` demo actions: theme init, gestures, modifiers, modal dismiss, and media-query
 * updates.
 */
export function runBrowserDemo(ctx: IEffectContext): void {
  /** Current browser-demo state snapshot. */
  const state = ctx.stores['browser-demo'].get() as IBrowserDemoState
  /** Raw action descriptor passed via step `args` or page `onMount`. */
  const detail = ctx.detail

  if (detail === undefined || detail === null || detail === 'init') {
    ensureDemoThemes()
    ctx.stores['browser-demo'].setField?.('activeTheme', themeFeature.getTheme())
    return
  }

  if (detail === 'outside-hit') {
    /** Next outside-click occurrence counter. */
    const next = state.outsideCount + 1
    ctx.stores['browser-demo'].setField?.('outsideCount', next)
    ctx.stores['browser-demo'].setField?.('outsideStatus', `outside-dismissed #${next}`)
    return
  }

  if (detail === 'exact-shift') {
    /** Next Shift+Click exact match counter. */
    const next = state.exactCount + 1
    ctx.stores['browser-demo'].setField?.('exactCount', next)
    ctx.stores['browser-demo'].setField?.('exactStatus', `shift-exact #${next}`)
    return
  }

  if (typeof detail === 'object' && detail !== null) {
    /** Structured action envelope `{ op, payload?, reason? }`. */
    const env = detail as {
      readonly op?: string
      readonly payload?: Record<string, unknown>
      readonly reason?: unknown
    }
    if (env.op === 'longpress') {
      const x = roundCoord(env.payload?.x)
      const y = roundCoord(env.payload?.y)
      ctx.stores['browser-demo'].setField?.('longpressStatus', `longpress (${x},${y})`)
      return
    }
    if (env.op === 'swipe') {
      const dir = String(env.payload?.direction ?? 'unknown')
      const dx = roundCoord(env.payload?.dx)
      const dy = roundCoord(env.payload?.dy)
      ctx.stores['browser-demo'].setField?.('swipeStatus', `swipe:${dir} (${dx},${dy})`)
      return
    }
    if (env.op === 'drag') {
      const phase = String(env.payload?.phase ?? 'move')
      const dx = roundCoord(env.payload?.dx)
      const dy = roundCoord(env.payload?.dy)
      ctx.stores['browser-demo'].setField?.('dragStatus', `drag:${phase} (${dx},${dy})`)
      return
    }
    if (env.op === 'modal-dismiss') {
      const reason = String(env.reason ?? 'dismissed')
      ctx.stores['browser-demo'].setField?.('modalOpen', false)
      ctx.stores['browser-demo'].setField?.('modalDismissReason', `dismissed:${reason}`)
      return
    }
    if (env.op === 'media-change') {
      const query = String(env.payload?.query ?? '')
      const matches = Boolean(env.payload?.matches)
      ctx.stores['browser-demo'].setField?.('mediaStatus', `${query}=${String(matches)}`)
    }
  }
}

/**
 * Browser capabilities demo effect coordinating theme registration and gesture/behavior state
 * updates.
 */
export default defineEffect({
  run: 'runBrowserDemo',
  reads: ['browser-demo'],
  writes: ['browser-demo'],
  resources: []
})
