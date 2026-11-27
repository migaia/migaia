import { describe, expect, it } from 'vitest'
import { buildDefineTemplate, extractDefineMetadata } from '../src/index.ts'

describe('defineXXX code template and automatic metadata extraction', () => {
  it('generates canonical defineXXX TypeScript templates and round-trips metadata extraction', () => {
    /** Governed kinds that use `defineXXX` TypeScript contracts. */
    const kinds = [
      'theme',
      'model',
      'store',
      'derive',
      'context',
      'resource',
      'effect',
      'hook',
      'helper',
      'part',
      'layout',
      'errors',
      'messages'
    ] as const

    for (const kind of kinds) {
      const code = buildDefineTemplate(kind, `sample-${kind}`)
      expect(code).toContain('@migaia/part-host')
      expect(code).toContain('export default define')

      const extracted = extractDefineMetadata(code)
      expect(extracted.valid).toBe(true)
      expect(extracted.kind).toBe(kind)
      expect(extracted.metadata).toBeDefined()
    }
  })

  it('extracts config fields and exported symbols from custom defineEffect TypeScript code', () => {
    /** Sample author-written effect module. */
    const code = `import { defineEffect } from '@migaia/part-host'

export async function runSyncOrders(ctx: any): Promise<void> {
  void ctx
}

export default defineEffect({
  run: 'runSyncOrders',
  reads: ['session', 'orders'],
  writes: ['orders'],
  resources: ['orders-api']
})
`
    const extracted = extractDefineMetadata(code)
    expect(extracted.valid).toBe(true)
    expect(extracted.defineCall).toBe('defineEffect')
    expect(extracted.kind).toBe('effect')
    expect(extracted.exports).toContain('runSyncOrders')
    expect(extracted.metadata).toMatchObject({
      kind: 'effect',
      run: 'runSyncOrders',
      reads: ['session', 'orders'],
      writes: ['orders'],
      resources: ['orders-api']
    })
  })

  it('reports invalid status when code does not contain a valid defineXXX call', () => {
    const extracted = extractDefineMetadata('export const foo = 123\n')
    expect(extracted.valid).toBe(false)
    expect(extracted.error).toContain('define')
  })
})
