/**
 * Content taller than a layout region: on wide screens the designed row height stays and the region
 * scrolls its content (see the part-layouts region tests); on narrow screens the regions stack in
 * one column and each row grows to its content.
 */
import { describe, expect, it } from 'vitest'
import { narrowLayoutClasses, nodeLayoutClasses } from '../src/node-layout.ts'

describe('grid rows of a custom layout', () => {
  it('keeps the designed row height on wide screens', () => {
    const classes = nodeLayoutClasses({ display: 'grid', columns: '12', rowHeight: '80px' })
    expect(classes).toContain('auto-rows-[80px]')
  })

  it('lets rows grow to their content on narrow screens', () => {
    const classes = narrowLayoutClasses({
      layout: { display: 'grid', columns: '12', rowHeight: '80px' }
    })
    expect(classes).toContain('max-md:grid-cols-1')
    expect(classes).toContain('max-md:auto-rows-auto')
  })

  it('adds no row rule to a grid without a row height', () => {
    const classes = narrowLayoutClasses({ layout: { display: 'grid', columns: '12' } })
    expect(classes.some((cls) => cls.includes('auto-rows'))).toBe(false)
  })
})
