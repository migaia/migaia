/**
 * Real Chromium acceptance test for Tailwind v4 + shadcn theme CSS (`@migaia/part-plugin-shadcn`):
 * verifies `cn()` uses `tailwind-merge`, primary buttons have a real non-transparent accent
 * background, shell grid renders as `display: grid`, and light/dark tokens update computed colors.
 */
import '../src/theme.css'
import { act, createElement, type ReactElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { cn } from '../src/lib/utils.ts'
import { Button } from '../src/ui/button.tsx'

/** Active Chromium mount container and React root cleaned up after each test. */
type IStyleMount = {
  readonly container: HTMLDivElement
  readonly root: Root
}

/** Mounted roots cleaned up in `afterEach`. */
const mounts: IStyleMount[] = []

/** Mounts a React element into `document.body` inside `act`. */
function mountInBrowser(element: ReactElement): IStyleMount {
  ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true
  /** Host container appended to document body. */
  const container = document.createElement('div')
  document.body.appendChild(container)
  /** React 19 client root. */
  const root = createRoot(container)
  act(() => {
    root.render(element)
  })
  const record: IStyleMount = { container, root }
  mounts.push(record)
  return record
}

/** Unmounts and removes a test mount cleanly. */
function unmountInBrowser(mount: IStyleMount): void {
  act(() => {
    mount.root.unmount()
  })
  mount.container.remove()
}

afterEach(() => {
  delete document.documentElement.dataset.theme
  document.documentElement.classList.remove('dark')
  while (mounts.length > 0) {
    const m = mounts.pop()
    if (m !== undefined) unmountInBrowser(m)
  }
})

describe('Tailwind v4 + shadcn theme CSS in real Chromium', () => {
  it('resolves conflicting Tailwind utilities via tailwind-merge in cn()', () => {
    expect(cn('px-2 py-1 text-sm', 'px-4')).toBe('py-1 text-sm px-4')
    expect(cn('bg-primary text-primary-foreground', 'bg-secondary')).toBe(
      'text-primary-foreground bg-secondary'
    )
  })

  it('applies real computed styles for shadcn Button, grid layout, and light/dark theme tokens', () => {
    document.documentElement.dataset.theme = 'light'
    /** Mounted styled shell grid with a primary shadcn button and card surface. */
    const mount = mountInBrowser(
      createElement(
        'div',
        {
          'data-testid': 'shell-grid',
          className: 'grid grid-cols-[240px_1fr] gap-4 bg-background text-foreground p-4'
        },
        createElement('aside', { className: 'border-r border-border bg-sidebar p-3' }, 'Rail'),
        createElement(
          'main',
          { className: 'rounded-lg border border-border bg-card p-4' },
          createElement(Button, { 'data-testid': 'primary-btn' }, 'Create project')
        )
      )
    )

    /** Rendered grid shell element. */
    const grid = mount.container.querySelector<HTMLElement>('[data-testid="shell-grid"]')!
    /** Rendered primary shadcn button element. */
    const btn = mount.container.querySelector<HTMLElement>('[data-testid="primary-btn"]')!

    /** Computed light-theme styles on real Chromium elements (snapshot strings before theme toggle). */
    const gridStyle = getComputedStyle(grid)
    const lightBtnStyle = getComputedStyle(btn)
    const lightBtnBg = lightBtnStyle.backgroundColor
    const lightBodyBg = getComputedStyle(document.body).backgroundColor

    expect(gridStyle.display).toBe('grid')
    expect(lightBtnBg).not.toBe('rgba(0, 0, 0, 0)')
    expect(lightBtnBg).not.toBe('transparent')
    expect(lightBtnStyle.display).toBe('inline-flex')

    // Switch to dark theme and verify computed background & primary accent genuinely change
    document.documentElement.dataset.theme = 'dark'
    document.documentElement.classList.add('dark')
    const darkBodyBg = getComputedStyle(document.body).backgroundColor
    const darkBtnBg = getComputedStyle(btn).backgroundColor

    expect(darkBodyBg).not.toBe(lightBodyBg)
    expect(darkBtnBg).not.toBe(lightBtnBg)
    expect(darkBtnBg).not.toBe('rgba(0, 0, 0, 0)')
  })
})
