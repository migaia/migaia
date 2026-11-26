import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  buildGraph,
  generate,
  registerPlugin,
  scanProject,
  type IMutablePluginRegistry
} from '@migaia/part-host'
import { reactTarget } from '../src/index.ts'
import contextReactPlugin from '../src/context-react/plugin.ts'
import { ReactHookErrorCode, assertValueRefDeps } from '../src/hooks-react/index.ts'
import shellPlugin from '../src/shell/plugin.ts'

/** Temporary directories cleaned up after each test case. */
const tempDirs: string[] = []

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir !== undefined) rmSync(dir, { recursive: true, force: true })
  }
})

/** Creates a metadata project exercising stores, forms, fields, recursive fragments, and events. */
function createSampleProject(): string {
  /** Temporary project root. */
  const root = mkdtempSync(join(tmpdir(), 'tianshu-react-target-'))
  tempDirs.push(root)
  mkdirSync(join(root, 'stores'), { recursive: true })
  mkdirSync(join(root, 'models'), { recursive: true })
  mkdirSync(join(root, 'contexts'), { recursive: true })
  mkdirSync(join(root, 'fragments'), { recursive: true })
  mkdirSync(join(root, 'parts', 'box'), { recursive: true })
  mkdirSync(join(root, 'parts', 'input'), { recursive: true })
  mkdirSync(join(root, 'pages'), { recursive: true })

  writeFileSync(join(root, 'part.project.json'), JSON.stringify({ org: 'acme', project: 'shop' }))
  writeFileSync(
    join(root, 'stores', 'cart.ts'),
    `import { defineStore } from '@migaia/part-host'\nexport default defineStore({ initial: 'initial' })\nexport const initial = { total: 0 }\n`
  )
  writeFileSync(
    join(root, 'models', 'item.ts'),
    `import { defineModel } from '@migaia/part-host'\nexport default defineModel({ fields: { title: { type: 'string', required: true } } })\n`
  )
  writeFileSync(
    join(root, 'contexts', 'theme.ts'),
    `import { defineContext } from '@migaia/part-host'\nexport default defineContext({ emit: 'react-context', fields: { total: { store: 'cart', select: 'total' } } })\n`
  )
  writeFileSync(
    join(root, 'parts', 'box', 'index.tsx'),
    `import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'Box', props: { title: 'string' }, events: ['click'], container: true })\nexport function Box(props: any) { return props.children ?? null }\n`
  )
  writeFileSync(
    join(root, 'parts', 'input', 'index.tsx'),
    `import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'Input', props: { value: 'string', error: 'string' }, events: ['change'] })\nexport function Input() { return null }\n`
  )
  writeFileSync(
    join(root, 'fragments', 'tree.json'),
    JSON.stringify({
      id: 'tree',
      maxDepth: 5,
      root: {
        id: 'node',
        part: 'box',
        children: [{ id: 'self', fragment: 'tree' }]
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
        provides: ['theme'],
        form: { model: 'item' },
        boundary: { fallbackTitle: 'Error' },
        children: [
          {
            id: 'title-input',
            part: 'input',
            field: 'title',
            bind: { value: { $field: 'title' }, error: { $field: 'title', select: 'error' } }
          },
          { id: 'tree-use', fragment: 'tree' }
        ]
      }
    })
  )
  return root
}

describe('@migaia/part-plugin-react codegen target and sub-plugins', () => {
  it('emits bare runtime specifiers, form scope, shell wrappers, react-context, and recursive fragment depth guard', async () => {
    /** Temporary sample project directory. */
    const root = createSampleProject()
    /** Output directory for generated TSX/TS files. */
    const outDir = join(root, '.generated')
    /** Scanned project model. */
    const project = await scanProject(root)
    /** Mutable plugin registry for injecting built-in plugins in test. */
    const registry = project.pluginRegistry as IMutablePluginRegistry
    registerPlugin(registry, shellPlugin)
    registerPlugin(registry, contextReactPlugin)

    /** Relationship graph. */
    const graph = buildGraph(project)
    expect(graph.problems).toEqual([])

    /** Emitted files on disk. */
    const written = generate(project, graph, { outDir, dev: true }, reactTarget)
    expect(written.length).toBeGreaterThanOrEqual(4)

    /** Generated wiring module text. */
    const wiring = readFileSync(join(outDir, 'wiring.ts'), 'utf8')
    expect(wiring).toContain("from '@migaia/part-runtime'")
    expect(wiring).toContain("from '@migaia/part-plugin-react/context-react'")

    /** Generated home page TSX text. */
    const page = readFileSync(join(outDir, 'pages', 'home.tsx'), 'utf8')
    expect(page).toContain("from '@migaia/part-plugin-react/runtime'")
    expect(page).toContain("from '@migaia/part-plugin-react/shell'")
    expect(page).toContain('FormScopeContext.Provider')
    expect(page).toContain('ShellErrorBoundary')
    expect(page).toContain('FragmentDepthContext.Provider')
    expect(page).toContain('>= 5')

    /** Generated app entry TSX text with shell root providers. */
    const app = readFileSync(join(outDir, 'app.tsx'), 'utf8')
    expect(app).toContain("from '@migaia/part-plugin-react/shell'")
    expect(app).toContain('ShellErrorOutletProvider')
    expect(app).toContain('ShellDialogHostProvider')
  })

  it('rejects non-value deps in hooks-react with coded part.hooks.react errors', () => {
    expect(assertValueRefDeps('useReactMemo', [1, 'a', true])).toEqual([1, 'a', true])
    expect(() => assertValueRefDeps('useReactMemo', [() => 1])).toThrow()
    /** Captured coded error for non-array deps. */
    let caught: unknown
    try {
      assertValueRefDeps('useReactCallback', 'bad')
    } catch (error) {
      caught = error
    }
    expect((caught as { readonly code?: string })?.code).toBe(ReactHookErrorCode.INVALID_DEPS_ARRAY)
  })
})
