/**
 * `shadcn:radio-card` is a radio option drawn as a card: a Radix radio item whose content metadata
 * composes, such as a title and a description. It sits in `shadcn:radio-group`, which owns the
 * selected value and reports `change`, so the console preset picker needs no wrapper part.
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
import { ShadcnRadioGroup } from '../src/parts/radio-group/index.tsx'
import radioCardPart, { ShadcnRadioCard } from '../src/parts/radio-card/index.tsx'

/** Temporary project that enables only the shadcn plugin. */
let root = ''

/** Scanned project. */
let project: IProject

/** Mounted React roots, unmounted after each test. */
const mounts: { readonly container: HTMLElement; readonly root: Root }[] = []

beforeAll(async () => {
  root = mkdtempSync(join(tmpdir(), 'radio-card-'))
  writeFileSync(join(root, 'part.project.json'), JSON.stringify({ org: 'acme', project: 'cards' }))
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

describe('radio card', () => {
  it('is a clean escape leaf that holds composed content', () => {
    /** Findings of every plugin part. */
    const findings: IFinding[] = []
    checkEscapeLeaves(project, findings)
    expect([...project.units.values()].some((unit) => unit.id === 'shadcn:radio-card')).toBe(true)
    expect(
      findings
        .filter((finding) => finding.address === 'part:shadcn:radio-card')
        .map((finding) => finding.message)
    ).toEqual([])
    expect((radioCardPart as unknown as { container?: boolean }).container).toBe(true)
  })

  it('marks the selected card and reports a picked one through the group', () => {
    /** Change listener. */
    const onChange = vi.fn()
    /** Host element. */
    const host = mount(
      h(
        ShadcnRadioGroup,
        { value: 'a', onChange },
        h(ShadcnRadioCard, { value: 'a', className: 'card' }, h('b', null, 'Admin')),
        h(ShadcnRadioCard, { value: 'b', className: 'card' }, h('b', null, 'Shop')),
        h(ShadcnRadioCard, { value: 'c', className: 'card', disabled: true }, h('b', null, 'Off'))
      )
    )
    /** Rendered cards. */
    const cards = [...host.querySelectorAll('[data-slot="radio-card"]')]
    expect(
      cards.map((card) => [
        card.getAttribute('role'),
        card.getAttribute('aria-checked'),
        card.getAttribute('data-state'),
        card.textContent,
        card.classList.contains('card')
      ])
    ).toEqual([
      ['radio', 'true', 'checked', 'Admin', true],
      ['radio', 'false', 'unchecked', 'Shop', true],
      ['radio', 'false', 'unchecked', 'Off', true]
    ])
    act(() => {
      ;(cards[1] as HTMLElement).click()
      ;(cards[2] as HTMLElement).click()
    })
    expect(onChange.mock.calls).toEqual([['b']])
  })
})
