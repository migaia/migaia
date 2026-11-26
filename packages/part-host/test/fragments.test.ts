import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import type { IGenerateTarget } from '../src/emit/index.ts'
import {
  buildGraph,
  generate,
  registerPlugin,
  scanProject,
  type IMutablePluginRegistry
} from '../src/index.ts'

/** Repo root used to load the built React target. */
const REPO_ROOT = resolve(import.meta.dirname, '../../..')

/** Temporary directories removed after each test. */
const temps: string[] = []

afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** Dynamically loads `reactTarget` from `@migaia/part-plugin-react/dist`. */
async function loadReactTarget(): Promise<IGenerateTarget> {
  const url = pathToFileURL(join(REPO_ROOT, 'packages/part-plugin-react/dist/index.js')).href
  const mod = (await import(url)) as { readonly reactTarget: IGenerateTarget }
  return mod.reactTarget
}

describe('fragments and build-time enhancers', () => {
  it('expands a reusable fragment used twice on a page with isolated scoped node ids and host prop overrides', async () => {
    /** Temporary project with one fragment used in two places on the same page. */
    const root = mkdtempSync(join(tmpdir(), 'tianshu-frag-'))
    temps.push(root)
    mkdirSync(join(root, 'fragments'), { recursive: true })
    mkdirSync(join(root, 'parts', 'box'), { recursive: true })
    mkdirSync(join(root, 'parts', 'label'), { recursive: true })
    mkdirSync(join(root, 'pages'), { recursive: true })

    writeFileSync(
      join(root, 'part.project.json'),
      JSON.stringify({ org: 'acme', project: 'frags' })
    )
    writeFileSync(
      join(root, 'parts', 'box', 'index.tsx'),
      `import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'Box', props: { title: 'string' }, events: [], container: true })\nexport function Box(props: any) { return props.children ?? null }\n`
    )
    writeFileSync(
      join(root, 'parts', 'label', 'index.tsx'),
      `import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'Label', props: { text: 'string' }, events: [] })\nexport function Label() { return null }\n`
    )
    writeFileSync(
      join(root, 'fragments', 'info-card.json'),
      JSON.stringify({
        id: 'info-card',
        slots: { body: { required: false } },
        root: {
          id: 'card-root',
          part: 'box',
          props: { title: 'Default Title' },
          children: [{ id: 'slot-body', part: 'label', slot: 'body' }]
        }
      })
    )
    writeFileSync(
      join(root, 'pages', 'home.json'),
      JSON.stringify({
        id: 'home',
        route: '/',
        root: {
          id: 'page-root',
          part: 'box',
          children: [
            {
              id: 'first-card',
              part: '',
              fragment: 'info-card',
              props: { title: 'First Card' },
              slots: { body: { part: 'label', props: { text: 'Body One' } } }
            },
            {
              id: 'second-card',
              part: '',
              fragment: 'info-card',
              props: { title: 'Second Card' },
              slots: { body: { part: 'label', props: { text: 'Body Two' } } }
            }
          ]
        }
      })
    )

    /** Scanned project and graph. */
    const project = await scanProject(root)
    const graph = buildGraph(project)
    expect(graph.problems).toEqual([])

    /** Generated page output. */
    const outDir = join(root, '.generated')
    const reactTarget = await loadReactTarget()
    generate(project, graph, { outDir, dev: false }, reactTarget)
    const pageCode = readFileSync(join(outDir, 'pages', 'home.tsx'), 'utf8')

    // Both usages are instantiated with unique node components and their respective props/slots.
    expect(pageCode).toContain('const Node_first_card =')
    expect(pageCode).toContain('const Node_second_card =')
    expect(pageCode).toContain('title={"First Card"}')
    expect(pageCode).toContain('title={"Second Card"}')
    expect(pageCode).toContain('text={"Body One"}')
    expect(pageCode).toContain('text={"Body Two"}')
    // Fragment component is imported once for the underlying part, with no runtime fragment engine.
    expect(pageCode.match(/import \{ Box as Part_box \}/g)).toHaveLength(1)
  })

  it('applies build-time enhancers to rewrite the emitted page tree without emitting enhancer code to runtime', async () => {
    /** Temporary project enhanced at build time by a plugin `IBuildEnhancer`. */
    const root = mkdtempSync(join(tmpdir(), 'tianshu-enhancer-'))
    temps.push(root)
    mkdirSync(join(root, 'parts', 'box'), { recursive: true })
    mkdirSync(join(root, 'pages'), { recursive: true })

    writeFileSync(join(root, 'part.project.json'), JSON.stringify({ org: 'acme', project: 'enh' }))
    writeFileSync(
      join(root, 'parts', 'box', 'index.tsx'),
      `import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'Box', props: { title: 'string' }, events: [] })\nexport function Box() { return null }\n`
    )
    writeFileSync(
      join(root, 'pages', 'home.json'),
      JSON.stringify({
        id: 'home',
        route: '/',
        root: { id: 'hero', part: 'box', props: { title: 'Original' } }
      })
    )

    /** Scanned project with an injected build-time enhancer. */
    const project = await scanProject(root)
    const registry = project.pluginRegistry as IMutablePluginRegistry
    registerPlugin(registry, {
      name: 'title-enhancer-plugin',
      enhancers: [
        {
          name: 'inject-banner-title',
          beforeEmit(proj) {
            return {
              ...proj,
              pages: proj.pages.map((p) => ({
                ...p,
                root: {
                  ...p.root,
                  props: { ...p.root.props, title: 'Enhanced At Build Time' },
                  data: { ...p.root.data, enhanced: 'yes' }
                }
              }))
            }
          }
        }
      ]
    })

    const graph = buildGraph(project)
    const outDir = join(root, '.generated')
    const reactTarget = await loadReactTarget()
    generate(project, graph, { outDir, dev: false }, reactTarget)

    /** Generated page and wiring outputs. */
    const pageCode = readFileSync(join(outDir, 'pages', 'home.tsx'), 'utf8')
    const wiringCode = readFileSync(join(outDir, 'wiring.ts'), 'utf8')
    expect(pageCode).toContain('Enhanced At Build Time')
    expect(pageCode).toContain('"data-enhanced": "yes"')
    expect(pageCode).not.toContain('inject-banner-title')
    expect(pageCode).not.toContain('beforeEmit')
    expect(wiringCode).not.toContain('beforeEmit')
  })
})
