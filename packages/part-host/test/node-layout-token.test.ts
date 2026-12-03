/**
 * Spacing values of the node layout layer: a Tailwind step (`'4'`) becomes `gap-4`, and a theme
 * spacing token (`'--s4'`, the form the layout designer stores) becomes a utility that reads the
 * theme variable, so the generated app follows the project theme instead of a fixed pixel value.
 */
import { describe, expect, it } from 'vitest'
import { nodeLayoutClasses } from '../src/node-layout.ts'

describe('node layout spacing values', () => {
  it('maps a Tailwind spacing step to its utility', () => {
    expect(nodeLayoutClasses({ display: 'grid', gap: '4' })).toContain('gap-4')
  })

  it('maps a theme spacing token to a utility reading the theme variable', () => {
    /** Utilities of a grid container whose gap and padding are theme tokens. */
    const classes = nodeLayoutClasses({ display: 'grid', gap: '--s4', padding: '--s2' })
    expect(classes).toContain('gap-(--s4)')
    expect(classes).toContain('p-(--s2)')
  })

  it('keeps an arbitrary CSS length as an arbitrary value', () => {
    expect(nodeLayoutClasses({ display: 'flex', gap: '13px' })).toContain('gap-[13px]')
  })
})
