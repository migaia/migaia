/**
 * A stack renders the landmark element its `element` prop names, so a page can compose a top bar as
 * `<header>` or crumbs as `<nav>`; any other value keeps the plain `<div>`.
 */
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ShadcnStack } from '../src/parts/stack/index.tsx'

describe('stack element', () => {
  it('renders the named landmark element', () => {
    expect(renderToStaticMarkup(h(ShadcnStack, { element: 'header', testId: 'bar' }))).toMatch(
      /^<header [^>]*data-testid="bar"[^>]*><\/header>$/
    )
    expect(renderToStaticMarkup(h(ShadcnStack, { element: 'nav' }))).toMatch(/^<nav /)
  })

  it('keeps a div without an element or with an unknown one', () => {
    expect(renderToStaticMarkup(h(ShadcnStack, {}))).toMatch(/^<div /)
    expect(renderToStaticMarkup(h(ShadcnStack, { element: 'script' } as never))).toMatch(/^<div /)
  })
})
