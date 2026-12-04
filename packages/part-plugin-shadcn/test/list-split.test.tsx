/**
 * List parts follow the shadcn composition: a root part holds the selected value, and metadata
 * composes one item part per entry through a `template`. No list part takes an `items` array and
 * maps it to JSX.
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
import { ShadcnTabsContent } from '../src/parts/tabs-content/index.tsx'
import { ShadcnTabsList } from '../src/parts/tabs-list/index.tsx'
import { ShadcnTabsTrigger } from '../src/parts/tabs-trigger/index.tsx'
import tabsPart, { ShadcnTabs } from '../src/parts/tabs/index.tsx'

/** List parts after the split; each must exist and be a clean escape leaf. */
const LIST_PARTS = ['shadcn:tabs', 'shadcn:tabs-list', 'shadcn:tabs-trigger', 'shadcn:tabs-content']

/** Temporary project that enables the shadcn plugin. */
let projectRoot = ''

/** Scanned project. */
let project: IProject

/** Mounted React roots, unmounted after each test. */
const mounts: { readonly container: HTMLElement; readonly root: Root }[] = []

beforeAll(async () => {
  projectRoot = mkdtempSync(join(tmpdir(), 'list-split-'))
  writeFileSync(
    join(projectRoot, 'part.project.json'),
    JSON.stringify({ org: 'acme', project: 'lists' })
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

/** Elements matching `selector` in the test document. */
function all(selector: string): HTMLElement[] {
  return [...testDomWindow.document.querySelectorAll<HTMLElement>(selector)]
}

/** Presses the pointer on `element` the way Radix tab triggers listen for it. */
function press(element: HTMLElement | undefined): void {
  act(() => {
    element?.dispatchEvent(
      new testDomWindow.PointerEvent('pointerdown', { bubbles: true, button: 0, ctrlKey: false })
    )
    element?.dispatchEvent(new testDomWindow.MouseEvent('mousedown', { bubbles: true, button: 0 }))
  })
}

describe('list parts', () => {
  it('exist as clean escape leaves and take no item arrays', () => {
    /** Findings of every plugin part. */
    const findings: IFinding[] = []
    checkEscapeLeaves(project, findings)
    /** Part ids the project declares. */
    const declared = new Set([...project.units.values()].map((unit) => unit.id))
    expect(LIST_PARTS.filter((id) => !declared.has(id))).toEqual([])
    expect(
      findings
        .filter((finding) => LIST_PARTS.some((id) => finding.address === `part:${id}`))
        .map((finding) => finding.message)
    ).toEqual([])
    /** Props the tabs root declares. */
    const tabProps = Object.keys(tabsPart.props)
    expect(tabProps.filter((name) => name === 'items' || name === 'tabs')).toEqual([])
  })

  it('renders composed tab triggers and the panel of the selected value', () => {
    mount(
      h(
        ShadcnTabs,
        { value: 'b' },
        h(
          ShadcnTabsList,
          null,
          h(ShadcnTabsTrigger, { value: 'a', text: 'Alpha' }),
          h(ShadcnTabsTrigger, { value: 'b', text: 'Beta' })
        ),
        h(ShadcnTabsContent, { value: 'a' }, h('i', { id: 'panel-a' }, 'A')),
        h(ShadcnTabsContent, { value: 'b' }, h('i', { id: 'panel-b' }, 'B'))
      )
    )
    /** Tab triggers. */
    const tabs = all('[role="tab"]')
    expect(tabs.map((tab) => tab.textContent)).toEqual(['Alpha', 'Beta'])
    expect(tabs[1]?.getAttribute('aria-selected')).toBe('true')
    expect(all('#panel-b')).toHaveLength(1)
    expect(all('#panel-a')).toHaveLength(0)
  })

  it('reports the value of a pressed tab', () => {
    /** Change listener. */
    const onChange = vi.fn()
    mount(
      h(
        ShadcnTabs,
        { value: 'a', onChange },
        h(
          ShadcnTabsList,
          null,
          h(ShadcnTabsTrigger, { value: 'a', text: 'Alpha' }),
          h(ShadcnTabsTrigger, { value: 'b', text: 'Beta' })
        )
      )
    )
    press(all('[role="tab"]')[1])
    expect(onChange).toHaveBeenCalledWith('b')
  })
})
