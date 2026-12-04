/**
 * A crumb with `href` is a real link: a plain click reports `navigate` and stays in the app, while
 * a modified or middle click keeps the browser default, such as opening a new tab. `current` marks
 * the crumb of the page being shown. The console breadcrumb trail relies on both.
 */
import './dom-setup.ts'
import { act, createElement as h } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { testDomWindow } from './dom-setup.ts'
import breadcrumbItemPart, { ShadcnBreadcrumbItem } from '../src/parts/breadcrumb-item/index.tsx'

/** Mounted React roots, unmounted after each test. */
const mounts: { readonly container: HTMLElement; readonly root: Root }[] = []

/** Mounts `element` into a fresh container and returns the container. */
function mount(element: ReturnType<typeof h>): HTMLElement {
  /** Host element. */
  const container = testDomWindow.document.createElement('div')
  testDomWindow.document.body.append(container)
  /** React root. */
  const root = createRoot(container)
  act(() => root.render(element))
  mounts.push({ container, root })
  return container
}

/** Dispatches a click with `init` on `target` and returns whether the default was prevented. */
function click(target: Element | null, init: MouseEventInit): boolean {
  /** Click event. */
  const event = new testDomWindow.MouseEvent('click', { bubbles: true, cancelable: true, ...init })
  act(() => {
    target?.dispatchEvent(event)
  })
  return event.defaultPrevented
}

afterEach(() => {
  for (const { container, root } of mounts.splice(0)) {
    act(() => root.unmount())
    container.remove()
  }
})

describe('breadcrumb item links', () => {
  it('declares href and current props', () => {
    expect([breadcrumbItemPart.props.href, breadcrumbItemPart.props.current]).toEqual([
      'string',
      'boolean'
    ])
  })

  it('renders a link that reports a plain click and lets modified clicks through', () => {
    /** Navigation listener. */
    const onNavigate = vi.fn()
    /** Host element. */
    const host = mount(
      h(ShadcnBreadcrumbItem, { href: '/t/acme', text: 'Acme', current: true, onNavigate })
    )
    /** Crumb link. */
    const link = host.querySelector('[data-slot="breadcrumb-item"] > a')
    expect([link?.getAttribute('href'), link?.getAttribute('aria-current')]).toEqual([
      '/t/acme',
      'page'
    ])
    expect(click(link, { button: 0 })).toBe(true)
    expect(click(link, { button: 0, metaKey: true })).toBe(false)
    expect(click(link, { button: 0, ctrlKey: true })).toBe(false)
    expect(click(link, { button: 1 })).toBe(false)
    expect(onNavigate.mock.calls).toEqual([['/t/acme']])
  })

  it('reports value over href and keeps a button without href', () => {
    /** Navigation listener. */
    const onNavigate = vi.fn()
    /** Host element. */
    const host = mount(
      h(
        'ol',
        null,
        h(ShadcnBreadcrumbItem, { href: '/a', value: 'a-id', text: 'A', onNavigate }),
        h(ShadcnBreadcrumbItem, { value: 'b', text: 'B', onNavigate })
      )
    )
    click(host.querySelector('a'), { button: 0 })
    click(host.querySelector('button'), { button: 0 })
    expect(onNavigate.mock.calls).toEqual([['a-id'], ['b']])
    expect(host.querySelector('button')?.hasAttribute('aria-current')).toBe(false)
  })
})
