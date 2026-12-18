/**
 * A checkbox may say what its option is for. The whole row toggles it, its name stays the label
 * alone, and the purpose is its description for assistive technology.
 */
import { testDomWindow } from './dom-setup.ts'
import { act, createElement as h } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import checkboxPart, { ShadcnCheckbox } from '../src/parts/checkbox/index.tsx'

/** Mounted React roots, unmounted after each test. */
const mounts: { readonly container: HTMLElement; readonly root: Root }[] = []

afterEach(() => {
  for (const mounted of mounts.splice(0)) {
    act(() => mounted.root.unmount())
    mounted.container.remove()
  }
})

describe('checkbox with a description', () => {
  it('names the box by its label, describes it and toggles from the whole row', () => {
    const onChange = vi.fn()
    const container = testDomWindow.document.createElement('div') as unknown as HTMLElement
    testDomWindow.document.body.append(container as never)
    const root = createRoot(container)
    mounts.push({ container, root })
    act(() =>
      root.render(
        h(ShadcnCheckbox, {
          label: 'Motion',
          description: 'Entrance and scroll animation',
          checked: false,
          onChange
        })
      )
    )
    const box = container.querySelector('[role="checkbox"]')
    const textOf = (id: string | null | undefined) =>
      container.querySelector(`[id="${id ?? ''}"]`)?.textContent
    expect(textOf(box?.getAttribute('aria-labelledby'))).toBe('Motion')
    expect(textOf(box?.getAttribute('aria-describedby'))).toBe('Entrance and scroll animation')
    act(() => container.querySelector('label')?.click())
    expect(onChange).toHaveBeenCalledWith(true)
  })

  it('declares the prop and the style that draws it', () => {
    expect(checkboxPart.props).toHaveProperty('description')
    expect(checkboxPart.styles).toContain('shadcn:check-item')
  })
})
