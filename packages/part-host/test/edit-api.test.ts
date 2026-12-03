/**
 * Acceptance test proving `executeEditCommand` (CLI) and `POST /__part/edit` (HTTP) produce
 * byte-identical files.
 */
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { executeEditCommand, type IGenerateTarget } from '../src/index.ts'
import { partCodegen } from '../src/vite/index.ts'
import { buildTestViteAliases, REPO_ROOT } from './helpers/vite-aliases.ts'

/** Node require rooted at the workspace root to load Vite without extra package deps. */
const rootRequire = createRequire(join(REPO_ROOT, 'package.json'))

/** Temporary directories created during tests for cleanup. */
const tempDirs: string[] = []

/** Creates a temp directory and registers it for cleanup. */
function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

/** Writes a UTF-8 file, creating parent directories as needed. */
function writeProjectFile(root: string, rel: string, content: string): void {
  const full = join(root, rel)
  mkdirSync(join(full, '..'), { recursive: true })
  writeFileSync(full, content, 'utf8')
}

/** Seeds an identical starter project for CLI vs HTTP edit comparison. */
function seedProject(root: string): void {
  writeProjectFile(
    root,
    'part.project.json',
    JSON.stringify({ org: 'demo', project: 'edit-parity' })
  )
  writeProjectFile(
    root,
    'parts/box.tsx',
    `import { definePart } from '@migaia/part-host'
export function Box({ title, children }: { title?: string; children?: unknown }) {
  return <section data-title={title}>{children}</section>
}
export default definePart({
  component: 'Box',
  container: true,
  props: { title: 'string' },
  events: []
})
`
  )
  writeProjectFile(
    root,
    'parts/label.tsx',
    `import { definePart } from '@migaia/part-host'
export function Label({ text }: { text?: string }) {
  return <span>{text}</span>
}
export default definePart({
  component: 'Label',
  props: { text: 'string' },
  events: []
})
`
  )
  writeProjectFile(
    root,
    'stores/prefs.ts',
    `import { defineStore } from '@migaia/part-host'
export const initial = { theme: 'light' }
export default defineStore({ initial: 'initial', scope: 'app' })
`
  )
  writeProjectFile(
    root,
    'pages/home.json',
    `${JSON.stringify(
      {
        id: 'home',
        route: '/',
        root: { id: 'root', part: 'box', props: { title: 'Start' }, children: [] }
      },
      null,
      2
    )}\n`
  )
}

/** Deterministic edit command sequence executed through both CLI and HTTP surfaces. */
const EDIT_SEQUENCE: readonly {
  readonly command: string
  readonly payload: Readonly<Record<string, unknown>>
}[] = [
  {
    command: 'set-prop',
    payload: { page: 'home', nodeId: 'root', name: 'title', value: 'Updated' }
  },
  {
    command: 'add-node',
    payload: {
      page: 'home',
      parentId: 'root',
      node: { id: 'lbl', part: 'label', props: { text: 'Hello' } }
    }
  },
  {
    command: 'set-layer',
    payload: {
      page: 'home',
      nodeId: 'lbl',
      layer: 'bind',
      value: { text: { store: 'prefs', select: 'theme' } }
    }
  },
  {
    command: 'set-layer',
    payload: { page: 'home', nodeId: 'root', layer: 'style', value: { padding: 12 } }
  },
  {
    command: 'set-unit-config',
    payload: {
      kind: 'store',
      id: 'prefs',
      merge: true,
      config: { scope: 'page', persist: { storage: 'local', version: 1 } }
    }
  }
]

