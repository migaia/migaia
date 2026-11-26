/**
 * Acceptance test for 1000-SKU table isolation, incremental derive identity, chunked scheduling,
 * and format/parse roundtrip.
 */
import { afterEach, describe, expect, it } from 'vitest'
import {
  cleanupTemps,
  launchProjectInBrowser,
  makeTempProject,
  writeFile
} from './helpers/browser-harness.ts'

/** Temporary project directories removed after each test. */
const temps: string[] = []

afterEach(() => {
  cleanupTemps(temps)
})

describe('1000-SKU scale: rowSubscribe, incremental derive, chunked schedule, format/parse', () => {
  it('isolates single-cell edits to 1 row, preserves untouched === identity on incremental add, and aborts stale scheduled runs', async () => {
    const root = makeTempProject(temps, 'part-sku-scale-')
    writeFile(root, 'part.project.json', JSON.stringify({ org: 'demo', project: 'sku-scale' }))

    writeFile(
      root,
      'stores/options.ts',
      `import { defineStore } from '@migaia/part-host'
const colors: string[] = []
const sizes: string[] = []
const packs: string[] = []
for (let i = 0; i < 10; i += 1) {
  colors.push('C' + i)
  sizes.push('S' + i)
  packs.push('P' + i)
}
export const initial = { colors, sizes, packs, query: '' }
export default defineStore({ initial: 'initial' })
`
    )
    writeFile(
      root,
      'stores/skus.ts',
      `import { defineStore } from '@migaia/part-host'
const rows: { id: string; priceCents: number }[] = []
for (let c = 0; c < 10; c += 1) {
  for (let s = 0; s < 10; s += 1) {
    for (let p = 0; p < 10; p += 1) {
      rows.push({ id: 'C' + c + '-S' + s + '-P' + p, priceCents: 1999 })
    }
  }
}
export const initial = { rows }
export default defineStore({ initial: 'initial' })
`
    )
    writeFile(
      root,
      'derives/matrix.ts',
      `import { defineDerive } from '@migaia/part-host'
export function computeMatrix(
  deps: { options: { colors: string[]; sizes: string[]; packs: string[] } },
  prev?: readonly { readonly id: string; readonly color: string; readonly size: string; readonly pack: string }[]
) {
  const prevById = new Map<string, { readonly id: string; readonly color: string; readonly size: string; readonly pack: string }>()
  if (prev !== undefined) {
    for (const item of prev) prevById.set(item.id, item)
  }
  const out: { readonly id: string; readonly color: string; readonly size: string; readonly pack: string }[] = []
  for (const color of deps.options.colors) {
    for (const size of deps.options.sizes) {
      for (const pack of deps.options.packs) {
        const id = color + '-' + size + '-' + pack
        const existing = prevById.get(id)
        out.push(existing !== undefined ? existing : { id, color, size, pack })
      }
    }
  }
  return out
}
export default defineDerive({
  reads: ['options.colors', 'options.sizes', 'options.packs'],
  compute: 'computeMatrix',
  incremental: true
})
`
    )
    writeFile(
      root,
      'derives/chunked-search.ts',
      `import { defineDerive } from '@migaia/part-host'
export function computeSearch(
  deps: { options: { query: string }; skus: { rows: readonly { readonly id: string; readonly priceCents: number }[] } },
  _prev: unknown,
  _changed: unknown,
  sctx?: { readonly aborted: () => boolean; readonly chunkSize?: number }
) {
  const q = (deps.options.query ?? '').toUpperCase()
  const rows = deps.skus.rows
  let matches = 0
  for (let i = 0; i < rows.length; i += 1) {
    if (sctx?.aborted()) return -1
    if (q.length === 0 || rows[i].id.includes(q)) matches += 1
  }
  return matches
}
export default defineDerive({
  reads: ['options.query', 'skus.rows'],
  compute: 'computeSearch',
  schedule: { mode: 'idle', chunk: 50 }
})
`
    )
    writeFile(
      root,
      'effects/update-price.ts',
      `import { defineEffect } from '@migaia/part-host'
export function run(ctx: any) {
  const payload = ctx.detail as { id: string; cents: number }
  const rows = ctx.stores.skus.get().rows
  const next = new Array(rows.length)
  for (let i = 0; i < rows.length; i += 1) {
    const r = rows[i]
    next[i] = r.id === payload.id ? { ...r, priceCents: payload.cents } : r
  }
  ctx.stores.skus.setField('rows', next)
}
export default defineEffect({ run: 'run', reads: ['skus'], writes: ['skus'], resources: [] })
`
    )
    writeFile(
      root,
      'effects/add-color.ts',
      `import { defineEffect } from '@migaia/part-host'
export function run(ctx: any) {
  const colors = ctx.stores.options.get().colors
  ctx.stores.options.setField('colors', [...colors, 'C10'])
}
export default defineEffect({ run: 'run', reads: ['options'], writes: ['options'], resources: [] })
`
    )
    writeFile(
      root,
      'parts/shell.tsx',
      `import { definePart } from '@migaia/part-host'
export function Shell({
  matrix,
  matchCount,
  onAddColor,
  onSearch,
  children
}: {
  matrix?: readonly unknown[]
  matchCount?: number
  onAddColor?: () => void
  onSearch?: (q: string) => void
  children?: any
}) {
  ;(window as any).__latestMatrix = matrix
  return (
    <div>
      <span id="matrix-count">{matrix?.length ?? 0}</span>
      <span id="match-count">{matchCount ?? 0}</span>
      <button id="add-color" onClick={onAddColor}>add-color</button>
      <input id="search-input" onChange={(e) => onSearch?.(e.target.value)} />
      {children}
    </div>
  )
}
export default definePart({
  component: 'Shell',
  container: true,
  props: { matrix: 'array', matchCount: 'number' },
  events: ['addColor', 'search']
})
`
    )
    writeFile(
      root,
      'parts/table.tsx',
      `import { definePart } from '@migaia/part-host'
let tableRenders = 0
export function Table({ children }: { children?: any }) {
  tableRenders += 1
  ;(window as any).__tableRenders = tableRenders
  return <div id="sku-table">{children}</div>
}
export default definePart({ component: 'Table', container: true, props: {}, events: [] })
`
    )
    writeFile(
      root,
      'parts/sku-row.tsx',
      `import { definePart } from '@migaia/part-host'
export function formatCents(cents: number): string {
  return (cents / 100).toFixed(2)
}
export function parseCents(text: string): number {
  const n = Number.parseFloat(text)
  return Number.isFinite(n) ? Math.round(n * 100) : 0
}
export function SkuRow({
  id,
  priceCents,
  onEditPrice
}: {
  id?: string
  priceCents?: number
  onEditPrice?: (payload: { id: string; cents: number }) => void
}) {
  const map = ((window as any).__skuRowRenders ??= {})
  map[id ?? ''] = (map[id ?? ''] ?? 0) + 1
  const formatted = formatCents(priceCents ?? 0)
  return (
    <div data-sku={id}>
      <input
        data-price={id}
        value={formatted}
        onChange={(e) => onEditPrice?.({ id: id ?? '', cents: parseCents(e.target.value) })}
      />
    </div>
  )
}
export default definePart({
  component: 'SkuRow',
  props: { id: 'string', priceCents: 'number' },
  events: ['editPrice']
})
`
    )
    writeFile(
      root,
      'pages/home.json',
      JSON.stringify({
        id: 'home',
        route: '/',
        root: {
          id: 'shell',
          part: 'shell',
          bind: {
            matrix: { derive: 'matrix' },
            matchCount: { derive: 'chunked-search' }
          },
          on: {
            addColor: 'add-color',
            search: {
              steps: [{ set: { store: 'options', select: 'query' }, value: { $event: true } }]
            }
          },
          children: [
            {
              id: 'table',
              part: 'table',
              template: {
                rows: { store: 'skus', select: 'rows' },
                itemKey: 'id',
                rowSubscribe: true
              },
              children: [
                {
                  id: 'row',
                  part: 'sku-row',
                  bind: {
                    id: { $item: 'id' },
                    priceCents: { $item: 'priceCents' }
                  },
                  on: {
                    editPrice: {
                      steps: [{ effect: 'update-price', args: { $event: true } }]
                    }
                  }
                }
              ]
            }
          ]
        }
      })
    )

    const session = await launchProjectInBrowser(
      root,
      `import { createRoot } from 'react-dom/client'
import { Page_home } from './.gen/pages/home.tsx'
createRoot(document.getElementById('root')!).render(<Page_home />)
`
    )

    try {
      const { page, errors } = session
      await page.waitForSelector('input[data-price="C9-S9-P9"]')
      expect(await page.textContent('#matrix-count')).toBe('1000')

      // 1. Edit 1 SKU cell -> ONLY that 1 row re-renders; 999 other rows + table = 0 re-renders.
      const beforeEdit = await page.evaluate(() => ({
        table: (window as unknown as { __tableRenders: number }).__tableRenders,
        rows: {
          ...(window as unknown as { __skuRowRenders: Record<string, number> }).__skuRowRenders
        }
      }))

      await page.fill('input[data-price="C5-S5-P5"]', '42.50')
      expect(await page.inputValue('input[data-price="C5-S5-P5"]')).toBe('42.50')

      const afterEdit = await page.evaluate(() => ({
        table: (window as unknown as { __tableRenders: number }).__tableRenders,
        rows: {
          ...(window as unknown as { __skuRowRenders: Record<string, number> }).__skuRowRenders
        }
      }))

      expect(afterEdit.table).toBe(beforeEdit.table)
      let rerenderedRows = 0
      for (const [id, count] of Object.entries(afterEdit.rows)) {
        if (count > (beforeEdit.rows[id] ?? 0)) rerenderedRows += 1
      }
      expect(rerenderedRows).toBe(1)
      expect(afterEdit.rows['C5-S5-P5']).toBe(beforeEdit.rows['C5-S5-P5'] + 1)

      // 2. Incremental derive: capture 1000 initial object refs, add 1 color -> 1100 rows, all 1000 kept === identity.
      await page.evaluate(() => {
        ;(window as unknown as { __prevMatrix: unknown[] }).__prevMatrix = [
          ...(window as unknown as { __latestMatrix: unknown[] }).__latestMatrix
        ]
      })
      await page.click('#add-color')
      await page.waitForFunction(
        () => document.querySelector('#matrix-count')?.textContent === '1100'
      )

      const identityPreserved = await page.evaluate(() => {
        const prev = (window as unknown as { __prevMatrix: unknown[] }).__prevMatrix
        const next = (window as unknown as { __latestMatrix: unknown[] }).__latestMatrix
        let same = 0
        for (let i = 0; i < prev.length; i += 1) {
          if (prev[i] === next[i]) same += 1
        }
        return same
      })
      expect(identityPreserved).toBe(1000)

      // 3. Chunked scheduled derive converges on latest search query after rapid changes.
      await page.fill('#search-input', 'C1')
      await page.fill('#search-input', 'C5-S5')
      await page.waitForFunction(() => document.querySelector('#match-count')?.textContent === '10')
      expect(errors).toEqual([])
    } finally {
      await session.close()
    }
  }, 60_000)
})
