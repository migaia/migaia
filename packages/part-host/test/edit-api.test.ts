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
})
