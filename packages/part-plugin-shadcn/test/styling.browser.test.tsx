/**
 * Real Chromium acceptance test for Tailwind v4 + shadcn theme CSS (`@migaia/part-plugin-shadcn`):
 * verifies `cn()` uses `tailwind-merge`, primary buttons have a real non-transparent accent
 * background, shell grid renders as `display: grid`, and light/dark tokens update computed colors.
 */
import '../src/theme.css'
import { act, createElement, type ReactElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { page } from 'vitest/browser'
import { cn } from '../src/lib/utils.ts'
import { ShadcnButton } from '../src/parts/button/index.tsx'
import { ShadcnStack } from '../src/parts/stack/index.tsx'
import { ShadcnTooltipContent } from '../src/parts/tooltip-content/index.tsx'
import { ShadcnTooltipTrigger } from '../src/parts/tooltip-trigger/index.tsx'
import { ShadcnTooltip } from '../src/parts/tooltip/index.tsx'
import { TianshuGraphInspector } from '../src/tianshu/graph-inspector.tsx'
import { TianshuTokenSwatches } from '../src/tianshu/token-swatches.tsx'
import { Button } from '../src/ui/button.tsx'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '../src/ui/tooltip.tsx'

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
  ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = false
  const record: IStyleMount = { container, root }
  mounts.push(record)
  return record
}

/** Unmounts and removes a test mount cleanly. */
function unmountInBrowser(mount: IStyleMount): void {
  ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true
  act(() => {
    mount.root.unmount()
  })
  ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = false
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
          createElement(Button, { id: 'primary-btn' }, 'Create project')
        )
      )
    )

    /** Rendered grid shell element. */
    const grid = mount.container.querySelector<HTMLElement>('[data-testid="shell-grid"]')!
    /** Rendered primary shadcn button element. */
    const btn = mount.container.querySelector<HTMLElement>('#primary-btn')!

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

  it('shows [role="tooltip"] on hover for enabled and disabled buttons and keeps mono copy buttons >= 30px', async () => {
    document.documentElement.dataset.theme = 'dark'
    document.documentElement.classList.add('dark')
    /** Mounted tooltip + inline mono button fixture. */
    const mount = mountInBrowser(
      <div className="grid gap-4 p-4 bg-background text-foreground">
        <TooltipProvider delayDuration={300} disableHoverableContent>
          <div className="flex items-center gap-3">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button data-testid="tip-enabled-btn">保存</Button>
              </TooltipTrigger>
              <TooltipContent side="bottom">保存当前更改</TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger asChild>
                <span className="inline-flex">
                  <Button disabled data-testid="tip-disabled-btn">
                    撤销
                  </Button>
                </span>
              </TooltipTrigger>
              <TooltipContent side="bottom">没有可撤销的更改</TooltipContent>
            </Tooltip>
            <ShadcnTooltip delayDuration={300}>
              <ShadcnTooltipTrigger>
                <ShadcnButton label="重做" disabled testId="tip-part-disabled-btn" />
              </ShadcnTooltipTrigger>
              <ShadcnTooltipContent text="没有可重做的更改" side="bottom" />
            </ShadcnTooltip>
          </div>
        </TooltipProvider>
        <TianshuTokenSwatches
          tokenHeader="令牌"
          darkHeader="深色"
          lightHeader="浅色"
          rows={[
            { name: '--bg', label: '画布背景', dark: 'oklch(0.14 0 0)', light: 'oklch(0.98 0 0)' },
            { name: '--line', dark: 'oklch(0.3 0 0)', light: 'oklch(0.85 0 0)' }
          ]}
        />
        <TianshuGraphInspector
          kindLabel="页面"
          title="订单列表"
          address="page:orders"
          location="pages/orders.json"
          onOpenLocation={() => undefined}
        />
        <ShadcnStack
          className="flex-row gap-6 items-center"
          attrs={{ 'data-node': 'stack-override-check' }}
        >
          <Button>A</Button>
          <Button>B</Button>
        </ShadcnStack>
      </div>
    )

    for (const [testId, expectedText] of [
      ['tip-enabled-btn', '保存当前更改'],
      ['tip-disabled-btn', '没有可撤销的更改'],
      ['tip-part-disabled-btn', '没有可重做的更改']
    ] as const) {
      await page.getByTestId(testId).hover()
      await expect
        .poll(() => document.querySelector('[role="tooltip"]')?.textContent ?? '', {
          timeout: 1500
        })
        .toContain(expectedText)
      await page.getByText('令牌').hover()
      await expect
        .poll(() => document.querySelector('[role="tooltip"]'), { timeout: 1500 })
        .toBeNull()
    }

    /** Every mono copy/disclosure button meets WCAG 2.2 >= 24x24 and >= 30px height. */
    const monoButtons = Array.from(
      mount.container.querySelectorAll<HTMLButtonElement>('button.ts-mono')
    )
    expect(monoButtons.length).toBe(3)
    for (const btn of monoButtons) {
      const rect = btn.getBoundingClientRect()
      expect(Math.round(rect.height), btn.textContent ?? '').toBeGreaterThanOrEqual(30)
      expect(Math.round(rect.width), btn.textContent ?? '').toBeGreaterThanOrEqual(30)
    }

    /** `ShadcnStack` `className` overrides default flex-col/gap-2/items-stretch via `cn()`. */
    const stackNode = mount.container.querySelector<HTMLElement>(
      '[data-node="stack-override-check"]'
    )!
    const stackStyle = getComputedStyle(stackNode)
    expect(stackStyle.flexDirection).toBe('row')
    expect(stackStyle.rowGap).toBe('24px')
    expect(stackStyle.alignItems).toBe('center')
  })
})
