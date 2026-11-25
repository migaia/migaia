import { renderToStaticMarkup } from 'react-dom/server'
import { createElement } from 'react'
import { describe, expect, it } from 'vitest'
import { GraphicsErrorCode, GraphicsThreeScene, createGraphicsError } from '../src/index.ts'

describe('@migaia/part-plugin-graphics', () => {
  it('throws GRAPHICS_UNSUPPORTED_MESH when rendering an unsupported mesh', () => {
    /** Coded error check for UNSUPPORTED_MESH. */
    const err = createGraphicsError('UNSUPPORTED_MESH', 'unsupported mesh')
    expect(err.source).toBe('part.graphics')
    expect(err.code).toBe(GraphicsErrorCode.UNSUPPORTED_MESH)

    /** Captured render error for an unknown mesh name. */
    let caught: unknown
    try {
      renderToStaticMarkup(createElement(GraphicsThreeScene, { mesh: 'legacy-unknown-mesh' }))
    } catch (error) {
      caught = error
    }
    expect((caught as { readonly code?: string })?.code).toBe(GraphicsErrorCode.UNSUPPORTED_MESH)
  })
})
