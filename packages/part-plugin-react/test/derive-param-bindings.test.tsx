/**
 * Acceptance test proving derive params accept bindings: a param bound to a store reaches the
 * derive's compute as the live value, mixes with literal params, and recomputes when that store
 * changes.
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

/** Writes a project whose derive reads one store and gets another store's value as a param. */
function writePagerProject(root: string): void {
  writeFile(root, 'part.project.json', JSON.stringify({ org: 'demo', project: 'derive-params' }))
  writeFile(
    root,
    'stores/pager.ts',
    `import { defineStore } from '@migaia/part-host'
export const initial = { page: 2 }
export default defineStore({ initial: 'initial' })
`
  )
  writeFile(
    root,
    'stores/totals.ts',
    `import { defineStore } from '@migaia/part-host'
export const initial = { count: 30 }
export default defineStore({ initial: 'initial' })
`
  )
  writeFile(
    root,
    'derives/page-label.ts',
    `import { defineDerive } from '@migaia/part-host'
export function pageLabel(s: any, params: any) {
  return s.pager.page + '/' + params.total + '/' + params.unit
}
export default defineDerive({ reads: ['pager.page'], compute: 'pageLabel' })
`
  )
  writeFile(
    root,
    'effects/grow.ts',
    `import { defineEffect } from '@migaia/part-host'
export function run(ctx: any) {
  ctx.stores.totals.setField('count', ctx.stores.totals.get().count + 10)
}
export default defineEffect({ run: 'run', reads: ['totals'], writes: ['totals'], resources: [] })
`
  )
  writeFile(
    root,
    'parts/label-button.tsx',
    `import { definePart } from '@migaia/part-host'
export function LabelButton({ label, onPress }: { label?: string; onPress?: () => void }) {
  return <button id="label" onClick={() => onPress?.()}>{label}</button>
}
export default definePart({ component: 'LabelButton', props: { label: 'string' }, events: ['press'] })
`
  )
  writeFile(
    root,
    'pages/home.json',
    JSON.stringify({
      id: 'home',
      route: '/',
      root: {
        id: 'label',
        part: 'label-button',
        bind: {
          label: {
            derive: 'page-label',
            params: { total: { store: 'totals', select: 'count' }, unit: 'rows' }
          }
        },
        on: { press: { steps: [{ effect: 'grow' }] } }
      }
    })
  )
}

describe('derive param bindings', () => {
  it('resolves a store-bound param, keeps literal params, and recomputes on store change', async () => {
    const root = makeTempProject(temps, 'part-derive-params-')
    writePagerProject(root)
    const session = await launchProjectInBrowser(
      root,
      `import { createRoot } from 'react-dom/client'
import { Page_home } from './.gen/pages/home.tsx'
createRoot(document.getElementById('root')!).render(<Page_home />)
`
    )
    try {
      const { page, errors } = session
      await page.waitForSelector('#label')
      expect(await page.textContent('#label')).toBe('2/30/rows')
      await page.click('#label')
      await page.waitForFunction(
        () => document.querySelector('#label')?.textContent === '2/40/rows'
      )
      expect(errors).toEqual([])
    } finally {
      await session.close()
    }
  }, 60_000)
})
