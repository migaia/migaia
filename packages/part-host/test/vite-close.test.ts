/**
 * Closing the Vite dev server ends the codegen plugin's work: a regeneration the file watcher
 * queued finishes before `closeBundle` resolves, and watcher events after that write nothing.
 * Before, a queued regeneration kept writing into the project after the server closed, so removing
 * the project directory right after close could fail with `ENOTEMPTY`.
 */
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import type { IGenerateTarget } from '../src/emit/index.ts'
import { partCodegen } from '../src/vite/index.ts'

/** Repo root, to load the built React target. */
const REPO_ROOT = resolve(import.meta.dirname, '../../..')

/** Temporary directories removed after each test. */
const temps: string[] = []

afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** Loads `reactTarget` from the built `@migaia/part-plugin-react`. */
async function loadReactTarget(): Promise<IGenerateTarget> {
  /** Built entry URL. */
  const url = pathToFileURL(join(REPO_ROOT, 'packages/part-plugin-react/dist/index.js')).href
  return ((await import(url)) as { readonly reactTarget: IGenerateTarget }).reactTarget
}

/** Page metadata with `title` as the single node's prop. */
function pageJson(title: string): string {
  return JSON.stringify({
    id: 'home',
    route: '/',
    root: { id: 'box', part: 'box', props: { title } }
  })
}

/** Writes a one-page project and returns its roots. */
function createProject(): {
  readonly projectsRoot: string
  readonly page: string
  readonly ws: string
} {
  /** Workspace temp root. */
  const ws = mkdtempSync(join(tmpdir(), 'tianshu-vite-close-'))
  temps.push(ws)
  /** Project root. */
  const root = join(ws, 'projects', 'acme', 'demo')
  mkdirSync(join(root, 'pages'), { recursive: true })
  mkdirSync(join(root, 'parts', 'box'), { recursive: true })
  writeFileSync(
    join(root, 'parts', 'box', 'index.tsx'),
    [
      `import { definePart } from '@migaia/part-host'`,
      `export default definePart({ component: 'Box', props: { title: 'string' } })`,
      `export function Box(props: { readonly title?: string }) {`,
      `  return <div>{props.title}</div>`,
      `}`,
      ''
    ].join('\n')
  )
  writeFileSync(join(root, 'part.project.json'), JSON.stringify({ org: 'acme', project: 'demo' }))
  /** Page metadata file. */
  const page = join(root, 'pages', 'home.json')
  writeFileSync(page, pageJson('Home'))
  return { projectsRoot: join(ws, 'projects'), page, ws }
}

/** Every file under `dir` with its contents, so two calls show whether anything was written. */
function snapshot(dir: string): Record<string, string> {
  /** Files keyed by path relative to `dir`. */
  const out: Record<string, string> = {}
  for (const entry of readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue
    /** Absolute file path. */
    const path = join(entry.parentPath, entry.name)
    out[path.slice(dir.length)] = readFileSync(path, 'utf8')
  }
  return out
}

/** Dev server stand-in whose watcher listeners the test fires itself. */
class FakeDevServer {
  /** Watcher listeners by event name. */
  readonly listeners = new Map<string, (file: string) => void>()
  readonly config = { logger: { info: () => undefined, error: () => undefined } }
  readonly moduleGraph = {
    invalidateAll: () => undefined,
    getModulesByFile: (file: string) => [{ file }],
    invalidateModule: () => undefined
  }
  readonly watcher = {
    add: () => undefined,
    on: (event: string, listener: (file: string) => void) => this.listeners.set(event, listener)
  }
  readonly middlewares = { use: () => undefined }
  readonly ws = { send: () => undefined }

  /** Loads a project plugin entry. */
  async ssrLoadModule(): Promise<Record<string, unknown>> {
    return { default: { name: 'hook' } }
  }

  /** Hot reload is not observed here. */
  async reloadModule(): Promise<void> {}

  /** Not used by a refresh. */
  async transformIndexHtml(_url: string, html: string): Promise<string> {
    return html
  }
}

describe('codegen plugin close', () => {
  it('writes nothing after closeBundle resolves, even with a watcher refresh queued', async () => {
    const { projectsRoot, page, ws } = createProject()
    const [plugin] = partCodegen({
      projectsRoot,
      outDir: join(ws, '.generated'),
      target: await loadReactTarget(),
      defaultProject: 'acme/demo'
    })
    await plugin!.configResolved!({ command: 'serve' })
    const server = new FakeDevServer()
    plugin!.configureServer!(server as never)

    writeFileSync(page, pageJson('Edited'))
    server.listeners.get('change')!(page)
    await (plugin as { closeBundle?: () => Promise<void> }).closeBundle?.()
    const closed = snapshot(ws)

    writeFileSync(page, pageJson('After close'))
    server.listeners.get('change')!(page)
    await new Promise((done) => setTimeout(done, 500))
    const later = snapshot(ws)
    later[page.slice(ws.length)] = closed[page.slice(ws.length)]!
    expect(later).toEqual(closed)
  })
})
