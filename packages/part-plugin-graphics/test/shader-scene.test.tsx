/**
 * Real Chromium render tests for `graphics:shader` and `graphics:scene`. A shader takes `speed` and
 * `mix` from its `uniforms` map unless the direct props set them. A scene reports the id of the
 * shape under a click through `onSelect`.
 */
import { act, createElement, type ReactElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { GraphicsScene, GraphicsShader } from '../src/index.ts'

/** One mounted React root and its container. */
type IMount = { readonly container: HTMLDivElement; readonly root: Root }

/** Mounts cleaned up after each test. */
const mounts: IMount[] = []

afterEach(() => {
  for (const mount of mounts.splice(0)) {
    act(() => {
      mount.root.unmount()
    })
    mount.container.remove()
  }
})

/** Renders `element` into a fresh container attached to the document. */
function render(element: ReactElement): HTMLDivElement {
  ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true
  /** Container of the root. */
  const container = document.createElement('div')
  container.style.width = '320px'
  document.body.appendChild(container)
  /** React root. */
  const root = createRoot(container)
  act(() => {
    root.render(element)
  })
  mounts.push({ container, root })
  return container
}

describe('graphics:shader', () => {
  it('reads speed and mix from uniforms when the direct props are absent', () => {
    const container = render(
      createElement(GraphicsShader, {
        testId: 'shader-uniforms',
        animate: false,
        height: 120,
        uniforms: { u_speed: 1.2, u_mix: 0.6 }
      })
    )
    /** Shader host. */
    const host = container.querySelector<HTMLElement>('[data-testid="shader-uniforms"]')!
    expect(host.dataset.uniformSpeed).toBe('1.2')
    expect(host.dataset.uniformMix).toBe('0.6')
  })

  it('lets the direct props win over uniforms', () => {
    const container = render(
      createElement(GraphicsShader, {
        testId: 'shader-direct',
        animate: false,
        height: 120,
        speed: 2,
        mix: 0.25,
        uniforms: { u_speed: 1.2, u_mix: 0.6 }
      })
    )
    /** Shader host. */
    const host = container.querySelector<HTMLElement>('[data-testid="shader-direct"]')!
    expect(host.dataset.uniformSpeed).toBe('2')
    expect(host.dataset.uniformMix).toBe('0.25')
  })
})

describe('graphics:scene', () => {
  it('reports the shape under a click', async () => {
    /** Selection listener. */
    const onSelect = vi.fn()
    const container = render(
      createElement(GraphicsScene, {
        testId: 'scene-click',
        animate: false,
        width: 200,
        height: 120,
        document: { shapes: [{ id: 'dot', kind: 'circle', x: 60, y: 60, r: 24 }] },
        onSelect
      })
    )
    await new Promise((resolve) => setTimeout(resolve, 40))
    /** Scene canvas. */
    const canvas = container.querySelector<HTMLCanvasElement>('[data-testid="scene-click"] canvas')!
    /** Canvas box in the viewport. */
    const box = canvas.getBoundingClientRect()
    canvas.dispatchEvent(
      new MouseEvent('click', { bubbles: true, clientX: box.left + 60, clientY: box.top + 60 })
    )
    canvas.dispatchEvent(
      new MouseEvent('click', { bubbles: true, clientX: box.left + 180, clientY: box.top + 110 })
    )
    expect(onSelect.mock.calls).toEqual([['dot']])
  })
})
