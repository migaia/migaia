/**
 * Real Chromium check of the stepper look driven by `data-state` and position: a complete step
 * shows the check mark instead of its number, other steps show the number, and the connector after
 * the last step is hidden.
 */
import '../src/theme.css'
import { act, createElement as h } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { ShadcnStepper } from '../src/parts/stepper/index.tsx'
import { ShadcnStepperStep } from '../src/parts/stepper-step/index.tsx'

/** Mounted roots cleaned up after each test. */
const mounts: { readonly container: HTMLDivElement; readonly root: Root }[] = []

afterEach(() => {
  ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true
  for (const entry of mounts.splice(0)) {
    act(() => entry.root.unmount())
    entry.container.remove()
  }
  ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = false
})

/** Whether `element` is laid out (not `display: none`). */
function shown(element: Element | null): boolean {
  return element !== null && getComputedStyle(element).display !== 'none'
}

describe('stepper look', () => {
  it('shows the check on complete steps, numbers elsewhere, and no connector after the last', () => {
    ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true
    /** Host container. */
    const container = document.createElement('div')
    document.body.appendChild(container)
    /** React root. */
    const root = createRoot(container)
    act(() =>
      root.render(
        h(
          ShadcnStepper,
          { ariaLabel: 'Steps' },
          h(ShadcnStepperStep, { index: 1, label: 'A', state: 'complete' }),
          h(ShadcnStepperStep, { index: 2, label: 'B', state: 'current' }),
          h(ShadcnStepperStep, { index: 3, label: 'C', state: 'upcoming' })
        )
      )
    )
    ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = false
    mounts.push({ container, root })
    expect(
      [...container.querySelectorAll('li')].map((item) => [
        shown(item.querySelector('[data-slot="stepper-check"]')),
        shown(item.querySelector('[data-slot="stepper-number"]')),
        shown(item.querySelector('[data-slot="stepper-separator"]'))
      ])
    ).toEqual([
      [true, false, true],
      [false, true, true],
      [false, true, false]
    ])
  })
})
