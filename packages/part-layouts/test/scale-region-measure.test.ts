/**
 * A scale region without a default size or remembered size (the generated case: metadata holds no
 * size) starts from its laid-out size, so the separator reports it and the first key press or drag
 * changes it from there instead of from zero.
 */
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it } from 'vitest'
import { LayoutScaleRegion } from '../src/index.ts'

/** Workspace require that loads JSDOM the same way the other layout tests do. */
const workspaceRequire = createRequire(
  resolve(import.meta.dirname, '../../storage-plugin-browser/package.json')
)

/** Laid-out region width reported by the stubbed layout box. */
const LAID_OUT_WIDTH = 320

/** Layout box JSDOM reports for every element in this test (JSDOM has no layout). */
function stubbedBox(): DOMRect {
  return {
    width: LAID_OUT_WIDTH,
    height: 0,
    x: 0,
    y: 0,
    top: 0,
    left: 0,
    right: 0,
    bottom: 0
  } as DOMRect
}

describe('scale region without a known size', () => {
  it('starts from its laid-out size', () => {
    /** JSDOM constructor. */
    const { JSDOM } = workspaceRequire('jsdom') as {
      readonly JSDOM: new (
        html: string,
        opts: { readonly url: string }
      ) => {
        readonly window: Window & typeof globalThis
      }
    }
    /** Test document. */
    const dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'http://localhost/' })
    /** Globals replaced while the document is mounted. */
    const saved = { ...globalThis } as Record<string, unknown>
    Object.assign(globalThis, {
      window: dom.window,
      document: dom.window.document,
      HTMLElement: dom.window.HTMLElement,
      localStorage: dom.window.localStorage,
      getComputedStyle: dom.window.getComputedStyle,
      IS_REACT_ACT_ENVIRONMENT: true
    })
    dom.window.HTMLElement.prototype.getBoundingClientRect = stubbedBox
    /** Mount container. */
    const container = dom.window.document.getElementById('root') as HTMLElement
    /** React root. */
    const root = createRoot(container)
    try {
      act(() => {
        root.render(
          createElement(LayoutScaleRegion, {
            axis: 'x',
            minWidth: 200,
            step: 10,
            storageKey: 'layout:board/measured',
            'aria-label': '侧栏'
          })
        )
      })
      /** Rendered separator. */
      const separator = container.querySelector('[role="separator"]') as HTMLElement
      expect(separator.getAttribute('aria-valuenow')).toBe(String(LAID_OUT_WIDTH))
      act(() => {
        separator.dispatchEvent(
          new dom.window.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })
        )
      })
      expect(separator.getAttribute('aria-valuenow')).toBe(String(LAID_OUT_WIDTH + 10))
    } finally {
      act(() => root.unmount())
      dom.window.close()
      Object.assign(globalThis, {
        window: saved.window,
        document: saved.document,
        HTMLElement: saved.HTMLElement,
        localStorage: saved.localStorage,
        getComputedStyle: saved.getComputedStyle,
        IS_REACT_ACT_ENVIRONMENT: saved.IS_REACT_ACT_ENVIRONMENT
      })
    }
  })
})
