/** Acceptance test for `ShellErrorBoundary`: fallback, `resetOn` recovery, and nested isolation. */
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  cleanupTemps,
  launchProjectInBrowser,
  makeTempProject,
  writeFile
} from './helpers/browser-harness.ts'
import { REPO_ROOT } from './helpers/vite-aliases.ts'

/** Temporary project directories removed after each test. */
const temps: string[] = []

afterEach(() => {
  cleanupTemps(temps)
})

describe('ShellErrorBoundary fallback, resetOn recovery, and nesting', () => {
  it('catches inner error without tripping outer boundary and recovers when resetOn changes', async () => {
    const root = makeTempProject(temps, 'part-boundary-')
    const shellPluginDir = join(REPO_ROOT, 'packages/part-plugin-react/src/shell')
    writeFile(root, 'part.project.json', JSON.stringify({ org: 'demo', project: 'boundary' }))
    writeFile(
      root,
      'part.config.ts',
      `export default { plugins: [${JSON.stringify(shellPluginDir)}] }\n`
    )

    writeFile(
      root,
      'stores/crash.ts',
      `import { defineStore } from '@migaia/part-host'
export const initial = { boom: false, key: 0 }
export default defineStore({ initial: 'initial' })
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
      'parts/fragile.tsx',
      `import { definePart } from '@migaia/part-host'
export function Fragile({ boom }: { boom?: boolean }) {
  if (boom) throw new Error('inner render crash')
  return <span id="healthy">healthy</span>
}
export default definePart({ component: 'Fragile', props: { boom: 'boolean' }, events: [] })
`
    )
    writeFile(
      root,
      'parts/controls.tsx',
      `import { definePart } from '@migaia/part-host'
export function Controls({ onCrash, onRecover }: { onCrash?: () => void; onRecover?: () => void }) {
  return (
    <div>
      <button id="crash-btn" onClick={onCrash}>crash</button>
      <button id="recover-btn" onClick={onRecover}>recover</button>
    </div>
  )
}
export default definePart({ component: 'Controls', props: {}, events: ['crash', 'recover'] })
`
    )
    writeFile(
      root,
      'pages/home.json',
      JSON.stringify({
        id: 'home',
        route: '/',
        root: {
          id: 'outer',
          part: 'box',
          props: { label: 'outer' },
          boundary: { fallback: 'OuterFallback' },
          children: [
            {
              id: 'controls',
              part: 'controls',
              on: {
                crash: {
                  steps: [{ set: { store: 'crash', select: 'boom' }, value: true }]
                },
                recover: {
                  steps: [
                    { set: { store: 'crash', select: 'boom' }, value: false },
                    { set: { store: 'crash', select: 'key' }, value: 1 }
                  ]
                }
              }
            },
            {
              id: 'inner',
              part: 'box',
              props: { label: 'inner' },
              boundary: { resetOn: ['crash.key'] },
              children: [
                {
                  id: 'fragile',
                  part: 'fragile',
                  bind: { boom: { store: 'crash', select: 'boom' } }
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
import { ShellErrorOutletProvider } from '@migaia/part-plugin-react/shell'
import { Page_home } from './.gen/pages/home.tsx'

createRoot(document.getElementById('root')!).render(
  <ShellErrorOutletProvider>
    <Page_home />
  </ShellErrorOutletProvider>
)
`
    )

    try {
      const { page } = session
      expect(await page.textContent('#healthy')).toBe('healthy')

      // Trigger inner crash -> inner boundary shows alert fallback, outer controls stay mounted!
      await page.click('#crash-btn')
      await page.waitForSelector('[role="alert"]')
      expect(await page.locator('#recover-btn').isVisible()).toBe(true)
      expect(await page.locator('#healthy').count()).toBe(0)

      // Update resetOn store key + clear boom -> inner boundary auto-resets and recovers!
      await page.click('#recover-btn')
      await page.waitForSelector('#healthy')
      expect(await page.textContent('#healthy')).toBe('healthy')
    } finally {
      await session.close()
    }
  }, 45_000)
})
