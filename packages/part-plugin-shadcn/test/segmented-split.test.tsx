/**
 * A segmented control is `shadcn:segmented` around one `shadcn:segment` per option, usually from a
 * template over the option rows. The control shares the selected value; a segment marks itself
 * pressed when it holds that value and reports its own value on every press.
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
import { ShadcnSegment } from '../src/parts/segment/index.tsx'
import { ShadcnSegmented } from '../src/parts/segmented/index.tsx'

/** Parts of the segmented control; each must exist and be a clean escape leaf. */
const SEGMENTED_PARTS = ['shadcn:segmented', 'shadcn:segment']

/** Temporary project that enables the shadcn plugin. */
let projectRoot = ''

/** Scanned project. */
let project: IProject

/** Mounted React roots, unmounted after each test. */
const mounts: { readonly container: HTMLElement; readonly root: Root }[] = []

beforeAll(async () => {
  projectRoot = mkdtempSync(join(tmpdir(), 'segmented-split-'))
  writeFileSync(
    join(projectRoot, 'part.project.json'),
    JSON.stringify({ org: 'acme', project: 'segments' })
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

/** Segment buttons in document order as `[text, aria-pressed, disabled]`. */
function segments(): (string | boolean | null)[][] {
  return [...testDomWindow.document.querySelectorAll('[data-slot="segment"]')].map((el) => [
    el.textContent,
    el.getAttribute('aria-pressed'),
    (el as HTMLButtonElement).disabled
  ])
}

/** Clicks the segment whose text is `text`. */
function press(text: string): void {
  /** Matching segment. */
  const target = [...testDomWindow.document.querySelectorAll('[data-slot="segment"]')].find(
    (el) => el.textContent === text
  ) as HTMLButtonElement
  act(() => {
    target.click()
  })
}

describe('segmented control', () => {
  it('exists as clean escape leaves', () => {
    /** Findings of every plugin part. */
    const findings: IFinding[] = []
    checkEscapeLeaves(project, findings)
    /** Part ids the project declares. */
    const declared = new Set([...project.units.values()].map((unit) => unit.id))
    expect(SEGMENTED_PARTS.filter((id) => !declared.has(id))).toEqual([])
    expect(
      findings
        .filter((finding) => SEGMENTED_PARTS.some((id) => finding.address === `part:${id}`))
        .map((finding) => finding.message)
    ).toEqual([])
  })

  it('names the group and presses the segment holding the value', () => {
    mount(
      h(
        ShadcnSegmented,
        { value: 'grid', ariaLabel: 'View', testId: 'seg' },
        h(ShadcnSegment, { value: 'list', text: 'List' }),
        h(ShadcnSegment, { value: 'grid', text: 'Grid' }),
        h(ShadcnSegment, { value: 'map', text: 'Map', disabled: true })
      )
    )
    /** Group element. */
    const group = testDomWindow.document.querySelector('[data-testid="seg"]')
    expect([group?.getAttribute('role'), group?.getAttribute('aria-label')]).toEqual([
      'group',
      'View'
    ])
    expect(segments()).toEqual([
      ['List', 'false', false],
      ['Grid', 'true', false],
      ['Map', 'false', true]
    ])
  })

  it('reports the pressed segment value, including the active one', () => {
    /** Change listener. */
    const onChange = vi.fn()
    mount(
      h(
        ShadcnSegmented,
        { value: 'grid', onChange },
        h(ShadcnSegment, { value: 'list', text: 'List' }),
        h(ShadcnSegment, { value: 'grid', text: 'Grid' })
      )
    )
    press('List')
    press('Grid')
    expect(onChange.mock.calls).toEqual([['list'], ['grid']])
  })

  it('presses nothing outside a segmented control', () => {
    mount(h(ShadcnSegment, { value: '', text: 'Alone' }))
    expect(segments()).toEqual([['Alone', 'false', false]])
  })
})
