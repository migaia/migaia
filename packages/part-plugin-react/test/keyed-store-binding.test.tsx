/** Acceptance test proving keyed store binding re-renders only the toggled row's checkbox. */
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

describe('keyed store binding row isolation', () => {
  it('toggling 1 row checkbox in a 20-row list re-renders only that row checkbox', async () => {
    const root = makeTempProject(temps, 'part-keyed-bind-')
    writeFile(root, 'part.project.json', JSON.stringify({ org: 'demo', project: 'keyed' }))

    writeFile(
      root,
      'stores/products.ts',
      `import { defineStore } from '@migaia/part-host'
const items = []
for (let i = 1; i <= 20; i += 1) {
  items.push({ id: 'p' + i, name: 'Product ' + i })
}
export const initial = { items }
export default defineStore({ initial: 'initial' })
`
    )
    writeFile(
      root,
      'stores/selection.ts',
      `import { defineStore } from '@migaia/part-host'
export const initial = { checked: {} as Record<string, boolean> }
export default defineStore({ initial: 'initial' })
`
    )
    writeFile(
      root,
      'effects/toggle-row.ts',
      `import { defineEffect } from '@migaia/part-host'
export function run(ctx: any) {
  const id = String(ctx.detail)
  const prev = ctx.stores.selection.get().checked
  ctx.stores.selection.setField('checked', { ...prev, [id]: !prev[id] })
}
export default defineEffect({ run: 'run', reads: ['selection'], writes: ['selection'], resources: [] })
`
    )
    writeFile(
      root,
      'parts/list-box.tsx',
      `import { definePart } from '@migaia/part-host'
let tableRenders = 0
export function ListBox({ children }: { children?: any }) {
  tableRenders += 1
  ;(window as any).__tableRenders = tableRenders
  return <div id="list">{children}</div>
}
export default definePart({ component: 'ListBox', container: true, props: {}, events: [] })
`
    )
    writeFile(
      root,
      'parts/row-box.tsx',
      `import { definePart } from '@migaia/part-host'
export function RowBox({ rowId, children }: { rowId?: string; children?: any }) {
  const map = ((window as any).__rowRenders ??= {})
  map[rowId ?? ''] = (map[rowId ?? ''] ?? 0) + 1
  return <div data-row={rowId}>{children}</div>
}
export default definePart({ component: 'RowBox', container: true, props: { rowId: 'string' }, events: [] })
`
    )
    writeFile(
      root,
      'parts/check-cell.tsx',
      `import { definePart } from '@migaia/part-host'
export function CheckCell({
  rowId,
  checked,
  onToggle
}: {
  rowId?: string
  checked?: boolean
  onToggle?: (id: string) => void
}) {
  const map = ((window as any).__checkRenders ??= {})
  map[rowId ?? ''] = (map[rowId ?? ''] ?? 0) + 1
  return (
    <input
      type="checkbox"
      data-check={rowId}
      checked={Boolean(checked)}
      onChange={() => onToggle?.(rowId ?? '')}
    />
  )
}
export default definePart({
  component: 'CheckCell',
  props: { rowId: 'string', checked: 'boolean' },
  events: ['toggle']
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
          id: 'table',
          part: 'list-box',
          template: {
            rows: { store: 'products', select: 'items' },
            itemKey: 'id',
            rowSubscribe: true
          },
          children: [
            {
              id: 'row',
              part: 'row-box',
              bind: { rowId: { $item: 'id' } },
              children: [
                {
                  id: 'chk',
                  part: 'check-cell',
                  bind: {
                    rowId: { $item: 'id' },
                    checked: { store: 'selection', select: 'checked', key: { $item: 'id' } }
                  },
                  on: {
                    toggle: {
                      steps: [{ effect: 'toggle-row', args: { $event: true } }]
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
      await page.waitForSelector('input[data-check="p20"]')

      const before = await page.evaluate(() => ({
        table: (window as unknown as { __tableRenders: number }).__tableRenders,
        checks: {
          ...(window as unknown as { __checkRenders: Record<string, number> }).__checkRenders
        }
      }))

      await page.click('input[data-check="p7"]')
      expect(await page.isChecked('input[data-check="p7"]')).toBe(true)

      const after = await page.evaluate(() => ({
        table: (window as unknown as { __tableRenders: number }).__tableRenders,
        checks: {
          ...(window as unknown as { __checkRenders: Record<string, number> }).__checkRenders
        }
      }))

      // Table did not re-render; only row p7's checkbox re-rendered.
      expect(after.table).toBe(before.table)
      expect(after.checks.p7).toBe(before.checks.p7 + 1)
      for (let i = 1; i <= 20; i += 1) {
        const id = `p${i}`
        if (id === 'p7') continue
        expect(after.checks[id]).toBe(before.checks[id])
      }
      expect(errors).toEqual([])
    } finally {
      await session.close()
    }
  }, 45_000)
})
