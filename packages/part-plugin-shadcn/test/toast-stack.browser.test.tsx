/**
 * Real Chromium check for the console toast stack composition: `shadcn:toast` parts with the
 * `ts-toast` class sit inside a `ts-toast-stack` stack. The stack is the fixed corner box, so each
 * toast must flow inside it instead of keeping its own fixed position and 20rem width, and the
 * `data-tone` attribute must pick the border tone.
 */
import '../src/theme.css'
import { act, createElement as h, type ReactElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { ShadcnToast } from '../src/parts/toast/index.tsx'

/** Mounted roots, unmounted after each test. */
const mounts: { readonly container: HTMLElement; readonly root: Root }[] = []

/** Mounts `element` into a fresh container. */
function mount(element: ReactElement): HTMLElement {
  ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true
  /** Host container. */
  const container = document.createElement('div')
  document.body.appendChild(container)
  /** React root. */
  const root = createRoot(container)
  act(() => root.render(element))
  mounts.push({ container, root })
  return container
}

afterEach(() => {
  for (const mounted of mounts.splice(0)) {
    act(() => mounted.root.unmount())
    mounted.container.remove()
  }
  ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = false
})

describe('toast stack composition', () => {
  it('flows ts-toast parts inside the fixed stack and tones them by data-tone', () => {
    /** Host container. */
    const host = mount(
      h(
        'div',
        { className: 'ts-toast-stack' },
        h(ShadcnToast, { className: 'ts-toast', attrs: { 'data-tone': 'ok' } }, 'Saved'),
        h(ShadcnToast, { className: 'ts-toast', attrs: { 'data-tone': 'danger' } }, 'Failed')
      )
    )
    /** Stack box. */
    const stack = host.querySelector('.ts-toast-stack') as HTMLElement
    /** Toast boxes. */
    const toasts = [...host.querySelectorAll('[data-slot="toast"]')] as HTMLElement[]
    /** Stack bounds. */
    const box = stack.getBoundingClientRect()
    expect(toasts.map((toast) => getComputedStyle(toast).position)).toEqual([
      'relative',
      'relative'
    ])
    for (const toast of toasts) {
      /** Toast bounds. */
      const rect = toast.getBoundingClientRect()
      expect(rect.top).toBeGreaterThanOrEqual(box.top)
      expect(rect.bottom).toBeLessThanOrEqual(box.bottom + 0.5)
    }
    expect(toasts[1]!.getBoundingClientRect().top).toBeGreaterThan(
      toasts[0]!.getBoundingClientRect().top
    )
    expect(getComputedStyle(toasts[0]!).borderTopColor).not.toBe(
      getComputedStyle(toasts[1]!).borderTopColor
    )
  })
})
