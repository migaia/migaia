/**
 * Leaf parts that grew past one styled element are split the shadcn way: a root part keeps the
 * shared behaviour, and metadata composes the pieces. Optional pieces are separate parts placed or
 * hidden by metadata, so no part branches on a prop or renders literal text.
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
import { ShadcnToastAction } from '../src/parts/toast-action/index.tsx'
import { ShadcnToastClose } from '../src/parts/toast-close/index.tsx'
import { ShadcnToastDescription } from '../src/parts/toast-description/index.tsx'
import { ShadcnToastTitle } from '../src/parts/toast-title/index.tsx'
import toastPart, { ShadcnToast } from '../src/parts/toast/index.tsx'

/** Parts after the split; each must exist and be a clean escape leaf. */
const LEAF_PARTS = [
  'shadcn:toast',
  'shadcn:toast-title',
  'shadcn:toast-description',
  'shadcn:toast-action',
  'shadcn:toast-close'
]

/** Temporary project that enables the shadcn plugin. */
let projectRoot = ''

/** Scanned project. */
let project: IProject

/** Mounted React roots, unmounted after each test. */
const mounts: { readonly container: HTMLElement; readonly root: Root }[] = []

beforeAll(async () => {
  projectRoot = mkdtempSync(join(tmpdir(), 'toast-split-'))
  writeFileSync(
    join(projectRoot, 'part.project.json'),
    JSON.stringify({ org: 'acme', project: 'toasts' })
  )
  writeFileSync(
    join(projectRoot, 'part.config.ts'),
    `import { defineProjectConfig } from '@migaia/part-host'\nexport default defineProjectConfig({ plugins: ['shadcn'] })\n`
  )
  project = await scanProject(projectRoot)
})

afterAll(() => {
  if (projectRoot !== '') rmSync(projectRoot, { recursive: true, force: true })
})

afterEach(() => {
  vi.useRealTimers()
  for (const mount of mounts.splice(0)) {
    act(() => {
      mount.root.unmount()
    })
    mount.container.remove()
  }
})

/** Mounts `element` in the test document. */
function mount(element: ReactElement): void {
  /** Mount container. */
  const container = testDomWindow.document.createElement('div')
  testDomWindow.document.body.appendChild(container)
  /** React root. */
  const root = createRoot(container)
  act(() => {
    root.render(element)
  })
  mounts.push({ container, root })
}

/** First element matching `selector` in the test document. */
function one(selector: string): HTMLElement | null {
  return testDomWindow.document.querySelector<HTMLElement>(selector)
}

/** Sends a pointer press at `downX` and a release at `upX` to `element`. */
function swipe(element: HTMLElement | null, downX: number, upX: number): void {
  act(() => {
    element?.dispatchEvent(
      new testDomWindow.MouseEvent('pointerdown', { clientX: downX, bubbles: true })
    )
    element?.dispatchEvent(
      new testDomWindow.MouseEvent('pointerup', { clientX: upX, bubbles: true })
    )
  })
}

describe('split leaf parts', () => {
  it('exist as clean escape leaves', () => {
    /** Findings of every plugin part. */
    const findings: IFinding[] = []
    checkEscapeLeaves(project, findings)
    /** Part ids the project declares. */
    const declared = new Set([...project.units.values()].map((unit) => unit.id))
    expect(LEAF_PARTS.filter((id) => !declared.has(id))).toEqual([])
    expect(
      findings
        .filter((finding) => LEAF_PARTS.some((id) => finding.address === `part:${id}`))
        .map((finding) => finding.message)
    ).toEqual([])
  })

  it('composes a toast that dismisses on its timer, its close part and a swipe', () => {
    vi.useFakeTimers()
    /** Dismiss listener. */
    const onDismiss = vi.fn()
    /** Open-state listener. */
    const onOpenChange = vi.fn()
    /** Action listener. */
    const onPress = vi.fn()
    mount(
      h(
        ShadcnToast,
        {
          variant: 'success',
          position: 'top-right',
          duration: 1500,
          onDismiss,
          onOpenChange
        },
        h(ShadcnToastTitle, { text: 'Saved' }),
        h(ShadcnToastDescription, { text: 'Record stored' }),
        h(ShadcnToastAction, { text: 'Undo', onPress }),
        h(ShadcnToastClose, { ariaLabel: 'Dismiss' })
      )
    )
    /** Toast root. */
    const toast = one('[data-slot="toast"]')
    expect(toast?.getAttribute('data-variant')).toBe('success')
    expect(toast?.getAttribute('data-position')).toBe('top-right')
    expect(one('[data-slot="toast-title"]')?.textContent).toBe('Saved')
    expect(one('[data-slot="toast-description"]')?.textContent).toBe('Record stored')
    act(() => {
      one('[data-slot="toast-action"]')?.click()
    })
    expect(onPress).toHaveBeenCalledTimes(1)
    expect(onDismiss).not.toHaveBeenCalled()
    act(() => {
      vi.advanceTimersByTime(1500)
    })
    expect(onDismiss).toHaveBeenCalledTimes(1)
    act(() => {
      one('[data-slot="toast-close"]')?.click()
    })
    expect(one('[data-slot="toast-close"]')?.getAttribute('aria-label')).toBe('Dismiss')
    expect(onDismiss).toHaveBeenCalledTimes(2)
    swipe(toast, 20, 90)
    swipe(toast, 20, 40)
    expect(onDismiss).toHaveBeenCalledTimes(3)
    expect(onOpenChange.mock.calls).toEqual([[false], [false], [false]])
  })

  it('keeps a closed or sticky toast still', () => {
    vi.useFakeTimers()
    /** Dismiss listener. */
    const onDismiss = vi.fn()
    mount(h(ShadcnToast, { open: false, duration: 100, onDismiss }))
    expect(one('[data-slot="toast"]')?.hidden).toBe(true)
    act(() => {
      vi.advanceTimersByTime(500)
    })
    mount(h(ShadcnToast, { testId: 'sticky', swipeToDismiss: false, onDismiss }))
    swipe(one('[data-testid="sticky"]'), 10, 120)
    expect(onDismiss).not.toHaveBeenCalled()
    expect(Object.keys(toastPart.props).sort()).toEqual([
      'className',
      'duration',
      'open',
      'position',
      'swipeToDismiss',
      'testId',
      'variant'
    ])
  })

  it('keeps its dismiss timer when only the listener identity changes', () => {
    vi.useFakeTimers()
    /** Dismiss calls, from whichever listener was current. */
    const calls: string[] = []
    /** Mount container. */
    const container = testDomWindow.document.createElement('div')
    testDomWindow.document.body.appendChild(container)
    /** React root. */
    const root = createRoot(container)
    mounts.push({ container, root })
    for (let step = 0; step < 5; step += 1) {
      act(() => {
        root.render(h(ShadcnToast, { duration: 100, onDismiss: () => calls.push(String(step)) }))
      })
      act(() => {
        vi.advanceTimersByTime(40)
      })
    }
    expect(calls).toEqual(['2'])
  })
})
