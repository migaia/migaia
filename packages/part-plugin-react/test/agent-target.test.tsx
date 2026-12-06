/**
 * Generated pages register declared nodes with the shared agent registry while mounted: a
 * `PageAgent` sees the node with its accessible name and description, `act` runs the node's
 * generated handler (the store changes as if the user pressed it, also after re-renders), and an
 * unmounted page leaves no target behind.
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

/** Browser entry exposing a full-access agent and an unmount switch on `window`. */
const ENTRY = `import { createRoot } from 'react-dom/client'
import { PageAgent } from '@migaia/part-runtime'
import { Page_home } from './.gen/pages/home.tsx'

const agent = new PageAgent({ agent: 'test-bot', authorize: () => true, audit: () => undefined })
const root = createRoot(document.getElementById('root')!)
;(window as any).__snapshot = () => agent.snapshot()
;(window as any).__act = (address: string) =>
  agent.act({ address, event: 'press' }).then(
    () => 'ok',
    (error: { code?: string }) => error.code
  )
;(window as any).__unmount = () => root.unmount()
root.render(<Page_home />)
`

describe('useAgentTarget in generated pages', () => {
  it('registers a declared node, runs its handler and unregisters on unmount', async () => {
    const root = makeTempProject(temps, 'part-agent-target-')
    writeFile(root, 'part.project.json', JSON.stringify({ org: 'demo', project: 'agent' }))
    writeFile(
      root,
      'stores/counter.ts',
      `import { defineStore } from '@migaia/part-host'
export const initial = { count: 0 }
export function reducer(state: { count: number }, action: { type: string }) {
  return action.type === 'add' ? { count: state.count + 1 } : state
}
export default defineStore({ initial: 'initial', reducer: 'reducer', actions: { add: [] } })
`
    )
    writeFile(
      root,
      'parts/adder.tsx',
      `import { definePart } from '@migaia/part-host'
export function Adder({ count, onPress }: { count?: number; onPress?: () => void }) {
  return <button id="add-btn" onClick={onPress}>Add one ({count})</button>
}
export default definePart({ component: 'Adder', props: { count: 'number' }, events: ['press'] })
`
    )
    writeFile(
      root,
      'pages/home.json',
      JSON.stringify({
        id: 'home',
        route: '/',
        root: {
          id: 'home-add',
          part: 'adder',
          bind: { count: { store: 'counter', select: 'count' } },
          on: { press: { steps: [{ dispatch: { store: 'counter', type: 'add' } }] } },
          agent: { events: ['press'], describe: 'Adds one to the counter' }
        }
      })
    )

    const session = await launchProjectInBrowser(root, ENTRY)
    try {
      const { page, errors } = session
      /** Snapshot before any action. */
      const snap = await page.evaluate(() =>
        (window as unknown as { __snapshot: () => Promise<unknown> }).__snapshot()
      )
      expect(snap).toMatchObject({
        nodes: [
          {
            address: 'node:home/home-add',
            part: 'adder',
            role: 'button',
            name: 'Add one (0)',
            describe: 'Adds one to the counter',
            actions: [{ event: 'press', kind: 'write' }]
          }
        ]
      })
      /** Acts twice so the second run uses the handler of the re-rendered page. */
      const outcomes: unknown[] = []
      for (let i = 0; i < 2; i += 1)
        outcomes.push(
          await page.evaluate(() =>
            (window as unknown as { __act: (a: string) => Promise<string> }).__act(
              'node:home/home-add'
            )
          )
        )
      expect(outcomes).toEqual(['ok', 'ok'])
      expect(await page.textContent('#add-btn')).toBe('Add one (2)')
      await page.evaluate(() => (window as unknown as { __unmount: () => void }).__unmount())
      expect(
        await page.evaluate(() =>
          (window as unknown as { __act: (a: string) => Promise<string> }).__act(
            'node:home/home-add'
          )
        )
      ).toBe('AGENT_TARGET_UNKNOWN')
      expect(errors).toEqual([])
    } finally {
      await session.close()
    }
  }, 45_000)
})
