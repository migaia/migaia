/**
 * A stepper is `shadcn:stepper` around one `shadcn:stepper-step` per step, usually from a template
 * over rows a derive computes. The container is a named navigation list; each step is purely
 * presentational: metadata gives it its number, label, `state` and `disabled`, and the step reports
 * `press` only when it is neither disabled nor current.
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
import { ShadcnStepperStep } from '../src/parts/stepper-step/index.tsx'

/** Parts of the stepper; each must exist and be a clean escape leaf. */
const STEPPER_PARTS = ['shadcn:stepper', 'shadcn:stepper-step']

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

  it('renders a named navigation list around its composed steps', () => {
    /** Host element. */
    const host = mount(
      h(
        ShadcnStepper,
        { ariaLabel: 'Create project', orientation: 'vertical', testId: 'wiz' },
        h(ShadcnStepperStep, { index: 1, label: 'Template', state: 'complete' }),
        h(ShadcnStepperStep, { index: 2, label: 'Name', state: 'current' })
      )
    )
    /** Navigation landmark. */
    const nav = host.querySelector('[data-testid="wiz"]')
    expect([
      nav?.tagName,
      nav?.getAttribute('aria-label'),
      nav?.getAttribute('data-orientation'),
      nav?.querySelectorAll('ol > li > button').length
    ]).toEqual(['NAV', 'Create project', 'vertical', 2])
  })

  it('lays steps out horizontally by default', () => {
    /** Host element. */
    const host = mount(h(ShadcnStepper, { ariaLabel: 'Steps' }))
    expect(host.querySelector('nav')?.getAttribute('data-orientation')).toBe('horizontal')
  })

  it('marks each step with its state, current marker, number, texts and disabled flag', () => {
    /** Host element. */
    const host = mount(
      h(
        ShadcnStepper,
        { ariaLabel: 'Steps' },
        h(ShadcnStepperStep, {
          index: 1,
          label: 'Template',
          description: 'Pick a start',
          state: 'complete',
          testId: 's1'
        }),
        h(ShadcnStepperStep, { index: 2, label: 'Name', state: 'current', testId: 's2' }),
        h(ShadcnStepperStep, {
          index: 3,
          label: 'Review',
          state: 'upcoming',
          disabled: true,
          testId: 's3'
        })
      )
    )
    expect(
      [...host.querySelectorAll<HTMLButtonElement>('li > button')].map((button) => [
        button.closest('li')?.getAttribute('data-state'),
        button.getAttribute('data-testid'),
        button.getAttribute('type'),
        button.getAttribute('data-state'),
        button.getAttribute('aria-current'),
        button.disabled,
        button.querySelector('[data-slot="stepper-number"]')?.textContent,
        button.querySelector('[data-slot="stepper-label"]')?.textContent,
        button.querySelector('[data-slot="stepper-description"]')?.textContent
      ])
    ).toEqual([
      ['complete', 's1', 'button', 'complete', null, false, '1', 'Template', 'Pick a start'],
      ['current', 's2', 'button', 'current', 'step', false, '2', 'Name', ''],
      ['upcoming', 's3', 'button', 'upcoming', null, true, '3', 'Review', '']
    ])
  })

  it('reports press only for an enabled step that is not current', () => {
    /** Press listeners per step. */
    const onPress = { done: vi.fn(), here: vi.fn(), next: vi.fn(), locked: vi.fn() }
    /** Host element. */
    const host = mount(
      h(
        ShadcnStepper,
        { ariaLabel: 'Steps' },
        h(ShadcnStepperStep, {
          index: 1,
          label: 'Done',
          state: 'complete',
          testId: 'done',
          onPress: onPress.done
        }),
        h(ShadcnStepperStep, {
          index: 2,
          label: 'Here',
          state: 'current',
          testId: 'here',
          onPress: onPress.here
        }),
        h(ShadcnStepperStep, {
          index: 3,
          label: 'Next',
          state: 'upcoming',
          testId: 'next',
          onPress: onPress.next
        }),
        h(ShadcnStepperStep, {
          index: 4,
          label: 'Locked',
          state: 'upcoming',
          disabled: true,
          testId: 'locked',
          onPress: onPress.locked
        })
      )
    )
    for (const id of ['done', 'here', 'next', 'locked']) press(host, id)
    expect([
      onPress.done.mock.calls.length,
      onPress.here.mock.calls.length,
      onPress.next.mock.calls.length,
      onPress.locked.mock.calls.length
    ]).toEqual([1, 0, 1, 0])
  })
})
