/**
 * A closed select builds no option elements: only the trigger, showing the chosen option's text or
 * the placeholder, exists until the user opens the list. A page with many selects (the editor
 * inspector) then pays for one trigger per select on first render, not for every option. Opening
 * the list from the keyboard shows every option, and choosing one reports the new value.
 */
import './dom-setup.ts'
import { act, createElement as h, type ReactElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { testDomWindow } from './dom-setup.ts'
import { ShadcnSelectContent } from '../src/parts/select-content/index.tsx'
import { ShadcnSelectItem } from '../src/parts/select-item/index.tsx'
import { ShadcnSelectTrigger } from '../src/parts/select-trigger/index.tsx'
import { ShadcnSelect } from '../src/parts/select/index.tsx'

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

/** JSDOM has no scrolling; the open list scrolls its chosen option into view. */
beforeAll(() => {
  Object.defineProperty(testDomWindow.Element.prototype, 'scrollIntoView', {
    configurable: true,
    value: (): void => undefined
  })
})

/** Renders `element` into a fresh container attached to the document; returns its root. */
function mount(element: ReactElement): { readonly container: HTMLElement; readonly root: Root } {
  /** Mount container. */
  const container = testDomWindow.document.createElement('div')
  testDomWindow.document.body.appendChild(container)
  /** React root. */
  const root = createRoot(container)
  act(() => {
    root.render(element)
  })
  /** Mounted pair. */
  const mounted = { container, root }
  mounts.push(mounted)
  return mounted
}

/** Select with value `value` and options Alpha, Beta and Gamma. */
function select(value: string, onChange?: (value: string) => void): ReactElement {
  return h(
    ShadcnSelect,
    { value, onChange },
    h(ShadcnSelectTrigger, { placeholder: 'Pick', testId: 'kind' }),
    h(
      ShadcnSelectContent,
      null,
      h(ShadcnSelectItem, { value: 'a', text: 'Alpha' }),
      h(ShadcnSelectItem, { value: 'b', text: 'Beta' }),
      h(ShadcnSelectItem, { value: 'c', text: 'Gamma' })
    )
  )
}

/** The select trigger in the document. */
function trigger(): HTMLElement | null {
  return testDomWindow.document.querySelector<HTMLElement>('[data-testid="kind"]')
}

describe('light select', () => {
  it('builds no option element while closed and shows the chosen text', () => {
    /** Attribute writes during mount; React marks each option element with its slot. */
    const writes = vi.spyOn(testDomWindow.Element.prototype, 'setAttribute')
    mount(select('b'))
    expect(
      writes.mock.calls.filter(([name, value]) => name === 'data-slot' && value === 'select-item')
    ).toEqual([])
    expect(trigger()?.textContent).toBe('Beta')
  })

  it('follows a new value while closed', () => {
    /** Mounted select. */
    const mounted = mount(select('b'))
    act(() => {
      mounted.root.render(select('c'))
    })
    expect(trigger()?.textContent).toBe('Gamma')
    act(() => {
      mounted.root.render(select(''))
    })
    expect(trigger()?.textContent).toBe('Pick')
  })

  it('lists every option once opened and reports the chosen one', () => {
    /** Change listener. */
    const onChange = vi.fn()
    mount(select('b', onChange))
    act(() => {
      trigger()?.dispatchEvent(
        new testDomWindow.KeyboardEvent('keydown', { bubbles: true, key: 'Enter' })
      )
    })
    /** Options shown in the open list. */
    const options = [...testDomWindow.document.querySelectorAll<HTMLElement>('[role="option"]')]
    expect(options.map((option) => option.textContent)).toEqual(['Alpha', 'Beta', 'Gamma'])
    act(() => {
      options[2]?.click()
    })
    expect(onChange.mock.calls).toEqual([['c']])
  })
})
