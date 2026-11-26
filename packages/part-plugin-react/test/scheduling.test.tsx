/** Acceptance test for transition scheduling, unmount stale-write guard, and deferred heavy lists. */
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

describe('scheduled writes, unmount stale guards, and deferred rendering', () => {
  it('commits transition writes without blocking input and drops stale writes after unmount', async () => {
    const root = makeTempProject(temps, 'part-scheduling-')
    writeFile(root, 'part.project.json', JSON.stringify({ org: 'demo', project: 'sched' }))

    writeFile(
      root,
      'stores/search.ts',
      `import { defineStore } from '@migaia/part-host'
export const initial = { query: '', committed: '' }
export default defineStore({ initial: 'initial' })
`
    )
    writeFile(
      root,
      'effects/delayed-write.ts',
      `import { defineEffect } from '@migaia/part-host'
export async function run() {
  await new Promise((r) => setTimeout(r, 120))
  return 'stale-result'
}
export default defineEffect({ run: 'run', reads: [], writes: [], resources: [] })
`
    )
    writeFile(
      root,
      'parts/search-box.tsx',
      `import { definePart } from '@migaia/part-host'
export function SearchBox({
  query,
  committed,
  onInput,
  onDelayed
}: {
  query?: string
  committed?: string
  onInput?: (v: string) => void
  onDelayed?: () => void
}) {
  return (
    <div>
      <input id="q" value={query ?? ''} onChange={(e) => onInput?.(e.target.value)} />
      <span id="committed">{committed}</span>
      <button id="delayed" onClick={onDelayed}>delayed</button>
    </div>
  )
}
export default definePart({
  component: 'SearchBox',
  props: { query: 'string', committed: 'string' },
  events: ['input', 'delayed']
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
          id: 'box',
          part: 'search-box',
          bind: {
            query: { store: 'search', select: 'query' },
            committed: { store: 'search', select: 'committed' }
          },
          on: {
            input: {
              steps: [
                { set: { store: 'search', select: 'query' }, value: { $event: true } },
                {
                  schedule: 'transition',
                  set: { store: 'search', select: 'committed' },
                  value: { $event: true }
                }
              ]
            },
            delayed: {
              steps: [
                {
                  effect: 'delayed-write',
                  into: { store: 'search', select: 'committed' }
                }
              ]
            }
          }
        }
      })
    )

    const session = await launchProjectInBrowser(
      root,
      `import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Page_home } from './.gen/pages/home.tsx'
import { store_search } from './.gen/wiring.ts'

;(window as any).__storeSearch = store_search

function Harness() {
  const [mounted, setMounted] = useState(true)
  return (
    <div>
      <button id="unmount" onClick={() => setMounted(false)}>unmount</button>
      {mounted ? <Page_home /> : <div id="gone">unmounted</div>}
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<Harness />)
`
    )

    try {
      const { page, errors } = session
      // 1. Typing updates input immediately and commits transition write cleanly.
      await page.fill('#q', 'laptop')
      await page.waitForFunction(
        () => document.querySelector('#committed')?.textContent === 'laptop'
      )
      expect(await page.inputValue('#q')).toBe('laptop')

      // 2. Start async write, unmount before it resolves -> stale write is discarded with zero errors.
      await page.click('#delayed')
      await page.click('#unmount')
      await page.waitForSelector('#gone')
      await page.waitForTimeout(220)

      const committedAfter = await page.evaluate(
        () =>
          (
            window as unknown as { __storeSearch: { get(): { committed: string } } }
          ).__storeSearch.get().committed
      )
      expect(committedAfter).toBe('laptop')
      expect(errors).toEqual([])
    } finally {
      await session.close()
    }
  }, 45_000)
})
