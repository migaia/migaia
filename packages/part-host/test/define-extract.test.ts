import { describe, expect, it } from 'vitest'
import {
  buildDefineTemplate,
  extractDefineMetadata,
  extractDefineMetadataWithOxc
} from '../src/index.ts'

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
      'messages',
      'flow'
    ] as const

    for (const kind of kinds) {
      const code = buildDefineTemplate(kind, `sample-${kind}`)
      expect(code).toContain('@migaia/part-host')
      expect(code).toContain('export default define')

      const extracted = extractDefineMetadata(code)
      expect(extracted.valid).toBe(true)
      if (!extracted.valid) throw new Error(extracted.error)
      expect(extracted.kind).toBe(kind)
      expect(extracted.metadata).toBeDefined()
    }

    /** Default effect template exports a matching async handler referenced by `run`. */
    const effectTemplate = buildDefineTemplate('effect', '')
    const effectExtracted = extractDefineMetadata(effectTemplate)
    expect(effectExtracted.valid).toBe(true)
    if (!effectExtracted.valid) throw new Error(effectExtracted.error)
    expect(effectExtracted.exports).toContain('runEffect')
    expect(effectExtracted.metadata.run).toBe('runEffect')

    /** A new flow starts at a step that exists and moves to the next one. */
    const flow = extractDefineMetadata(buildDefineTemplate('flow', 'checkout'))
    if (!flow.valid) throw new Error(flow.error)
    /** Steps of the flow template. */
    const steps = flow.metadata.steps as Record<string, { next?: { to: string }[] }>
    expect(Object.keys(steps)).toContain(flow.metadata.start as string)
    expect(Object.keys(steps)).toContain(steps[flow.metadata.start as string]?.next?.[0]?.to)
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
    if (!extracted.valid) throw new Error(extracted.error)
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

  it('skips comments with quotes/braces and preserves string values containing colons and trailing-comma tokens', () => {
    /** Author module with tricky comments, quotes, braces, and JSON-like string literals. */
    const code = `import { defineMessages } from '@migaia/part-host'

export default defineMessages({
  // user's config shouldn't break } balancing
  defaultLocale: 'en',
  /* block comment with "double" and 'single' quotes and { unmatched } braces */
  locales: {
    en: {
      kvHint: 'a, b: c',
      braceHint: "keep , } and , ] verbatim",
      templateHint: \`line 1: a, b: c
line 2, }\`,
    },
  },
})
`
    const extracted = extractDefineMetadata(code)
    expect(extracted.valid).toBe(true)
    if (!extracted.valid) throw new Error(extracted.error)
    expect(extracted.kind).toBe('messages')
    expect(extracted.metadata).toMatchObject({
      kind: 'messages',
      defaultLocale: 'en',
      locales: {
        en: {
          kvHint: 'a, b: c',
          braceHint: 'keep , } and , ] verbatim',
          templateHint: 'line 1: a, b: c\nline 2, }'
        }
      }
    })
  })

  it('reports invalid status when code does not contain a valid defineXXX call', () => {
    const extracted = extractDefineMetadata('export const foo = 123\n')
    expect(extracted.valid).toBe(false)
    if (extracted.valid) throw new Error('Expected invalid extraction result')
    expect(extracted.error).toContain('define')
  })

  it('extracts metadata via oxc-parser including TS as-const expressions and JSX parts', () => {
    const code = `import { definePart } from '@migaia/part-host'

export function MetricTile(props: { readonly label: string }) {
  return <div>{props.label}</div>
}

export default definePart({
  component: 'MetricTile',
  props: { label: 'string' },
  events: ['press'] as const
})
`
    const extracted = extractDefineMetadataWithOxc(code)
    expect(extracted.valid).toBe(true)
    if (!extracted.valid) throw new Error(extracted.error)
    expect(extracted.kind).toBe('part')
    expect(extracted.exports).toContain('MetricTile')
    expect(extracted.metadata).toMatchObject({
      kind: 'part',
      component: 'MetricTile',
      events: ['press']
    })
  })
})
