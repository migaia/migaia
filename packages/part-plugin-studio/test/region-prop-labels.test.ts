/**
 * The node inspector of a layout region shows plain-language property names: a Chinese user editing
 * a scale region reads 伸缩方向 and 最小宽度, not `axis` and `minWidth`. Properties the generator fills in
 * for the region (its size storage key and grid track variable) are not shown at all.
 */
import { describe, expect, it } from 'vitest'
import { HIDDEN_INSPECTOR_PROPS, humanPropLabel } from '../src/studio-helpers/human-labels.ts'

/** Props of `layout:scale-region` an author edits in the inspector. */
const SCALE_REGION_PROPS = [
  'axis',
  'edge',
  'minWidth',
  'minHeight',
  'maxWidth',
  'maxHeight',
  'step',
  'defaultSize'
] as const

describe('scale region inspector labels', () => {
  it('names every editable prop in both languages', () => {
    for (const name of SCALE_REGION_PROPS) {
      expect(humanPropLabel(name, 'zh'), name).not.toBe(name)
      expect(humanPropLabel(name, 'zh'), name).not.toMatch(/[A-Za-z]{3,}/)
      expect(humanPropLabel(name, 'en'), name).not.toBe(name)
    }
  })

  it('hides the props the generator fills in', () => {
    expect(HIDDEN_INSPECTOR_PROPS.has('storageKey')).toBe(true)
    expect(HIDDEN_INSPECTOR_PROPS.has('trackVar')).toBe(true)
  })
})
