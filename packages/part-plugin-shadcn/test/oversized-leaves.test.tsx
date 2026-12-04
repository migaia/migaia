/**
 * Leaves that were too large, rendered literal text or branched on props become clean escape
 * leaves. Each part is one case, so the cases turn green one part at a time. The stack keeps its
 * layout scale and its normalized pointer report while it shrinks.
 */
import './dom-setup.ts'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { act, createElement as h, type ReactElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { checkEscapeLeaves, scanProject, type IFinding, type IProject } from '@migaia/part-host'
import { testDomWindow } from './dom-setup.ts'
import { ShadcnResizableHandle } from '../src/parts/resizable-handle/index.tsx'
import { ShadcnResizablePanel } from '../src/parts/resizable-panel/index.tsx'
import { ShadcnResizable } from '../src/parts/resizable/index.tsx'
import { ShadcnStack } from '../src/parts/stack/index.tsx'

/** Parts that must report no escape-leaf finding. */
const CLEAN_PARTS = [
  'shadcn:stack',
  'shadcn:resizable',
  'shadcn:resizable-panel',
  'shadcn:resizable-handle',
  'shadcn:section',
  'shadcn:collapsible',
  'shadcn:button',
  'shadcn:input-otp'
]

/** Temporary project that enables the shadcn plugin. */
let projectRoot = ''

/** Findings of every plugin part, collected once. */
const findings: IFinding[] = []

/** Scanned project. */
let project: IProject

/** Mounted React roots, unmounted after each test. */
const mounts: { readonly container: HTMLElement; readonly root: Root }[] = []

beforeAll(async () => {
  projectRoot = mkdtempSync(join(tmpdir(), 'oversized-leaves-'))
  writeFileSync(
    join(projectRoot, 'part.project.json'),
    JSON.stringify({ org: 'acme', project: 'oversized' })
  )
  writeFileSync(
    join(projectRoot, 'part.config.ts'),
    `import { defineProjectConfig } from '@migaia/part-host'\nexport default defineProjectConfig({ plugins: ['shadcn'] })\n`
  )
  project = await scanProject(projectRoot)
  checkEscapeLeaves(project, findings)
})

afterAll(() => {
  if (projectRoot !== '') rmSync(projectRoot, { recursive: true, force: true })
})

afterEach(() => {
  for (const mount of mounts.splice(0)) {
    act(() => {
      mount.root.unmount()
    })
    mount.container.remove()
  }
})

/** Mounts `element` in the test document and returns its container. */
function mount(element: ReactElement): HTMLElement {
  /** Mount container. */
  const container = testDomWindow.document.createElement('div')
  testDomWindow.document.body.appendChild(container)
  /** React root. */
  const root = createRoot(container)
  act(() => {
    root.render(element)
  })
  mounts.push({ container, root })
  return container
}

describe('oversized leaves', () => {
  it.each(CLEAN_PARTS)('%s is a clean escape leaf', (id) => {
    /** Part ids the project declares. */
    const declared = new Set([...project.units.values()].map((unit) => unit.id))
    expect(declared.has(id)).toBe(true)
    expect(
      findings.filter((finding) => finding.address === `part:${id}`).map((f) => f.message)
    ).toEqual([])
  })

  it('lays out a stack from its scale and reports the pointer in [-1, 1]', () => {
    /** Pointer listener. */
    const onPointerMove = vi.fn()
    /** Stack host. */
    const host = mount(
      h(ShadcnStack, {
        direction: 'row',
        gap: '3',
        padding: '18px',
        justify: 'between',
        wrap: true,
        testId: 'stack',
        onPointerMove
      })
    )
    /** Stack element. */
    const stack = host.querySelector<HTMLElement>('[data-testid="stack"]')
    expect(stack?.className.split(' ')).toEqual(
      expect.arrayContaining([
        'flex',
        'flex-row',
        'items-center',
        'justify-between',
        'gap-3',
        'flex-wrap'
      ])
    )
    expect(stack?.style.padding).toBe('18px')
    if (stack !== null && stack !== undefined)
      stack.getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 100 }) as DOMRect
    act(() => {
      stack?.dispatchEvent(
        new testDomWindow.MouseEvent('pointermove', { clientX: 150, clientY: 25, bubbles: true })
      )
    })
    expect(onPointerMove.mock.calls).toEqual([[{ pointerX: 0.5, pointerY: -0.5 }]])
    /** Column stack without listeners. */
    const column = mount(h(ShadcnStack, { testId: 'column' }))
    expect(column.querySelector('[data-testid="column"]')?.className.split(' ')).toEqual(
      expect.arrayContaining(['flex-col', 'items-stretch', 'gap-2'])
    )
  })

  it('resizes composed panels by dragging and arrow keys within the bounds', () => {
    /** Size listener. */
    const onResize = vi.fn()
    /** Resizable host. */
    const host = mount(
      h(
        ShadcnResizable,
        { defaultSize: 40, minSize: 20, maxSize: 70, testId: 'split', onResize },
        h(ShadcnResizablePanel, { side: 'start' }),
        h(ShadcnResizableHandle, { withHandle: false }),
        h(ShadcnResizablePanel, { side: 'end' })
      )
    )
    /** Group element. */
    const group = host.querySelector<HTMLElement>('[data-testid="split"]')
    /** Panels in order. */
    const panels = [...host.querySelectorAll<HTMLElement>('[data-slot="resizable-panel"]')]
    /** Separator. */
    const handle = host.querySelector<HTMLElement>('[role="separator"]')
    expect(panels.map((panel) => panel.style.flexBasis)).toEqual(['40%', '60%'])
    expect(handle?.getAttribute('aria-valuenow')).toBe('40')
    expect(handle?.querySelector('svg')?.closest('[hidden]')).not.toBeNull()
    if (group !== null)
      group.getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 100 }) as DOMRect
    if (handle !== null) handle.setPointerCapture = () => undefined
    act(() => {
      handle?.dispatchEvent(new testDomWindow.MouseEvent('pointerdown', { bubbles: true }))
      group?.dispatchEvent(
        new testDomWindow.MouseEvent('pointermove', { clientX: 100, bubbles: true })
      )
      group?.dispatchEvent(
        new testDomWindow.MouseEvent('pointermove', { clientX: 190, bubbles: true })
      )
      group?.dispatchEvent(new testDomWindow.MouseEvent('pointerup', { bubbles: true }))
      group?.dispatchEvent(
        new testDomWindow.MouseEvent('pointermove', { clientX: 20, bubbles: true })
      )
    })
    act(() => {
      handle?.dispatchEvent(
        new testDomWindow.KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })
      )
    })
    expect(onResize.mock.calls).toEqual([[50], [70], [65]])
    expect(panels.map((panel) => panel.style.flexBasis)).toEqual(['65%', '35%'])
  })
})
