import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import type { IGenerateTarget } from '../src/emit/index.ts'
import {
  HostErrorCode,
  buildGraph,
  checkProject,
  createPluginRegistry,
  generate,
  registerPlugin,
  scanProject,
  type IPartPlugin
} from '../src/index.ts'

/** Repo root used to dynamically load the built React target without cyclic dependencies. */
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

describe('plugin assembly conflict detection and feature isolation', () => {
  it('records PLUGIN_CONFLICT when two plugins register the same emitter or layer name', () => {
    /** Fresh plugin registry under test. */
    const registry = createPluginRegistry()
    /** First plugin registering a custom store emitter and layer emitter. */
    const pluginA: IPartPlugin = {
      name: 'plugin-a',
      layerEmitters: [{ name: 'analytics-layer' }],
      storeEmitters: {
        custom: {
          name: 'custom',
          emitWiring: () => {},
          emitSelect: () => 'null',
          emitSetField: () => '',
          emitEffectHandle: () => '{}'
        }
      }
    }
    /** Second plugin conflicting on both the layer emitter and store emitter names. */
    const pluginB: IPartPlugin = {
      name: 'plugin-b',
      layerEmitters: [{ name: 'analytics-layer' }],
      storeEmitters: {
        custom: {
          name: 'custom',
          emitWiring: () => {},
          emitSelect: () => 'null',
          emitSetField: () => '',
          emitEffectHandle: () => '{}'
        }
      }
    }
    registerPlugin(registry, pluginA)
    registerPlugin(registry, pluginB)

    expect(registry.conflicts).toHaveLength(2)
    expect(registry.conflicts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: 'layerEmitter',
          id: 'analytics-layer',
          existingPlugin: 'plugin-a',
          conflictingPlugin: 'plugin-b'
        }),
        expect.objectContaining({
          kind: 'storeEmitter',
          id: 'custom',
          existingPlugin: 'plugin-a',
          conflictingPlugin: 'plugin-b'
        })
      ])
    )
  })

  it('reports PLUGIN_CONFLICT via checkProject when two loaded directory plugins define conflicting extensions', async () => {
    /** Temporary workspace holding two conflicting local plugins and a project. */
    const root = mkdtempSync(join(tmpdir(), 'tianshu-assemble-'))
    temps.push(root)
    mkdirSync(join(root, 'plugins', 'alpha'), { recursive: true })
    mkdirSync(join(root, 'plugins', 'beta'), { recursive: true })
    mkdirSync(join(root, 'pages'), { recursive: true })
    mkdirSync(join(root, 'parts', 'box'), { recursive: true })

    writeFileSync(
      join(root, 'plugins', 'alpha', 'plugin.json'),
      JSON.stringify({ name: 'alpha', entry: './plugin.mjs' })
    )
    writeFileSync(
      join(root, 'plugins', 'alpha', 'plugin.mjs'),
      `export default { name: 'alpha', layerEmitters: [{ name: 'shared-layer' }] }\n`
    )
    writeFileSync(
      join(root, 'plugins', 'beta', 'plugin.json'),
      JSON.stringify({ name: 'beta', entry: './plugin.mjs' })
    )
    writeFileSync(
      join(root, 'plugins', 'beta', 'plugin.mjs'),
      `export default { name: 'beta', layerEmitters: [{ name: 'shared-layer' }] }\n`
    )
    writeFileSync(join(root, 'part.project.json'), JSON.stringify({ org: 'acme', project: 'asm' }))
    writeFileSync(
      join(root, 'part.config.ts'),
      `import { defineProjectConfig } from '@migaia/part-host'\nexport default defineProjectConfig({ plugins: ['./plugins/alpha', './plugins/beta'] })\n`
    )
    writeFileSync(
      join(root, 'parts', 'box', 'index.tsx'),
      `import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'Box', props: {}, events: [] })\nexport function Box() { return null }\n`
    )
    writeFileSync(
      join(root, 'pages', 'home.json'),
      JSON.stringify({ id: 'home', route: '/', root: { id: 'b1', part: 'box' } })
    )

    /** Scanned project with conflicting plugins loaded. */
    const project = await scanProject(root)
    /** Contract check errors for plugin conflict. */
    const errors = checkProject(project).filter((f) => f.level === 'error')
    expect(errors.some((e) => e.message.includes(HostErrorCode.PLUGIN_CONFLICT))).toBe(true)
    expect(errors.some((e) => e.message.includes('shared-layer'))).toBe(true)
  })

  it('omits unused feature imports from generated wiring when no unit or project config declares them', async () => {
    /**
     * Minimal project using default fetch (not xhr) and an effect declaring no resources or xhr
     * feature.
     */
    const root = mkdtempSync(join(tmpdir(), 'tianshu-feat-iso-'))
    temps.push(root)
    mkdirSync(join(root, 'stores'), { recursive: true })
    mkdirSync(join(root, 'effects'), { recursive: true })
    mkdirSync(join(root, 'parts', 'box'), { recursive: true })
    mkdirSync(join(root, 'pages'), { recursive: true })

    writeFileSync(join(root, 'part.project.json'), JSON.stringify({ org: 'acme', project: 'iso' }))
    writeFileSync(
      join(root, 'stores', 'counter.ts'),
      `import { defineStore } from '@migaia/part-host'\nexport default defineStore({ initial: 'initial' })\nexport const initial = { n: 0 }\n`
    )
    writeFileSync(
      join(root, 'effects', 'bump.ts'),
      `import { defineEffect } from '@migaia/part-host'\nexport default defineEffect({ run: 'runBump', reads: ['counter'], writes: ['counter'], resources: [] })\nexport function runBump(ctx: any) { ctx.stores.counter.setField('n', ctx.stores.counter.get().n + 1) }\n`
    )
    writeFileSync(
      join(root, 'parts', 'box', 'index.tsx'),
      `import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'Box', props: {}, events: ['click'] })\nexport function Box() { return null }\n`
    )
    writeFileSync(
      join(root, 'pages', 'home.json'),
      JSON.stringify({
        id: 'home',
        route: '/',
        root: { id: 'b1', part: 'box', on: { click: 'bump' } }
      })
    )

    /** Scanned project and graph. */
    const project = await scanProject(root)
    const graph = buildGraph(project)
    /** Output directory. */
    const outDir = join(root, '.generated')
    const reactTarget = await loadReactTarget()
    generate(project, graph, { outDir, dev: false }, reactTarget)

    /** Generated wiring text. */
    const wiring = readFileSync(join(outDir, 'wiring.ts'), 'utf8')
    expect(wiring).not.toContain('xhrHttp')
    expect(wiring).not.toContain('setHttpFeature')
    expect(wiring).not.toContain('downloadFeature')
    expect(wiring).not.toContain('themeFeature')
  })
})
