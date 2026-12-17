/**
 * Real Chromium check of the stepper look with every node inside a `display: contents` wrapper, as
 * the platform renders it: a complete step shows the check mark instead of its number, every step
 * after the first is joined to the previous one by a visible connector, and a panel of another step
 * is not laid out even when its own class sets a display.
 */
import '../src/theme.css'
import { act, createElement as h } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { ShadcnStepper } from '../src/parts/stepper/index.tsx'
import { ShadcnStepperList } from '../src/parts/stepper-list/index.tsx'
import { ShadcnStepperPanel } from '../src/parts/stepper-panel/index.tsx'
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

/** Wraps `child` in a `display: contents` element, as the platform wraps every node. */
function node(child: ReturnType<typeof h>): ReturnType<typeof h> {
  return h('div', { style: { display: 'contents' } }, child)
}

/** Whether `element` is laid out (not `display: none`). */
function shown(element: Element | null): boolean {
  return element !== null && getComputedStyle(element).display !== 'none'
}

describe('stepper look', () => {
  it('shows checks on complete steps, a connector before every later step, and one panel', () => {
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
          { value: 2 },
          node(
            h(
              ShadcnStepperList,
              { ariaLabel: 'Steps' },
              node(h(ShadcnStepperStep, { step: 1, label: 'A' })),
              node(h(ShadcnStepperStep, { step: 2, label: 'B' })),
              node(h(ShadcnStepperStep, { step: 3, label: 'C' }))
            )
          ),
          node(h(ShadcnStepperPanel, { step: 1, className: 'flex', testId: 'p1' })),
          node(h(ShadcnStepperPanel, { step: 2, className: 'flex', testId: 'p2' }))
        )
      )
    )
    ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = false
    mounts.push({ container, root })
    expect(
      [...container.querySelectorAll('[role="listitem"]')].map((item) => {
        /** Connector before the step, if any. */
        const line = item.querySelector('[data-slot="stepper-separator"]')
        return [
          shown(item.querySelector('[data-slot="stepper-check"]')),
          shown(item.querySelector('[data-slot="stepper-number"]')),
          line === null ? 0 : Math.round(line.getBoundingClientRect().width) > 0 ? 1 : -1
        ]
      })
    ).toEqual([
      [true, false, 0],
      [false, true, 1],
      [false, true, 1]
    ])
    expect([
      shown(container.querySelector('[data-testid="p1"]')),
      shown(container.querySelector('[data-testid="p2"]'))
    ]).toEqual([false, true])
  })
})
