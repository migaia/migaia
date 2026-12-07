/**
 * JSDOM window installed as the global DOM for one test, loaded the same way the other layout tests
 * load it, with the globals it replaced kept so `unmountDom` can restore them.
 */
import { createRequire } from 'node:module'
import { resolve } from 'node:path'

/** Workspace require that loads JSDOM from a package that depends on it. */
const workspaceRequire = createRequire(
  resolve(import.meta.dirname, '../../../storage-plugin-browser/package.json')
)

/** Global names swapped while a JSDOM window is mounted. */
const SWAPPED = ['window', 'document', 'HTMLElement', 'localStorage'] as const

/** A mounted JSDOM window and the globals it replaced. */
export type IMountedDom = {
  readonly window: Window & typeof globalThis
  readonly saved: Readonly<Record<string, unknown>>
}

/** Installs a fresh JSDOM window (with a `#root` element) as the global DOM. */
export function mountDom(): IMountedDom {
  const { JSDOM } = workspaceRequire('jsdom') as {
    readonly JSDOM: new (
      html: string,
      opts: { readonly url: string }
    ) => { readonly window: Window & typeof globalThis }
  }
  /** New JSDOM instance. */
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    url: 'http://localhost/'
  })
  /** Writable view of the globals. */
  const g = globalThis as Record<string, unknown>
  /** Globals replaced by the window. */
  const saved: Record<string, unknown> = { IS_REACT_ACT_ENVIRONMENT: g.IS_REACT_ACT_ENVIRONMENT }
  for (const name of SWAPPED) saved[name] = g[name]
  Object.assign(globalThis, {
    window: dom.window,
    document: dom.window.document,
    HTMLElement: dom.window.HTMLElement,
    localStorage: dom.window.localStorage,
    IS_REACT_ACT_ENVIRONMENT: true
  })
  return { window: dom.window, saved }
}

/** Closes the window and restores the globals saved by `mountDom`. */
export function unmountDom(dom: IMountedDom): void {
  dom.window.close()
  Object.assign(globalThis, dom.saved)
}
