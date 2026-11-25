import { describe, expect, it } from 'vitest'
import regionConfig from '../src/parts/region/index.tsx'
import shellGridConfig from '../src/parts/shell-grid/index.tsx'
import splitterConfig from '../src/parts/splitter/index.tsx'

describe('@migaia/part-layouts', () => {
  it('exposes layout part metadata contracts for region, shell-grid, and splitter', () => {
    expect(regionConfig.kind).toBe('part')
    expect(shellGridConfig.kind).toBe('part')
    expect(splitterConfig.kind).toBe('part')
  })
})
