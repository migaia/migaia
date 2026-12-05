/**
 * The collapsible parts open and close without measuring layout: mounting an open collapsible reads
 * no element size, so a page with many open sections (the editor inspector) does not force a layout
 * per section on first render. The trigger names the content it controls and says whether it is
 * open, every part carries the open state, a disabled collapsible does not toggle, and a controlled
 * collapsible shows what its `open` prop says.
 */
import './dom-setup.ts'
import { act, createElement as h, type ReactElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { testDomWindow } from './dom-setup.ts'
import { ShadcnCollapsibleContent } from '../src/parts/collapsible-content/index.tsx'
import { ShadcnCollapsibleTrigger } from '../src/parts/collapsible-trigger/index.tsx'
import { ShadcnCollapsible } from '../src/parts/collapsible/index.tsx'

/** Mounted roots removed after each test. */
const mounts: { readonly container: HTMLElement; readonly root: Root }[] = []

afterEach(() => {
  for (const { container, root } of mounts.splice(0)) {
    act(() => {
      root.unmount()
    })
    container.remove()
  }
  vi.restoreAllMocks()
})

/** Renders `element` into a fresh container attached to the document. */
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

/** Collapsible with a trigger and a paragraph body, given root props `props`. */
function collapsible(props: Record<string, unknown>): ReactElement {
  return h(
    ShadcnCollapsible,
    props,
    h(ShadcnCollapsibleTrigger, { text: 'Details' }),
    h(ShadcnCollapsibleContent, null, h('p', null, 'body'))
  )
}

describe('light collapsible', () => {
  it('mounts open content without reading any element size', () => {
    /** Size reads during mount. */
    const sizeReads = vi.spyOn(testDomWindow.Element.prototype, 'getBoundingClientRect')
    /** Open collapsible. */
    const host = mount(collapsible({ defaultOpen: true }))
    expect(host.querySelector('p')?.textContent).toBe('body')
    expect(sizeReads).not.toHaveBeenCalled()
  })

  it('names the controlled content on the trigger and marks every part open or closed', () => {
    /** Closed collapsible. */
    const host = mount(collapsible({ defaultOpen: false }))
    /** Trigger button. */
    const trigger = host.querySelector<HTMLElement>('[data-slot="collapsible-trigger"]')
    expect([
      trigger?.getAttribute('aria-expanded'),
      trigger?.getAttribute('data-state'),
      host.querySelector('[data-slot="collapsible"]')?.getAttribute('data-state')
    ]).toEqual(['false', 'closed', 'closed'])
    act(() => {
      trigger?.click()
    })
    /** Content region shown after the press. */
    const content = host.querySelector('[data-slot="collapsible-content"]')
    expect([
      trigger?.getAttribute('aria-expanded'),
      trigger?.getAttribute('aria-controls'),
      content?.getAttribute('data-state')
    ]).toEqual(['true', content?.id, 'open'])
    expect(content?.id).not.toBe('')
  })

  it('ignores presses while disabled', () => {
    /** Change listener. */
    const onOpenChange = vi.fn()
    /** Disabled collapsible. */
    const host = mount(collapsible({ disabled: true, onOpenChange }))
    /** Trigger button. */
    const trigger = host.querySelector<HTMLButtonElement>('[data-slot="collapsible-trigger"]')
    act(() => {
      trigger?.click()
    })
    expect([trigger?.disabled, onOpenChange.mock.calls, host.querySelector('p')]).toEqual([
      true,
      [],
      null
    ])
  })

  it('shows what a controlled open prop says and only reports the request', () => {
    /** Change listener. */
    const onOpenChange = vi.fn()
    /** Controlled closed collapsible. */
    const host = mount(collapsible({ open: false, onOpenChange }))
    act(() => {
      host.querySelector<HTMLElement>('[data-slot="collapsible-trigger"]')?.click()
    })
    expect([onOpenChange.mock.calls, host.querySelector('p')]).toEqual([[[true]], null])
  })
})
