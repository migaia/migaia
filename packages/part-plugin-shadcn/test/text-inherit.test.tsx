/**
 * `shadcn:text` with `variant: 'inherit'` adds no size or colour class, so text placed inside a
 * styled container (a tag, a button, a table cell) takes that container's type. An explicit `size`
 * still applies.
 */
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ShadcnText } from '../src/parts/text/index.tsx'
import textPart from '../src/parts/text/index.tsx'

/** Class attribute of the rendered text span. */
function classOf(props: Record<string, unknown>): string {
  /** Rendered markup. */
  const html = renderToStaticMarkup(h(ShadcnText, props as never))
  return /class="([^"]*)"/.exec(html)?.[1]?.trim() ?? ''
}

describe('inherit text variant', () => {
  it('adds no size or colour class unless a size is given', () => {
    expect([
      classOf({ text: 'x', variant: 'inherit' }),
      classOf({ text: 'x', variant: 'inherit', className: 'font-bold' }),
      classOf({ text: 'x', variant: 'inherit', size: 'xs' }),
      classOf({ text: 'x' })
    ]).toEqual(['', 'font-bold', 'text-xs', 'text-sm text-foreground'])
  })

  it('lists inherit among the variant options', () => {
    expect((textPart.props.variant as { options: readonly string[] }).options).toContain('inherit')
  })
})
