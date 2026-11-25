/**
 * Browser rendering tests for `@migaia/part-layouts` pure-React layout primitives (`LayoutShell`,
 * `LayoutSidebar`, `LayoutStack`, `LayoutGrid`, `FreeCanvas`, `LayoutSplit`).
 */
import type { ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import {
  FreeCanvas,
  LayoutGrid,
  LayoutShell,
  LayoutSidebar,
  LayoutSplit,
  LayoutStack
} from '../src/runtime-entry.ts'

/** Active React root disposed after each test. */
let activeRoot: Root | undefined
/** Active DOM container removed after each test. */
let activeHost: HTMLDivElement | undefined

/** Waits for React 19 concurrent rendering to commit to the DOM. */
async function flushDom(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 25))
}

/** Mounts a React node into an isolated DOM container. */
async function mountNode(node: ReactNode): Promise<HTMLDivElement> {
  activeHost = document.createElement('div')
  document.body.appendChild(activeHost)
  activeRoot = createRoot(activeHost)
  activeRoot.render(node)
  await flushDom()
  return activeHost
}

afterEach(() => {
  activeRoot?.unmount()
  activeRoot = undefined
  activeHost?.remove()
  activeHost = undefined
})

describe('@migaia/part-layouts React runtime components', () => {
  it('renders LayoutShell with children, className, style, and attrs', async () => {
    /** Mounted host element. */
    const host = await mountNode(
      <LayoutShell
        className="custom-shell"
        style={{ backgroundColor: 'rgb(10, 20, 30)' }}
        attrs={{ 'data-testid': 'shell-root', 'aria-label': 'Workspace Shell' }}
      >
        <span>Shell Content</span>
      </LayoutShell>
    )
    /** Rendered shell element. */
    const el = host.querySelector('[data-slot="layout-shell"]') as HTMLElement
    expect(el).not.toBeNull()
    expect(el.className).toContain('custom-shell')
    expect(el.getAttribute('data-testid')).toBe('shell-root')
    expect(el.getAttribute('aria-label')).toBe('Workspace Shell')
    expect(el.style.display).toBe('flex')
    expect(el.style.backgroundColor).toBe('rgb(10, 20, 30)')
    expect(el.textContent).toContain('Shell Content')
  })

  it('renders LayoutSidebar respecting side left and right', async () => {
    /** Mounted host element. */
    const host = await mountNode(
      <div>
        <LayoutSidebar side="left" className="left-nav">
          Left Nav
        </LayoutSidebar>
        <LayoutSidebar side="right" className="right-nav">
          Right Inspector
        </LayoutSidebar>
      </div>
    )
    /** Left sidebar element. */
    const left = host.querySelector('.left-nav') as HTMLElement
    /** Right sidebar element. */
    const right = host.querySelector('.right-nav') as HTMLElement
    expect(left.tagName).toBe('ASIDE')
    expect(left.getAttribute('data-side')).toBe('left')
    expect(right.getAttribute('data-side')).toBe('right')
    expect(right.textContent).toContain('Right Inspector')
  })

  it('renders LayoutStack with dynamic direction and gap', async () => {
    /** Mounted host element. */
    const host = await mountNode(
      <LayoutStack direction="row" gap={12} className="toolbar-stack">
        <span>Item A</span>
        <span>Item B</span>
      </LayoutStack>
    )
    /** Rendered stack element. */
    const el = host.querySelector('[data-slot="layout-stack"]') as HTMLElement
    expect(el.getAttribute('data-direction')).toBe('row')
    expect(el.style.display).toBe('flex')
    expect(el.style.flexDirection).toBe('row')
    expect(el.style.gap).toBe('12px')
    expect(el.textContent).toContain('Item A')
  })

  it('renders LayoutGrid with dynamic columns and gap', async () => {
    /** Mounted host element. */
    const host = await mountNode(
      <LayoutGrid columns={3} gap={16}>
        <div>Cell 1</div>
        <div>Cell 2</div>
        <div>Cell 3</div>
      </LayoutGrid>
    )
    /** Rendered grid element. */
    const el = host.querySelector('[data-slot="layout-grid"]') as HTMLElement
    expect(el.getAttribute('data-columns')).toBe('3')
    expect(el.style.display).toBe('grid')
    expect(el.style.gridTemplateColumns).toContain('repeat(3')
    expect(el.style.gap).toBe('16px')
  })

  it('renders FreeCanvas with relative positioning and dynamic height', async () => {
    /** Mounted host element. */
    const host = await mountNode(
      <FreeCanvas height={640} className="design-stage">
        <div data-node="box">Positioned Box</div>
      </FreeCanvas>
    )
    /** Rendered canvas element. */
    const el = host.querySelector('[data-slot="free-canvas"]') as HTMLElement
    expect(el.style.position).toBe('relative')
    expect(el.style.minHeight).toBe('640px')
    expect(el.querySelector('[data-node="box"]')?.textContent).toBe('Positioned Box')
  })

  it('renders LayoutSplit for horizontal and vertical directions', async () => {
    /** Mounted host element. */
    const host = await mountNode(
      <div>
        <LayoutSplit direction="horizontal" className="split-h">
          <div>Pane 1</div>
          <div>Pane 2</div>
        </LayoutSplit>
        <LayoutSplit direction="vertical" className="split-v">
          <div>Top</div>
          <div>Bottom</div>
        </LayoutSplit>
      </div>
    )
    /** Horizontal split container. */
    const horizontal = host.querySelector('.split-h') as HTMLElement
    /** Vertical split container. */
    const vertical = host.querySelector('.split-v') as HTMLElement
    expect(horizontal.getAttribute('data-direction')).toBe('horizontal')
    expect(horizontal.style.flexDirection).toBe('row')
    expect(vertical.getAttribute('data-direction')).toBe('vertical')
    expect(vertical.style.flexDirection).toBe('column')
  })
})
