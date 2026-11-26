/**
 * Acceptance test for pluggable context emitters (default store-backed, react-context, custom,
 * unknown).
 */
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { checkProject, HostErrorCode, scanProject } from '@migaia/part-host'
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

/** Seeds a project with a 2-field context (`currency`, `locale`) and independent consumers. */
function seedContextProject(
  root: string,
  emitName?: string,
  extraPlugins: readonly string[] = []
): void {
  writeFile(root, 'part.project.json', JSON.stringify({ org: 'demo', project: 'ctx-emit' }))
  if (extraPlugins.length > 0) {
    writeFile(
      root,
      'part.config.ts',
      `export default { plugins: ${JSON.stringify(extraPlugins)} }\n`
    )
  }
  writeFile(
    root,
    'stores/prefs.ts',
    `import { defineStore } from '@migaia/part-host'
export const initial = { currency: 'USD', locale: 'en' }
export default defineStore({ initial: 'initial' })
`
  )
  const emitLine = emitName === undefined ? '' : `  emit: ${JSON.stringify(emitName)},\n`
  writeFile(
    root,
    'contexts/shop.ts',
    `import { defineContext } from '@migaia/part-host'
export default defineContext({
${emitLine}  fields: {
    currency: { store: 'prefs', select: 'currency' },
    locale: { store: 'prefs', select: 'locale' }
  }
})
`
  )
  writeFile(
    root,
    'parts/shell.tsx',
    `import { definePart } from '@migaia/part-host'
export function Shell({ children }: { children?: any }) { return <div>{children}</div> }
export default definePart({ component: 'Shell', container: true, props: {}, events: [] })
`
  )
  writeFile(
    root,
    'parts/currency-view.tsx',
    `import { definePart } from '@migaia/part-host'
let renders = 0
export function CurrencyView({ currency }: { currency?: string }) {
  renders += 1
  ;(window as any).__currencyRenders = renders
  return <span id="currency">{currency}</span>
}
export default definePart({ component: 'CurrencyView', props: { currency: 'string' }, events: [] })
`
  )
  writeFile(
    root,
    'parts/locale-toggle.tsx',
    `import { definePart } from '@migaia/part-host'
export function LocaleToggle({ locale, onSwitch }: { locale?: string; onSwitch?: () => void }) {
  return <button id="locale-btn" onClick={onSwitch}>{locale}</button>
}
export default definePart({ component: 'LocaleToggle', props: { locale: 'string' }, events: ['switch'] })
`
  )
  writeFile(
    root,
    'pages/home.json',
    JSON.stringify({
      id: 'home',
      route: '/',
      root: {
        id: 'root',
        part: 'shell',
        context: 'shop',
        children: [
          {
            id: 'cur',
            part: 'currency-view',
            bind: { currency: { context: 'shop', field: 'currency' } }
          },
          {
            id: 'loc',
            part: 'locale-toggle',
            bind: { locale: { context: 'shop', field: 'locale' } },
            on: {
              switch: {
                steps: [{ set: { store: 'prefs', select: 'locale' }, value: 'zh' }]
              }
            }
          }
        ]
      }
    })
  )
}

describe('pluggable context emitters', () => {
  it('avoids re-rendering currency consumer on locale change under default store-backed context', async () => {
    const root = makeTempProject(temps, 'part-ctx-default-')
    seedContextProject(root)

    const session = await launchProjectInBrowser(
      root,
      `import { createRoot } from 'react-dom/client'
import { Page_home } from './.gen/pages/home.tsx'
createRoot(document.getElementById('root')!).render(<Page_home />)
`
    )
    try {
      const { page, errors } = session
      expect(await page.textContent('#currency')).toBe('USD')
      expect(await page.textContent('#locale-btn')).toBe('en')
      const before = await page.evaluate(
        () => (window as unknown as { __currencyRenders: number }).__currencyRenders
      )

      await page.click('#locale-btn')
      expect(await page.textContent('#locale-btn')).toBe('zh')
      const after = await page.evaluate(
        () => (window as unknown as { __currencyRenders: number }).__currencyRenders
      )
      expect(after).toBe(before)
      expect(errors).toEqual([])
    } finally {
      await session.close()
    }
  }, 45_000)

  it('supports switching to react-context emitter plugin and rejects unknown emit names', async () => {
    const root = makeTempProject(temps, 'part-ctx-react-')
    const reactCtxPluginDir = join(REPO_ROOT, 'packages/part-plugin-react/src/context-react')
    seedContextProject(root, 'react-context', [reactCtxPluginDir])

    const project = await scanProject(root)
    const checkErrors = checkProject(project).filter((f) => f.level === 'error')
    expect(checkErrors).toEqual([])

    const session = await launchProjectInBrowser(
      root,
      `import { createRoot } from 'react-dom/client'
import { Page_home } from './.gen/pages/home.tsx'
createRoot(document.getElementById('root')!).render(<Page_home />)
`
    )
    try {
      const { page, errors } = session
      expect(await page.textContent('#currency')).toBe('USD')
      await page.click('#locale-btn')
      expect(await page.textContent('#locale-btn')).toBe('zh')
      expect(errors).toEqual([])
    } finally {
      await session.close()
    }

    // Unregistered context emitter name must fail checkProject with UNKNOWN_PLUGIN_EXTENSION.
    const badRoot = makeTempProject(temps, 'part-ctx-unknown-')
    seedContextProject(badRoot, 'nonexistent-ctx-emitter')
    const badProject = await scanProject(badRoot)
    const badFindings = checkProject(badProject).filter((f) => f.level === 'error')
    expect(
      badFindings.some((f) => f.message.includes(HostErrorCode.UNKNOWN_PLUGIN_EXTENSION))
    ).toBe(true)
  }, 45_000)

  it('allows registering a third custom IContextEmitter plugin without touching part-host', async () => {
    const root = makeTempProject(temps, 'part-ctx-custom-')
    const pluginDir = join(root, 'plugins/custom-ctx')
    writeFile(
      pluginDir,
      'plugin.json',
      JSON.stringify({ name: 'custom-ctx', entry: './index.mjs' })
    )
    writeFile(
      pluginDir,
      'index.mjs',
      `export default {
  name: 'custom-ctx',
  contextEmitters: {
    'custom-signal-ctx': {
      name: 'custom-signal-ctx',
      emitWiring() {},
      emitProvide() {},
      emitRead({ ctx, storeId, field }) {
        ctx.imports.add(ctx.wiringFile, 'store_' + storeId)
        return 'store_' + storeId + '.get().' + field
      }
    }
  }
}
`
    )
    seedContextProject(root, 'custom-signal-ctx', ['./plugins/custom-ctx'])

    const project = await scanProject(root)
    const checkErrors = checkProject(project).filter((f) => f.level === 'error')
    expect(checkErrors).toEqual([])
    expect(project.pluginRegistry.contextEmitters.has('custom-signal-ctx')).toBe(true)
  })
})
