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
import shellPlugin from '../src/shell/plugin.ts'

/** Temporary project directories removed after each test. */
const tempDirs: string[] = []

afterEach(() => {
  while (tempDirs.length > 0) {
    /** Temporary directory path being cleaned up. */
    const dir = tempDirs.pop()
    if (dir !== undefined) rmSync(dir, { recursive: true, force: true })
  }
})

/**
 * Creates a project exercising dual-mode `defineLayout`, node `attrs`/`tabIndex`/`aria.role`, and
 * `document` merging.
 */
function createLayoutDocumentProject(): string {
  /** Temporary project root. */
  const root = mkdtempSync(join(tmpdir(), 'tianshu-layout-doc-'))
  tempDirs.push(root)
  mkdirSync(join(root, 'stores'), { recursive: true })
  mkdirSync(join(root, 'layouts'), { recursive: true })
  mkdirSync(join(root, 'messages'), { recursive: true })
  mkdirSync(join(root, 'parts', 'box'), { recursive: true })
  mkdirSync(join(root, 'pages'), { recursive: true })

  writeFileSync(
    join(root, 'part.project.json'),
    JSON.stringify({ org: 'acme', project: 'console' })
  )
  writeFileSync(
    join(root, 'part.config.ts'),
    `export default {
  document: {
    html: { lang: 'zh-CN', data: { app: 'tianshu' } },
    titleTemplate: '%s(天枢)',
    meta: [{ key: 'viewport', name: 'viewport', content: 'width=device-width, initial-scale=1' }]
  }
}
`
  )
  writeFileSync(
    join(root, 'stores', 'ui.ts'),
    `import { defineStore } from '@migaia/part-host'
export default defineStore({ initial: 'initial' })
export const initial = { density: 'compact' }
`
  )
  writeFileSync(
    join(root, 'messages', 'common.ts'),
    `import { defineMessages } from '@migaia/part-host'
export default defineMessages({
  defaultLocale: 'zh-CN',
  locales: {
    'zh-CN': { loginTitle: '登录', layoutHint: '安全通道' }
  }
})
`
  )
  writeFileSync(
    join(root, 'parts', 'box', 'index.tsx'),
    `import { definePart } from '@migaia/part-host'
export default definePart({
  component: 'Box',
  props: { label: 'string', density: 'string', routeId: 'string' },
  events: [],
  container: true
})
export function Box(props: any) { return props.children ?? null }
`
  )
  writeFileSync(
    join(root, 'layouts', 'meta-stage.ts'),
    `import { defineLayout } from '@migaia/part-host'
export default defineLayout({
  slots: ['content', 'aside'],
  className: 'stage-base',
  document: {
    html: { data: { stage: 'auth' } },
    meta: [{ key: 'robots', name: 'robots', content: 'noindex' }]
  },
  root: {
    id: 'stage-frame',
    part: 'box',
    children: [{ slot: 'content' }, { slot: 'aside' }]
  }
})
`
  )
  writeFileSync(
    join(root, 'layouts', 'tsx-shell.tsx'),
    `import { defineLayout } from '@migaia/part-host'
export default defineLayout({
  component: 'TsxShell',
  slots: ['content', 'header']
})
export function TsxShell(props: any) { return props.children ?? null }
`
  )
  writeFileSync(
    join(root, 'pages', 'login.json'),
    JSON.stringify({
      id: 'login',
      route: '/login/:slug',
      title: { $t: 'common:loginTitle' },
      layout: 'meta-stage',
      layoutClassName: 'login-stage',
      layoutTabIndex: 0,
      layoutAria: { role: 'main', label: 'Login Stage' },
      layoutData: { surface: 'auth' },
      layoutAttrs: { 'data-test-custom': 'yes' },
      layoutProps: {
        label: { $t: 'common:layoutHint' },
        density: { store: 'ui', select: 'density' },
        routeId: { $route: 'slug' }
      },
      layoutSlots: {
        aside: { id: 'aside-note', part: 'box', props: { label: 'Aside' } }
      },
      root: {
        id: 'login-card',
        part: 'box',
        tabIndex: -1,
        aria: { role: 'region', label: 'Card' },
        attrs: { spellCheck: false },
        props: { label: 'Form' }
      }
    })
  )
  writeFileSync(
    join(root, 'pages', 'dashboard.json'),
    JSON.stringify({
      id: 'dashboard',
      route: '/dashboard',
      title: '控制台',
      layout: 'tsx-shell',
      layoutAria: { role: 'application' },
      layoutSlots: {
        header: { id: 'dash-header', part: 'box', props: { label: 'Header' } }
      },
      root: {
        id: 'dash-body',
        part: 'box',
        props: { label: 'Body' }
      }
    })
  )
  return root
}

describe('reactTarget dual-mode defineLayout & document metadata codegen', () => {
  it('emits metadata-tree layout, TSX component layout, node attrs/role/tabIndex, and merged document head effects', async () => {
    /** Temporary project root. */
    const root = createLayoutDocumentProject()
    /** Output directory for generated React code. */
    const outDir = join(root, '.generated')
    /** Scanned project metadata. */
    const project = await scanProject(root)
    /** Mutable plugin registry for injecting built-in plugins in test. */
    const registry = project.pluginRegistry as IMutablePluginRegistry
    registerPlugin(registry, shellPlugin)
    /** Relationship graph built from scanned metadata. */
    const graph = buildGraph(project)

    generate(project, graph, { outDir, dev: true }, reactTarget)

    /** Generated TSX source for the metadata-tree layout page. */
    const loginSource = readFileSync(join(outDir, 'pages', 'login.tsx'), 'utf8')
    expect(loginSource).toContain('applyDocumentHead')
    expect(loginSource).toContain('useT(i18n)')
    expect(loginSource).toContain('"%s(天枢)"')
    expect(loginSource).toContain('t("common:loginTitle")')
    expect(loginSource).toContain('"stage": "auth"')
    expect(loginSource).toContain('"app": "tianshu"')
    expect(loginSource).toContain('stage-base login-stage')
    expect(loginSource).toContain('t("common:layoutHint")')
    expect(loginSource).toContain('"role": "main"')
    expect(loginSource).toContain('"role": "region"')
    expect(loginSource).not.toContain('aria-role')
    expect(loginSource).toContain('"tabIndex": 0')
    expect(loginSource).toContain('"tabIndex": -1')
    expect(loginSource).toContain('data-test-custom')
    expect(loginSource).toContain('spellCheck')

    /** Generated TSX source for the TSX component layout page. */
    const dashSource = readFileSync(join(outDir, 'pages', 'dashboard.tsx'), 'utf8')
    expect(dashSource).toContain('TsxShell')
    expect(dashSource).toContain('header=')
    expect(dashSource).toContain('"role": "application"')
    expect(dashSource).toContain('applyDocumentHead')
    expect(dashSource).toContain('"控制台"')
  })
})
