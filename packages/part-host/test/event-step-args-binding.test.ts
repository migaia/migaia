import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import type { IGenerateTarget } from '../src/emit/index.ts'
import { buildGraph, generate, scanProject } from '../src/index.ts'

/** Repo root used to dynamically load `reactTarget` without cyclic package dependencies. */
const REPO_ROOT = resolve(import.meta.dirname, '../../..')

/** Temporary project directories removed after each test. */
const temps: string[] = []

afterEach(() => {
  while (temps.length > 0) {
    const dir = temps.pop()
    if (dir !== undefined) rmSync(dir, { recursive: true, force: true })
  }
})

/** Dynamically loads built `reactTarget` from `@migaia/part-plugin-react/dist`. */
async function loadReactTarget(): Promise<IGenerateTarget> {
  const url = pathToFileURL(join(REPO_ROOT, 'packages/part-plugin-react/dist/index.js')).href
  const mod = (await import(url)) as { readonly reactTarget: IGenerateTarget }
  return mod.reactTarget
}

describe('event step args binding resolution', () => {
  it('resolves { derive, select }, { store, select }, and { $t } inside event step args instead of emitting literal objects', async () => {
    const root = mkdtempSync(join(tmpdir(), 'tianshu-step-args-'))
    temps.push(root)
    mkdirSync(join(root, 'stores'), { recursive: true })
    mkdirSync(join(root, 'derives'), { recursive: true })
    mkdirSync(join(root, 'effects'), { recursive: true })
    mkdirSync(join(root, 'messages'), { recursive: true })
    mkdirSync(join(root, 'parts', 'nav-btn'), { recursive: true })
    mkdirSync(join(root, 'pages'), { recursive: true })

    writeFileSync(
      join(root, 'part.project.json'),
      JSON.stringify({ org: 'acme', project: 'step-args-demo' }),
      'utf8'
    )
    writeFileSync(
      join(root, 'stores', 'ui.ts'),
      `import { defineStore } from '@migaia/part-host'
export const initial = { activeTab: 'builds' }
export default defineStore({ initial: 'initial' })
`,
      'utf8'
    )
    writeFileSync(
      join(root, 'derives', 'shell-nav-view.ts'),
      `import { defineDerive } from '@migaia/part-host'
export function computeShellNavView() { return { upLinkHref: '/t/acme/w/shop' } }
export default defineDerive({ reads: ['ui'], compute: 'computeShellNavView' })
`,
      'utf8'
    )
    writeFileSync(
      join(root, 'effects', 'navigate.ts'),
      `import { defineEffect } from '@migaia/part-host'
export async function runNavigate(_arg: unknown): Promise<void> {}
export default defineEffect({ run: 'runNavigate', reads: [], writes: [], resources: [] })
`,
      'utf8'
    )
    writeFileSync(
      join(root, 'messages', 'common.ts'),
      `import { defineMessages } from '@migaia/part-host'
export const catalogs = { zh: { back: '返回上级' }, en: { back: 'Back' } } as const
export default defineMessages({ catalogs: 'catalogs', defaultLocale: 'zh' })
`,
      'utf8'
    )
    writeFileSync(
      join(root, 'parts', 'nav-btn', 'index.tsx'),
      `import { definePart } from '@migaia/part-host'
export function NavBtn(props: { readonly onPress?: () => void }) { return <button onClick={props.onPress}>Go</button> }
export default definePart({ component: 'NavBtn', props: {}, events: ['press'] })
`,
      'utf8'
    )
    writeFileSync(
      join(root, 'pages', 'home.json'),
      JSON.stringify({
        id: 'home',
        route: '/',
        root: {
          id: 'up-btn',
          part: 'nav-btn',
          on: {
            press: {
              steps: [
                {
                  effect: 'navigate',
                  args: {
                    path: { derive: 'shell-nav-view', select: 'upLinkHref' },
                    tab: { store: 'ui', select: 'activeTab' },
                    label: { $t: 'common:back' }
                  }
                }
              ]
            }
          }
        }
      }),
      'utf8'
    )

    const outDir = join(root, '.generated')
    const project = await scanProject(root)
    const graph = buildGraph(project)
    expect(graph.problems).toEqual([])

    const reactTarget = await loadReactTarget()
    generate(project, graph, { outDir, dev: false }, reactTarget)

    const generatedPage = readFileSync(join(outDir, 'pages', 'home.tsx'), 'utf8')
    // Must emit resolved runtime expressions, NEVER literal binding objects!
    expect(generatedPage).not.toContain('"derive": "shell-nav-view"')
    expect(generatedPage).not.toContain('"store": "ui"')
    expect(generatedPage).not.toContain('"$t": "common:back"')
    expect(generatedPage).toContain('upLinkHref')
    expect(generatedPage).toContain('store_ui.get()')
    expect(generatedPage).toContain('activeTab')
    expect(generatedPage).toContain('t("common:back")')
  })
})
