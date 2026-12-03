/**
 * A layout region keeps the cells it was given: content taller than its rows scrolls inside the
 * region instead of spilling over the regions below it. A grid item only shrinks below its content
 * with `min-h-0`, and only scrolls with `overflow-auto`.
 */
import { createElement, type ComponentType } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { LayoutCardRegion } from '../src/parts/card-region/index.tsx'
import { LayoutNativeRegion } from '../src/parts/native-region/index.tsx'
import { LayoutScaleRegion } from '../src/parts/scale-region/index.tsx'

/** Class list of the first `tag` element of `markup`. */
function classesOf(markup: string, tag: string): string[] {
  /** Opening tag of the element. */
  const open = new RegExp(`<${tag}[^>]*class="([^"]*)"`).exec(markup)
  return (open?.[1] ?? '').split(/\s+/)
}

/** Markup of `component` holding one child. */
function render(component: ComponentType<Record<string, unknown>>, props = {}): string {
  return renderToStaticMarkup(createElement(component, props, createElement('p', null, 'body')))
}

describe('layout regions with tall content', () => {
  it('card and native regions shrink to their cells and scroll', () => {
    for (const markup of [
      render(LayoutCardRegion as ComponentType<Record<string, unknown>>),
      render(LayoutNativeRegion as ComponentType<Record<string, unknown>>)
    ]) {
      const classes = classesOf(markup, 'section')
      expect(classes).toContain('min-h-0')
      expect(classes).toContain('overflow-auto')
    }
  })

  it('a scale region shrinks to its cells and scrolls its content beside the splitter', () => {
    const markup = render(LayoutScaleRegion as ComponentType<Record<string, unknown>>, {
      axis: 'x',
      layoutId: 'shell',
      regionId: 'side'
    })
    expect(classesOf(markup, 'section')).toContain('min-h-0')
    expect(classesOf(markup, 'div')).toContain('overflow-auto')
  })
})
