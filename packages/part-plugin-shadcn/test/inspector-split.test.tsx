/**
 * The graph inspector is composed in metadata. Its close button needs the cross glyph from
 * `shadcn:icon`.
 */
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ShadcnIcon } from '../src/parts/icon/index.tsx'

describe('inspector split', () => {
  it('draws the close glyph', () => {
    expect(renderToStaticMarkup(h(ShadcnIcon, { name: 'close' }))).toMatch(
      /^<svg[^>]*data-slot="icon"/
    )
  })
})
