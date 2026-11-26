import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it } from 'vitest'
import {
  createEventChain,
  ERROR_SOURCE,
  findExportLineInSource,
  PartStudioErrorCode,
  reorderChainSteps,
  StudioEventChainEditor,
  type IEffectSourceLocation
} from '../src/runtime-entry.ts'

/** Temporary directories cleaned up after each test case. */
const tempDirs: string[] = []

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('Event chain editor, step drag-reordering, and Open Source line jump', () => {
  it('builds a debounced event chain with args mapping and conditional toast, and reorders steps', () => {
    /** Event chain: debounce 300ms -> searchOrders effect -> conditional toast dialog. */
    const chain = createEventChain(
      [
        {
          effect: 'searchOrders',
          args: { q: { $event: 'value' } },
          into: { store: 'orders', select: 'lastResult' }
        },
        {
          dialog: 'toast',
          message: 'Search updated',
          when: { $ne: [{ store: 'orders', select: 'lastResult' }, null] }
        }
      ],
      [{ use: 'debounce', ms: 300 }]
    )

    expect(chain.modifiers).toEqual([{ use: 'debounce', ms: 300 }])
    expect(chain.steps).toHaveLength(2)

    /** Reordered chain placing the toast step before the effect step. */
    const reordered = reorderChainSteps(chain, 1, 0)
    expect('dialog' in reordered.steps[0] && reordered.steps[0].dialog).toBe('toast')
    expect('effect' in reordered.steps[1] && reordered.steps[1].effect).toBe('searchOrders')

    expect(() => reorderChainSteps(chain, 0, 5)).toThrowError(
      expect.objectContaining({
        source: ERROR_SOURCE,
        code: PartStudioErrorCode.structureInvalid
      })
    )
  })

  it('locates the exact source file and 1-based line of an effect for Open Source', () => {
    /** Temporary project directory hosting an effect module. */
    const dir = mkdtempSync(join(tmpdir(), 'studio-event-source-'))
    tempDirs.push(dir)
    /** Effect source file with `searchOrders` declared on line 6. */
    const effectFile = join(dir, 'search-orders.ts')
    writeFileSync(
      effectFile,
      [
        "import { defineEffect } from '@migaia/part-host'",
        '',
        "export default defineEffect({ run: 'searchOrders', reads: [], writes: ['orders'], resources: [] })",
        '',
        '/** Queries orders matching the debounced search string. */',
        'export async function searchOrders(args: { readonly q: string }): Promise<string> {',
        '  return args.q.trim()',
        '}',
        ''
      ].join('\n'),
      'utf8'
    )

    /** 1-based declaration line found directly in the effect source file. */
    const line = findExportLineInSource(readFileSync(effectFile, 'utf8'), 'searchOrders')
    expect(line).toBe(6)

    /** Source location metadata wired into the event-chain editor. */
    const location: IEffectSourceLocation = {
      effectId: 'searchOrders',
      exportName: 'searchOrders',
      file: effectFile,
      line
    }
    /** Event chain rendered with Open Source link metadata. */
    const chain = createEventChain(
      [
        { effect: 'searchOrders', args: { q: { $event: 'value' } } },
        { dialog: 'toast', when: { $result: true } }
      ],
      [{ use: 'debounce', ms: 300 }]
    )
    const html = renderToStaticMarkup(
      <StudioEventChainEditor
        eventName="onChange"
        chain={chain}
        sourceLocations={{ searchOrders: location }}
      />
    )
    expect(html).toContain('data-modifier="debounce"')
    expect(html).toContain('data-modifier-ms="300"')
    expect(html).toContain('data-open-source="searchOrders"')
    expect(html).toContain(`data-source-file="${effectFile}"`)
    expect(html).toContain('data-source-line="6"')
    expect(html).toContain('data-has-when="true"')
  })
})
