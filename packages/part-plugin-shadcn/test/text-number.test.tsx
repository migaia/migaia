/**
 * `shadcn:text` bound to a numeric store field (a cart count) shows the number, zero included. A
 * missing or empty text still renders nothing.
 */
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ShadcnText } from '../src/parts/text/index.tsx'

/** Rendered markup of the text part with `props`. */
function render(props: Record<string, unknown>): string {
  return renderToStaticMarkup(h(ShadcnText, props as never))
}

describe('text bound to a number', () => {
  it('shows zero and other numbers', () => {
    expect(render({ text: 0 })).toContain('>0</span>')
    expect(render({ text: 2, prefix: '#' })).toContain('># 2</span>')
  })

  it('renders nothing for a missing or empty text', () => {
    expect([render({}), render({ text: '' })]).toEqual(['', ''])
  })
})