describe('unified edit API parity (CLI vs POST /__part/edit)', () => {
  afterEach(() => {
    for (const dir of tempDirs.splice(0)) {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('produces byte-identical page JSON and unit files via executeEditCommand and POST /__part/edit', async () => {
    const cliRoot = makeTempDir('part-edit-cli-')
    const httpProjectsRoot = makeTempDir('part-edit-http-')
    const httpProjectRoot = join(httpProjectsRoot, 'demo', 'edit-parity')
    seedProject(cliRoot)
    seedProject(httpProjectRoot)

    // 1. Apply sequence directly via shared CLI edit executor.
    for (const step of EDIT_SEQUENCE) {
      executeEditCommand(cliRoot, step.command, step.payload)
    }

    // 2. Apply identical sequence over HTTP via Vite dev server POST /__part/edit.
    const reactMod = (await import(
      pathToFileURL(join(REPO_ROOT, 'packages/part-plugin-react/dist/index.js')).href
    )) as { readonly reactTarget: IGenerateTarget }
    const vite = rootRequire('vite') as typeof import('vite')
    const outRoot = makeTempDir('part-edit-out-')
    const server = await vite.createServer({
      root: httpProjectsRoot,
      logLevel: 'silent',
      server: {
        host: '127.0.0.1',
        port: 0,
        strictPort: false,
        fs: { allow: [REPO_ROOT, httpProjectsRoot, outRoot] }
      },
      resolve: { alias: [...buildTestViteAliases()] },
      plugins: [
        ...(partCodegen({
          projectsRoot: httpProjectsRoot,
          outDir: outRoot,
          target: reactMod.reactTarget
        }) as unknown as import('vite').PluginOption[])
      ]
    })

    try {
      await server.listen()
      const addr = server.httpServer?.address()
      const port = typeof addr === 'object' && addr !== null ? addr.port : 0
      expect(port).toBeGreaterThan(0)

      for (const step of EDIT_SEQUENCE) {
        const res = await fetch(`http://127.0.0.1:${port}/__part/edit?project=demo/edit-parity`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ command: step.command, payload: step.payload })
        })
        expect(res.status).toBe(200)
        const json = (await res.json()) as { readonly ok?: boolean }
        expect(json.ok).toBe(true)
      }
    } finally {
      await server.close()
    }

    // 3. Compare every mutated file byte-for-byte.
    const filesToCompare = ['pages/home.json', 'stores/prefs.ts'] as const
    for (const rel of filesToCompare) {
      const cliBytes = readFileSync(join(cliRoot, rel), 'utf8')
      const httpBytes = readFileSync(join(httpProjectRoot, rel), 'utf8')
      expect(httpBytes).toBe(cliBytes)
    }
  }, 30_000)

  it('edits className/responsive/states layers, afterNodeId drops, and atomic set-i18n-text with 1-step undo', () => {
    const root = makeTempDir('part-edit-e4-')
    seedProject(root)
    writeProjectFile(
      root,
      'messages/common.ts',
      [
        "import { defineMessages } from '@migaia/part-host'",
        '',
        'export const commonMessages = {',
        '  en: {',
        "    'home.reload': 'Reload'",
        '  },',
        '  zh: {',
        "    'home.reload': '刷新订单'",
        '  }',
        '} as const',
        '',
        "export default defineMessages({ defaultLocale: 'en', catalogs: 'commonMessages' })",
        ''
      ].join('\n')
    )

    // Append child to container, then insert sibling after leaf using `afterNodeId`.
    const addFirst = executeEditCommand(root, 'add-node', {
      page: 'home',
      parentId: 'root',
      node: { id: 'btn-1', part: 'label', props: { text: { $t: 'home.reload' } } }
    })
    expect(addFirst.affectedIds).toEqual(['btn-1'])
    const addAfter = executeEditCommand(root, 'add-node', {
      page: 'home',
      afterNodeId: 'btn-1',
      node: { id: 'btn-2', part: 'label', props: { text: 'Second' } }
    })
    expect(addAfter.affectedIds).toEqual(['btn-2'])

    // Edit className, responsive, and states layers via `set-layer`.
    executeEditCommand(root, 'set-layer', {
      page: 'home',
      nodeId: 'root',
      layer: 'className',
      value: 'flex flex-row gap-6 items-center'
    })
    executeEditCommand(root, 'set-layer', {
      page: 'home',
      nodeId: 'root',
      layer: 'responsive',
      value: { mobile: { layout: { direction: 'column' } } }
    })
    executeEditCommand(root, 'set-layer', {
      page: 'home',
      nodeId: 'btn-1',
      layer: 'states',
      value: { hover: { style: { opacity: '0.5' } } }
    })

    // Update existing `$t` key in place without rewriting `pages/home.json`.
    const pageBeforeI18n = readFileSync(join(root, 'pages/home.json'), 'utf8')
    const updateExisting = executeEditCommand(root, 'set-i18n-text', {
      page: 'home',
      nodeId: 'btn-1',
      target: { kind: 'prop', name: 'text' },
      values: { zh: '刷新列表' }
    })
    expect(updateExisting.messageKey).toBe('home.reload')
    expect(updateExisting.previousValues).toEqual({ zh: '刷新订单' })
    expect(updateExisting.files).toEqual([join(root, 'messages/common.ts')])
    expect(readFileSync(join(root, 'pages/home.json'), 'utf8')).toBe(pageBeforeI18n)
    expect(readFileSync(join(root, 'messages/common.ts'), 'utf8')).toContain('"刷新列表"')
    expect(readFileSync(join(root, 'messages/common.ts'), 'utf8')).toContain('"Reload"')

    // Allocate a new `$t` key for unset `aria.label`, write `messages/common.ts`, and bind `{ $t }`.
    const bindAria = executeEditCommand(root, 'set-i18n-text', {
      page: 'home',
      nodeId: 'btn-1',
      target: { kind: 'aria', name: 'label' },
      values: { zh: '重新加载订单', en: 'Reload orders' }
    })
    expect(bindAria.messageKey).toBe('home.btn-1.aria.label')
    expect(bindAria.previousValues).toEqual({ zh: null, en: null })
    expect(bindAria.previousTarget).toEqual({ exists: false })
    expect(bindAria.files).toHaveLength(2)

    const updatedPage = JSON.parse(readFileSync(join(root, 'pages/home.json'), 'utf8')) as {
      readonly root: {
        readonly className?: string
        readonly responsive?: Record<string, unknown>
        readonly children: readonly {
          readonly id: string
          readonly aria?: Record<string, unknown>
          readonly states?: Record<string, unknown>
        }[]
      }
    }
    expect(updatedPage.root.className).toBe('flex flex-row gap-6 items-center')
    expect(updatedPage.root.responsive).toEqual({ mobile: { layout: { direction: 'column' } } })
    expect(updatedPage.root.children.map((c) => c.id)).toEqual(['btn-1', 'btn-2'])
    expect(updatedPage.root.children[0]?.aria).toEqual({
      label: { $t: 'home.btn-1.aria.label' }
    })

    // Undo `bindAria` atomically in 1 command using `previousValues` and `previousTarget`.
    executeEditCommand(root, 'set-i18n-text', {
      page: 'home',
      nodeId: 'btn-1',
      target: { kind: 'aria', name: 'label' },
      key: bindAria.messageKey,
      unitId: bindAria.messageUnitId,
      values: bindAria.previousValues ?? {},
      restoreTarget: bindAria.previousTarget
    })
    const revertedPage = JSON.parse(readFileSync(join(root, 'pages/home.json'), 'utf8')) as {
      readonly root: { readonly children: readonly { readonly aria?: unknown }[] }
    }
    expect(revertedPage.root.children[0]?.aria).toBeUndefined()
    expect(readFileSync(join(root, 'messages/common.ts'), 'utf8')).not.toContain(
      'home.btn-1.aria.label'
    )
  })
})
