import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import buttonConfig from '../src/parts/button/index.tsx'
import fieldErrorConfig from '../src/parts/field-error/index.tsx'
import liveRegionConfig from '../src/parts/live-region/index.tsx'
import tableRowConfig from '../src/parts/table-row/index.tsx'

describe('@migaia/part-plugin-shadcn', () => {
  it('exposes shadcn parts, table/form primitives, and declarative fragments', () => {
    expect(buttonConfig.kind).toBe('part')
    expect(fieldErrorConfig.kind).toBe('part')
    expect(liveRegionConfig.kind).toBe('part')
    expect(tableRowConfig.kind).toBe('part')
    expect(tableRowConfig.marker).toBe('attrs')

    /** Declarative fragments directory shipped with the shadcn plugin. */
    const fragmentsDir = join(import.meta.dirname, '..', 'src', 'fragments')
    expect(existsSync(fragmentsDir)).toBe(true)
    expect(readdirSync(fragmentsDir)).toContain('tree.json')
  })
})
