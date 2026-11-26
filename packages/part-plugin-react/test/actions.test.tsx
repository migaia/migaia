/** Acceptance test for reducer stores, event-chain `dispatch` steps, and dev payload validation. */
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

describe('reducer store and event-chain dispatch', () => {
  it('updates state via dispatch with zero effect code and rejects invalid action payloads in dev', async () => {
    const root = makeTempProject(temps, 'part-actions-')
    writeFile(root, 'part.project.json', JSON.stringify({ org: 'demo', project: 'actions' }))

    writeFile(
      root,
      'stores/counter.ts',
      `import { defineStore } from '@migaia/part-host'
export const initial = { count: 0 }
export function reducer(state: { count: number }, action: { type: string; payload?: { delta?: number } }) {
  if (action.type === 'add') {
    return { count: state.count + (action.payload?.delta ?? 1) }
  }
  return state
}
export default defineStore({
  initial: 'initial',
  reducer: 'reducer',
  actions: { add: ['delta'] }
})
`
    )
    writeFile(
      root,
      'parts/panel.tsx',
      `import { definePart } from '@migaia/part-host'
export function Panel({ count, onValid, onInvalid }: { count?: number; onValid?: () => void; onInvalid?: () => void }) {
  return (
    <div>
      <span id="count">{count}</span>
      <button id="valid-btn" onClick={onValid}>add 5</button>
      <button id="invalid-btn" onClick={onInvalid}>bad payload</button>
    </div>
  )
}
export default definePart({
  component: 'Panel',
  props: { count: 'number' },
  events: ['valid', 'invalid']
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
          id: 'panel',
          part: 'panel',
          bind: { count: { store: 'counter', select: 'count' } },
          on: {
            valid: {
              steps: [{ dispatch: { store: 'counter', type: 'add' }, payload: { delta: 5 } }]
            },
            invalid: {
              steps: [{ dispatch: { store: 'counter', type: 'add' }, payload: { bogus: 9 } }]
            }
          }
        }
      })
    )

    const session = await launchProjectInBrowser(
      root,
      `import { createRoot } from 'react-dom/client'
import { onRuntimeError } from '@migaia/part-runtime'
import { Page_home } from './.gen/pages/home.tsx'

const reported: string[] = []
;(window as any).__reportedErrors = reported
onRuntimeError((err: unknown) => {
  reported.push(err instanceof Error ? err.message : String(err))
})

createRoot(document.getElementById('root')!).render(<Page_home />)
`
    )

    try {
      const { page, errors } = session
      expect(await page.textContent('#count')).toBe('0')

      await page.click('#valid-btn')
      expect(await page.textContent('#count')).toBe('5')
      expect(errors).toEqual([])

      // Dispatching a payload with an undeclared key must raise/report a dev error.
      await page.click('#invalid-btn')
      await page.waitForTimeout(100)
      const reported = await page.evaluate(
        () => (window as unknown as { __reportedErrors: string[] }).__reportedErrors
      )
      expect(errors.length + reported.length).toBeGreaterThan(0)
      expect(await page.textContent('#count')).toBe('5')
    } finally {
      await session.close()
    }
  }, 45_000)
})
