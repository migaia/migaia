/**
 * A node's own `className` wins over the colour and size the text variant adds: an error text
 * styled `text-destructive` renders red, not in the variant's foreground colour.
 */
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ShadcnText } from '../src/parts/text/index.tsx'

/** Class attribute of the rendered text span. */
function classOf(props: Record<string, unknown>): string {
  /** Rendered markup. */
  const html = renderToStaticMarkup(h(ShadcnText, props as never))
  return /class="([^"]*)"/.exec(html)?.[1]?.trim() ?? ''
}

describe('text class override', () => {
  it('drops the variant colour and size the node className replaces', () => {
    expect([
      classOf({ text: 'x', className: 'text-xs text-destructive' }),
      classOf({ text: 'x', variant: 'muted', className: 'text-destructive' })
    ]).toEqual(['text-xs text-destructive', 'text-xs text-destructive'])
  })
})
