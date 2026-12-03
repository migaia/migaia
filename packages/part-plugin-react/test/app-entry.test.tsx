/** Acceptance test for generated `app.tsx` root provider assembly (router, shell, query, custom). */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { buildGraph, generate, scanProject } from '@migaia/part-host'
import { reactTarget } from '../src/index.ts'
import { cleanupTemps, makeTempProject, writeFile } from './helpers/browser-harness.ts'
import { REPO_ROOT } from './helpers/vite-aliases.ts'

/** Temporary project directories removed after each test. */
const temps: string[] = []

afterEach(() => {
  cleanupTemps(temps)
})

describe('generated app.tsx root wrapper assembly', () => {
  it('wraps App with router, shell error outlet & dialog host, query provider, and custom plugin wrapper', async () => {
    const root = makeTempProject(temps, 'part-app-entry-')
    const routerPluginDir = join(REPO_ROOT, 'packages/part-plugin-router')
    const shellPluginDir = join(REPO_ROOT, 'packages/part-plugin-react/src/shell')
    const tanstackPluginDir = join(REPO_ROOT, 'packages/part-plugin-query-tanstack')
    const customPluginDir = join(root, 'plugins/custom-wrapper')

    writeFile(
      customPluginDir,
      'plugin.json',
      JSON.stringify({ name: 'custom-wrapper', entry: './index.mjs' })
    )
    writeFile(
      customPluginDir,
      'index.mjs',
      `export default {
  name: 'custom-wrapper',
  appRootWrappers: [
    { modulePath: './custom-provider.tsx', component: 'CustomTelemetryProvider', order: 80 }
  ]
}
`
    )
    writeFile(root, 'part.project.json', JSON.stringify({ org: 'demo', project: 'shell-entry' }))
    writeFile(
      root,
      'part.config.ts',
      `export default {
  router: 'react-router',
  plugins: ${JSON.stringify([routerPluginDir, shellPluginDir, tanstackPluginDir, './plugins/custom-wrapper'])}
}
`
    )
    writeFile(
      root,
      'messages/common.ts',
      `import { defineMessages } from '@migaia/part-host'
export const catalogs = { en: { hello: 'Hello' }, zh: { hello: '你好' } }
export default defineMessages({ defaultLocale: 'en', catalogs: 'catalogs' })
`
    )
    writeFile(
      root,
      'resources/items.ts',
      `import { defineResource } from '@migaia/part-host'
export async function list() { return [] }
export default defineResource({ operations: { list: 'list' }, reads: ['list'], emit: 'tanstack' })
`
    )
    writeFile(
      root,
      'parts/home.tsx',
      `import { definePart } from '@migaia/part-host'
export function Home({ title }: { title?: string }) { return <h1>{title}</h1> }
export default definePart({ component: 'Home', props: { title: 'string' }, events: [] })
`
    )
    writeFile(
      root,
      'pages/home.json',
      JSON.stringify({
        id: 'home',
        route: '/',
        root: { id: 'root', part: 'home', props: { title: { $t: 'common:hello' } } }
      })
    )

    const project = await scanProject(root)
    const graph = buildGraph(project)
    const outDir = join(root, '.gen')
    generate(project, graph, { outDir, dev: true }, reactTarget)

    const appSource = readFileSync(join(outDir, 'app.tsx'), 'utf8')
    const wiringSource = readFileSync(join(outDir, 'wiring.ts'), 'utf8')

    expect(appSource).toContain('ShellErrorOutletProvider')
    expect(appSource).toContain('ShellDialogHostProvider')
    expect(appSource).toContain('TanstackQueryProvider')
    expect(appSource).toContain('CustomTelemetryProvider')
    expect(appSource).toContain('ReactRouterApp')
    expect(wiringSource).toContain('I18nRuntime')
    // Apps hosted by the platform follow the language the user chose in the console.
    expect(wiringSource).toMatch(
      /new I18nRuntime\("en", \{[^}]*\}, \{ persistKey: "tianshu:locale" \}\)/
    )
  })
})
