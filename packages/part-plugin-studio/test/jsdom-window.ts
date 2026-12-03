/**
 * JSDOM window for studio tests that mount a part with React: installs the window and the DOM
 * globals the parts and their shadcn controls read, and restores them after each test.
 */
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { act } from 'react'
import type { Root } from 'react-dom/client'

/** Workspace require that loads JSDOM the way the layout part tests do. */
const workspaceRequire = createRequire(
  resolve(import.meta.dirname, '../../storage-plugin-browser/package.json')
)

/** DOM window type the tests drive. */
export type IWindow = Window & typeof globalThis

/** DOM globals the parts and their shadcn controls read, copied from the JSDOM window. */
const DOM_KEYS = [
  'document',
  'navigator',
  'Node',
  'Element',
  'HTMLElement',
  'HTMLFormElement',
  'HTMLInputElement',
  'HTMLButtonElement',
  'getComputedStyle'
] as const

/** Globals replaced while a JSDOM window is mounted, restored afterwards. */
const SAVED_KEYS = ['window', ...DOM_KEYS, 'IS_REACT_ACT_ENVIRONMENT'] as const

/** Mounted window, React root and the globals they replaced; cleared by `unmountWindow`. */
export const mounted: { win?: IWindow; root?: Root; saved?: Record<string, unknown> } = {}

/** Unmounts the React root, closes the window and restores the replaced globals. */
export function unmountWindow(): void {
  if (mounted.root !== undefined) act(() => mounted.root?.unmount())
  mounted.win?.close()
  for (const [key, value] of Object.entries(mounted.saved ?? {})) {
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value })
  }
  mounted.win = undefined
  mounted.root = undefined
  mounted.saved = undefined
}

/** Installs a JSDOM window on `globalThis` and returns it. */
export function mountWindow(): IWindow {
  /** JSDOM constructor from the workspace dependencies. */
  const { JSDOM } = workspaceRequire('jsdom') as {
    readonly JSDOM: new (
      html: string,
      opts: { readonly url: string }
    ) => { readonly window: IWindow }
  }
  /** Window with a `#root` mount container. */
  const win = new JSDOM('<!doctype html><body><div id="root"></div></body>', {
    url: 'http://localhost/'
  }).window
  /** View of `globalThis` used to swap the DOM globals. */
  const globals = globalThis as Record<string, unknown>
  mounted.saved = Object.fromEntries(SAVED_KEYS.map((key) => [key, globals[key]]))
  for (const key of DOM_KEYS) {
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value: (win as unknown as Record<string, unknown>)[key]
    })
  }
  Object.assign(globalThis, { window: win, IS_REACT_ACT_ENVIRONMENT: true })
  mounted.win = win
  return win
}

/** Sets the value of input `el` the way React sees typing; the caller leaves the field. */
export function typeInto(win: IWindow, el: HTMLInputElement | null, text: string): void {
  /** Native value setter, so React notices the change. */
  const setter = Object.getOwnPropertyDescriptor(win.HTMLInputElement.prototype, 'value')?.set
  if (setter !== undefined && el !== null) Reflect.apply(setter, el, [text])
  el?.dispatchEvent(new win.Event('input', { bubbles: true }))
}
