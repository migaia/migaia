/** Acceptance test for the 4 store scopes (`app`, `page`, `section`, `part`) and unmount disposal. */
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

describe('store scopes (app, page, section, part)', () => {
  it('isolates page/section/part stores per instance, shares app store, and discards on unmount', async () => {
    const root = makeTempProject(temps, 'part-store-scopes-')
    writeFile(root, 'part.project.json', JSON.stringify({ org: 'demo', project: 'scopes' }))

    writeFile(
      root,
      'stores/app-counter.ts',
      `import { defineStore } from '@migaia/part-host'
export const initial = { n: 0 }
export default defineStore({ initial: 'initial', scope: 'app' })
`
    )
    writeFile(
      root,
      'stores/page-counter.ts',
      `import { defineStore } from '@migaia/part-host'
export const initial = { n: 0 }
export default defineStore({ initial: 'initial', scope: 'page' })
`
    )
    writeFile(
      root,
      'stores/section-counter.ts',
      `import { defineStore } from '@migaia/part-host'
export const initial = { n: 0 }
export default defineStore({ initial: 'initial', scope: 'section' })
`
    )
    writeFile(
      root,
      'stores/part-counter.ts',
      `import { defineStore } from '@migaia/part-host'
export const initial = { n: 0 }
export default defineStore({ initial: 'initial', scope: 'part' })
`
    )
    writeFile(
      root,
      'parts/box.tsx',
      `import { definePart } from '@migaia/part-host'
export function Box({ label, children }: { label?: string; children?: any }) {
  return <div data-box={label}>{children}</div>
}
export default definePart({ component: 'Box', container: true, props: { label: 'string' }, events: [] })
`
    )
    writeFile(
      root,
      'parts/counter.tsx',
      `import { definePart } from '@migaia/part-host'
export function Counter({ kind, value, onInc }: { kind?: string; value?: number; onInc?: () => void }) {
  return (
    <button data-kind={kind} onClick={onInc}>
      {kind}:{value}
    </button>
  )
}
export default definePart({
  component: 'Counter',
  props: { kind: 'string', value: 'number' },
  events: ['inc']
})
`
    )
    writeFile(
      root,
      'effects/inc-page.ts',
      `import { defineEffect } from '@migaia/part-host'
export function run(ctx: any) {
  ctx.stores['page-counter'].setField('n', ctx.stores['page-counter'].get().n + 1)
}
export default defineEffect({ run: 'run', reads: ['page-counter'], writes: ['page-counter'], resources: [] })
`
    )
    writeFile(
      root,
      'effects/inc-section.ts',
      `import { defineEffect } from '@migaia/part-host'
export function run(ctx: any) {
  ctx.stores['section-counter'].setField('n', ctx.stores['section-counter'].get().n + 1)
}
export default defineEffect({ run: 'run', reads: ['section-counter'], writes: ['section-counter'], resources: [] })
`
    )
    writeFile(
      root,
      'effects/inc-part.ts',
      `import { defineEffect } from '@migaia/part-host'
export function run(ctx: any) {
  ctx.stores['part-counter'].setField('n', ctx.stores['part-counter'].get().n + 1)
}
export default defineEffect({ run: 'run', reads: ['part-counter'], writes: ['part-counter'], resources: [] })
`
    )
    writeFile(
      root,
      'pages/demo.json',
      JSON.stringify({
        id: 'demo',
        route: '/',
        root: {
          id: 'root',
          part: 'box',
          props: { label: 'root' },
          children: [
            {
              id: 'appBtn',
              part: 'counter',
              props: { kind: 'app' },
              bind: { value: { store: 'app-counter', select: 'n' } },
              on: {
                inc: {
                  steps: [{ set: { store: 'app-counter', select: 'n' }, value: 42 }]
                }
              }
            },
            {
              id: 'pageBtn',
              part: 'counter',
              props: { kind: 'page' },
              bind: { value: { store: 'page-counter', select: 'n' } },
              on: { inc: 'inc-page' }
            },
            {
              id: 'secA',
              part: 'box',
              props: { label: 'secA' },
              sectionStore: 'section-counter',
              children: [
                {
                  id: 'secBtnA',
                  part: 'counter',
                  props: { kind: 'secA' },
                  bind: { value: { store: 'section-counter', select: 'n' } },
                  on: { inc: 'inc-section' }
                }
              ]
            },
            {
              id: 'secB',
              part: 'box',
              props: { label: 'secB' },
              sectionStore: 'section-counter',
              children: [
                {
                  id: 'secBtnB',
                  part: 'counter',
                  props: { kind: 'secB' },
                  bind: { value: { store: 'section-counter', select: 'n' } },
                  on: { inc: 'inc-section' }
                }
              ]
            },
            {
              id: 'partBtnA',
              part: 'counter',
              props: { kind: 'partA' },
              bind: { value: { store: 'part-counter', select: 'n' } },
              on: { inc: 'inc-part' }
            },
            {
              id: 'partBtnB',
              part: 'counter',
              props: { kind: 'partB' },
              bind: { value: { store: 'part-counter', select: 'n' } },
              on: { inc: 'inc-part' }
            }
          ]
        }
      })
    )

    const session = await launchProjectInBrowser(
      root,
      `import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Page_demo } from './.gen/pages/demo.tsx'

function Harness() {
  const [showFirst, setShowFirst] = useState(true)
  return (
    <div>
      <button id="toggle-first" onClick={() => setShowFirst((v) => !v)}>toggle</button>
      <div id="inst1">{showFirst ? <Page_demo /> : null}</div>
      <div id="inst2"><Page_demo /></div>
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<Harness />)
`
    )

    try {
      const { page, errors } = session
      // 1. Page store isolation: clicking page button in inst1 only increments inst1.
      await page.click('#inst1 button[data-kind="page"]')
      expect(await page.textContent('#inst1 button[data-kind="page"]')).toBe('page:1')
      expect(await page.textContent('#inst2 button[data-kind="page"]')).toBe('page:0')

      // 2. Section store isolation: secA and secB inside inst1 are independent.
      await page.click('#inst1 button[data-kind="secA"]')
      expect(await page.textContent('#inst1 button[data-kind="secA"]')).toBe('secA:1')
      expect(await page.textContent('#inst1 button[data-kind="secB"]')).toBe('secB:0')

      // 3. Part store isolation: partA and partB inside inst1 are independent.
      await page.click('#inst1 button[data-kind="partA"]')
      expect(await page.textContent('#inst1 button[data-kind="partA"]')).toBe('partA:1')
      expect(await page.textContent('#inst1 button[data-kind="partB"]')).toBe('partB:0')

      // 4. App store is shared across both page instances.
      await page.click('#inst1 button[data-kind="app"]')
      expect(await page.textContent('#inst1 button[data-kind="app"]')).toBe('app:42')
      expect(await page.textContent('#inst2 button[data-kind="app"]')).toBe('app:42')

      // 5. Unmounting inst1 discards its page/section/part stores; remounting starts fresh at 0.
      await page.click('#toggle-first')
      await page.click('#toggle-first')
      expect(await page.textContent('#inst1 button[data-kind="page"]')).toBe('page:0')
      expect(await page.textContent('#inst1 button[data-kind="secA"]')).toBe('secA:0')
      expect(await page.textContent('#inst1 button[data-kind="partA"]')).toBe('partA:0')
      expect(await page.textContent('#inst1 button[data-kind="app"]')).toBe('app:42')
      expect(errors).toEqual([])
    } finally {
      await session.close()
    }
  }, 45_000)
})
