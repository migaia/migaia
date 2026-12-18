/**
 * A navigation row is put together by metadata: `shadcn:nav-item` is only its link (it marks the
 * current page and hands a plain click to `press`, so the app navigates without a page load while a
 * modified click still opens a new tab) and `shadcn:nav-toggle` only the button that opens a group.
 * The `shadcn:nav-row` and `shadcn:nav-group-row` fragments fill them with a glyph, a label and a
 * count or chevron, each a node of its own.
 */
import './dom-setup.ts'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { act, createElement as h } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { checkEscapeLeaves, scanProject, type IFinding, type IProject } from '@migaia/part-host'
import { testDomWindow } from './dom-setup.ts'
import { ShadcnNavItem } from '../src/parts/nav-item/index.tsx'
import { ShadcnNavToggle } from '../src/parts/nav-toggle/index.tsx'

/** Temporary project that enables only the shadcn plugin. */
let root = ''

/** Scanned project. */
let project: IProject

/** Mounted React roots, unmounted after each test. */
const mounts: { readonly container: HTMLElement; readonly root: Root }[] = []

beforeAll(async () => {
  root = mkdtempSync(join(tmpdir(), 'nav-item-'))
  writeFileSync(join(root, 'part.project.json'), JSON.stringify({ org: 'acme', project: 'nav' }))
  writeFileSync(
    join(root, 'part.config.ts'),
    `import { defineProjectConfig } from '@migaia/part-host'\nexport default defineProjectConfig({ plugins: ['shadcn'] })\n`
  )
  project = await scanProject(root)
})

afterAll(() => {
  if (root !== '') rmSync(root, { recursive: true, force: true })
})

afterEach(() => {
  for (const mounted of mounts.splice(0)) {
    act(() => mounted.root.unmount())
    mounted.container.remove()
  }
})

/** Mounts `element` into a fresh container and returns the container. */
function mount(element: ReturnType<typeof h>): HTMLElement {
  /** Host element. */
  const container = testDomWindow.document.createElement('div')
  testDomWindow.document.body.append(container)
  /** React root. */
  const reactRoot = createRoot(container)
  act(() => reactRoot.render(element))
  mounts.push({ container, root: reactRoot })
  return container
}

describe('nav item', () => {
  it('is two clean escape leaves', () => {
    /** Findings of every plugin part. */
    const findings: IFinding[] = []
    checkEscapeLeaves(project, findings)
    /** Ids of the scanned parts. */
    const ids = new Set([...project.units.values()].map((unit) => unit.id))
    expect([ids.has('shadcn:nav-item'), ids.has('shadcn:nav-toggle')]).toEqual([true, true])
    expect(
      findings
        .filter((finding) =>
          ['part:shadcn:nav-item', 'part:shadcn:nav-toggle'].includes(finding.address ?? '')
        )
        .map((finding) => finding.message)
    ).toEqual([])
  })

  it('links to its page, marks the current one and hands a plain click to press', () => {
    /** Press listener of the current row. */
    const onPress = vi.fn()
    /** Host element. */
    const host = mount(
      h(
        'nav',
        null,
        h(ShadcnNavItem, { href: '/t/a', current: true, onPress }, 'Overview'),
        h(ShadcnNavItem, { href: '/t/a/members' }, 'Members')
      )
    )
    /** Rendered rows. */
    const rows = [...host.querySelectorAll('[data-slot="nav-item"]')]
    expect(
      rows.map((row) => [
        row.tagName,
        row.getAttribute('href'),
        row.getAttribute('aria-current'),
        row.textContent
      ])
    ).toEqual([
      ['A', '/t/a', 'page', 'Overview'],
      ['A', '/t/a/members', null, 'Members']
    ])
    /** Plain click on the current row. */
    const plain = new testDomWindow.MouseEvent('click', { bubbles: true, cancelable: true })
    act(() => {
      rows[0]!.dispatchEvent(plain)
    })
    expect(plain.defaultPrevented).toBe(true)
    /** Click with the platform modifier, which the browser turns into a new tab. */
    const modified = new testDomWindow.MouseEvent('click', {
      bubbles: true,
      cancelable: true,
      metaKey: true
    })
    act(() => {
      rows[0]!.dispatchEvent(modified)
    })
    expect(modified.defaultPrevented).toBe(false)
    expect(onPress).toHaveBeenCalledTimes(1)
  })

  it('opens and closes a group as a toggle button', () => {
    /** Press listener. */
    const onPress = vi.fn()
    /** Host element. */
    const host = mount(h(ShadcnNavToggle, { expanded: false, onPress }, 'Theme'))
    /** The row. */
    const row = host.querySelector('[data-slot="nav-toggle"]') as HTMLElement
    expect([row.tagName, row.getAttribute('type'), row.getAttribute('aria-expanded')]).toEqual([
      'BUTTON',
      'button',
      'false'
    ])
    act(() => row.click())
    expect(onPress).toHaveBeenCalledTimes(1)
  })

  it('fills each row from a fragment whose glyph, label and count are nodes of their own', () => {
    /** Parts of a fragment, the root first. */
    const partsOf = (id: string) => {
      const root = project.fragments.get(id)?.definition.root
      return [root?.part, ...(root?.children ?? []).map((child) => child.part)]
    }
    expect(partsOf('shadcn:nav-row')).toEqual([
      'shadcn:nav-item',
      'shadcn:icon',
      'shadcn:text',
      'shadcn:text'
    ])
    expect(partsOf('shadcn:nav-group-row')).toEqual([
      'shadcn:nav-toggle',
      'shadcn:icon',
      'shadcn:text',
      'shadcn:icon'
    ])
  })
})
