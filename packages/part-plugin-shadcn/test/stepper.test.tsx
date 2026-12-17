/**
 * A stepper is composed like tabs: `shadcn:stepper` holds the current step and reports `change`;
 * `shadcn:stepper-list` is the named navigation; each `shadcn:stepper-step` takes its state from
 * the stepper and links to the previous step with a connector; each `shadcn:stepper-panel` stays
 * mounted and shows only for the current step, so form fields in other steps keep their values.
 * Every node is rendered inside a `display: contents` wrapper as the platform does, so no part may
 * depend on sibling position.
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
import { ShadcnStepper } from '../src/parts/stepper/index.tsx'
import { ShadcnStepperList } from '../src/parts/stepper-list/index.tsx'
import { ShadcnStepperPanel } from '../src/parts/stepper-panel/index.tsx'
import { ShadcnStepperStep } from '../src/parts/stepper-step/index.tsx'

/** Parts of the stepper; each must exist and be a clean escape leaf. */
const STEPPER_PARTS = [
  'shadcn:stepper',
  'shadcn:stepper-list',
  'shadcn:stepper-step',
  'shadcn:stepper-panel'
]

/** Temporary project that enables only the shadcn plugin. */
let projectRoot = ''

/** Scanned project. */
let project: IProject

/** Mounted React roots, unmounted after each test. */
const mounts: { readonly container: HTMLElement; readonly root: Root }[] = []

beforeAll(async () => {
  projectRoot = mkdtempSync(join(tmpdir(), 'stepper-'))
  writeFileSync(
    join(projectRoot, 'part.project.json'),
    JSON.stringify({ org: 'acme', project: 'steps' })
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
  for (const entry of mounts.splice(0)) {
    act(() => {
      entry.root.unmount()
    })
    entry.container.remove()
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

/** Wraps `child` in a `display: contents` element, as the platform wraps every node. */
function node(child: ReactElement): ReactElement {
  return h('div', { style: { display: 'contents' }, 'data-node': '' }, child)
}

/** Four wrapped steps; step 4 is disabled by metadata. */
function steps(): ReactElement[] {
  return [
    node(h(ShadcnStepperStep, { step: 1, label: 'Basics', description: 'Name it', testId: 's1' })),
    node(h(ShadcnStepperStep, { step: 2, label: 'Preset', testId: 's2' })),
    node(h(ShadcnStepperStep, { step: 3, label: 'Toolchain', testId: 's3' })),
    node(h(ShadcnStepperStep, { step: 4, label: 'Styles', testId: 's4' }))
  ]
}

/** Mounts a stepper on `value` with a list of four steps and one panel per step. */
function mountStepper(props: Record<string, unknown>): HTMLElement {
  return mount(
    h(
      ShadcnStepper,
      { testId: 'wiz', ...props },
      node(h(ShadcnStepperList, { ariaLabel: 'Create project', testId: 'wiz-list' }, ...steps())),
      ...[1, 2, 3, 4].map((step) =>
        node(
          h(
            ShadcnStepperPanel,
            { step, testId: `p${step}`, className: 'flex' },
            h('input', { name: `f${step}`, defaultValue: `v${step}` })
          )
        )
      )
    )
  )
}

/** Clicks the element whose test id is `testId`. */
function press(host: HTMLElement, testId: string): void {
  /** Target button. */
  const target = host.querySelector<HTMLButtonElement>(`[data-testid="${testId}"]`)
  act(() => {
    target?.click()
  })
}

describe('stepper', () => {
  it('exists as clean escape leaves', () => {
    /** Findings of every plugin part. */
    const findings: IFinding[] = []
    checkEscapeLeaves(project, findings)
    /** Part ids the project declares. */
    const declared = new Set([...project.units.values()].map((unit) => unit.id))
    expect(STEPPER_PARTS.filter((id) => !declared.has(id))).toEqual([])
    expect(
      findings
        .filter((finding) => STEPPER_PARTS.some((id) => finding.address === `part:${id}`))
        .map((finding) => finding.message)
    ).toEqual([])
  })

  it('renders a named navigation list of steps', () => {
    /** Host element. */
    const host = mountStepper({ value: 2, orientation: 'vertical' })
    /** Navigation landmark. */
    const nav = host.querySelector('[data-testid="wiz-list"]')
    expect([
      nav?.tagName,
      nav?.getAttribute('aria-label'),
      host.querySelector('[data-testid="wiz"]')?.getAttribute('data-orientation'),
      nav?.querySelectorAll('[role="list"] [role="listitem"] button').length
    ]).toEqual(['NAV', 'Create project', 'vertical', 4])
  })

  it('derives each step state from the current step and locks steps ahead', () => {
    /** Host element. */
    const host = mountStepper({ value: 2 })
    expect(
      [1, 2, 3, 4].map((step) => {
        /** Step button. */
        const button = host.querySelector<HTMLButtonElement>(`[data-testid="s${step}"]`)
        return [
          button?.getAttribute('data-state'),
          button?.getAttribute('aria-current'),
          button?.disabled,
          button?.querySelector('[data-slot="stepper-number"]')?.textContent,
          button?.querySelector('[data-slot="stepper-label"]')?.textContent
        ]
      })
    ).toEqual([
      ['complete', null, false, '1', 'Basics'],
      ['current', 'step', false, '2', 'Preset'],
      ['upcoming', null, true, '3', 'Toolchain'],
      ['upcoming', null, true, '4', 'Styles']
    ])
  })

  it('opens steps ahead when the flow is not linear', () => {
    /** Host element. */
    const host = mountStepper({ value: 1, linear: false })
    expect(host.querySelector<HTMLButtonElement>('[data-testid="s4"]')?.disabled).toBe(false)
  })

  it('joins each step to the previous one with a connector that fills once reached', () => {
    /** Host element. */
    const host = mountStepper({ value: 3 })
    expect(
      [1, 2, 3, 4].map((step) => {
        /** Item of the step. */
        const item = host.querySelector(`[data-testid="s${step}"]`)?.closest('[role="listitem"]')
        return (
          item?.querySelector('[data-slot="stepper-separator"]')?.getAttribute('data-state') ?? null
        )
      })
    ).toEqual([null, 'complete', 'complete', 'upcoming'])
  })

  it('reports change with the pressed step, never for the current or a locked one', () => {
    /** Change listener. */
    const onChange = vi.fn()
    /** Host element. */
    const host = mountStepper({ value: 2, onChange })
    for (const id of ['s1', 's2', 's3']) press(host, id)
    expect(onChange.mock.calls).toEqual([[1]])
  })

  it('keeps every panel mounted and shows only the current one, linked to its step', () => {
    /** Host element. */
    const host = mountStepper({ value: 2 })
    expect(
      [1, 2, 3, 4].map((step) => {
        /** Panel of the step. */
        const panel = host.querySelector<HTMLElement>(`[data-testid="p${step}"]`)
        /** Step button the panel is labelled by. */
        const label = host.ownerDocument.getElementById(
          panel?.getAttribute('aria-labelledby') ?? ''
        )
        return [
          panel?.hidden,
          panel?.style.display,
          panel?.querySelector('input')?.value,
          label?.getAttribute('data-testid'),
          label?.getAttribute('aria-controls') === panel?.id
        ]
      })
    ).toEqual([
      [true, 'none', 'v1', 's1', true],
      [false, '', 'v2', 's2', true],
      [true, 'none', 'v3', 's3', true],
      [true, 'none', 'v4', 's4', true]
    ])
  })
})
