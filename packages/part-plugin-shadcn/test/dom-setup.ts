/**
 * Shared JSDOM bootstrap for `@migaia/part-plugin-shadcn` interactive tests. Imported before
 * `react-dom/client` and Radix UI primitives so `canUseDOM` resolves to `true` at module load
 * time.
 */
import { createRequire } from 'node:module'
import { resolve } from 'node:path'

/** Minimal JSDOM window contract exposed to test helpers. */
export type ITestDomWindow = Window & typeof globalThis

/** Workspace require scoped to load JSDOM without touching package manifests. */
const workspaceRequire = createRequire(
  resolve(import.meta.dirname, '../../storage-plugin-browser/package.json')
)

/** Global property names copied from the JSDOM window onto `globalThis`. */
const DOM_GLOBAL_KEYS: readonly string[] = [
  'window',
  'document',
  'Document',
  'HTMLElement',
  'HTMLButtonElement',
  'HTMLInputElement',
  'HTMLFormElement',
  'SVGElement',
  'Element',
  'Node',
  'NodeFilter',
  'DocumentFragment',
  'Range',
  'Event',
  'CustomEvent',
  'FocusEvent',
  'KeyboardEvent',
  'MouseEvent',
  'MutationObserver',
  'getComputedStyle'
]

/** Animation-frame shim for Radix Popper inside JSDOM, which has no frames: runs on a timer. */
function testRequestAnimationFrame(callback: (time: number) => void): number {
  return setTimeout(() => callback(Date.now()), 0) as unknown as number
}

/** Cancels a frame scheduled by `testRequestAnimationFrame`. */
function testCancelAnimationFrame(handle: number): void {
  clearTimeout(handle)
}

/** No-op ResizeObserver shim for Radix primitives inside JSDOM. */
class TestResizeObserver {
  /** Observes target element (no-op in JSDOM). */
  observe(): void {}
  /** Unobserves target element (no-op in JSDOM). */
  unobserve(): void {}
  /** Disconnects observer (no-op in JSDOM). */
  disconnect(): void {}
}

/** Shared JSDOM instance bootstrapped once per worker process before React/Radix import. */
function bootstrapSharedDom(): ITestDomWindow {
  /** JSDOM module constructor. */
  const { JSDOM } = workspaceRequire('jsdom') as {
    readonly JSDOM: new (
      html: string,
      opts: { readonly url: string }
    ) => {
      readonly window: ITestDomWindow
    }
  }
  /** Created JSDOM environment. */
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/' })
  /** Mutable global record view for installing browser globals. */
  const g = globalThis as Record<string, unknown>
  /** Record view over `dom.window`. */
  const w = dom.window as unknown as Record<string, unknown>
  for (const key of DOM_GLOBAL_KEYS) {
    g[key] = w[key]
  }
  g.PointerEvent = dom.window.PointerEvent ?? dom.window.MouseEvent
  g.ResizeObserver = TestResizeObserver
  w.requestAnimationFrame ??= testRequestAnimationFrame
  w.cancelAnimationFrame ??= testCancelAnimationFrame
  g.requestAnimationFrame ??= w.requestAnimationFrame
  g.cancelAnimationFrame ??= w.cancelAnimationFrame
  g.IS_REACT_ACT_ENVIRONMENT = true
  return dom.window
}

/** Bootstrapped JSDOM window active for all shadcn DOM tests in this worker. */
export const testDomWindow: ITestDomWindow = bootstrapSharedDom()
