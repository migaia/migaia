/**
 * A folder under the projects root becomes a project only once it holds `part.project.json`. While
 * a new project is still being written, the watcher can report its first file before the manifest
 * exists: discovery must skip the folder, and the change must not regenerate any existing project.
 */
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { discoverProjects } from '../src/scan-plugins.ts'
import { partCodegen } from '../src/vite/index.ts'
import type { IGenerateTarget } from '../src/emit/index.ts'

/** Temporary directories removed after each test. */
const temps: string[] = []

afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** Target that writes one file naming the project, so a regeneration is visible on disk. */
const target: IGenerateTarget = {
  name: 'probe',
  emit: (project: { readonly root: string }) => ({
    files: [{ path: 'probe.txt', contents: project.root }]
  })
} as unknown as IGenerateTarget

/** Projects root with one finished project and one folder still missing its manifest. */
function createRoots(): { readonly projectsRoot: string; readonly ws: string } {
  /** Workspace temp root. */
  const ws = mkdtempSync(join(tmpdir(), 'tianshu-draft-'))
  temps.push(ws)
  /** Projects root. */
  const projectsRoot = join(ws, 'projects')
  mkdirSync(join(projectsRoot, 'acme', 'demo', 'pages'), { recursive: true })
  writeFileSync(
    join(projectsRoot, 'acme', 'demo', 'part.project.json'),
    JSON.stringify({ org: 'acme', project: 'demo' })
  )
  mkdirSync(join(projectsRoot, 'acme', 'draft', 'pages'), { recursive: true })
  return { projectsRoot, ws }
}

/** Every file under `dir` with its contents. */
function snapshot(dir: string): Record<string, string> {
  /** Files keyed by absolute path. */
  const out: Record<string, string> = {}
  for (const entry of readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (entry.isFile()) {
      /** Absolute file path. */
      const path = join(entry.parentPath, entry.name)
      out[path] = readFileSync(path, 'utf8')
    }
  }
  return out
}

describe('project folder without a manifest', () => {
  it('is not discovered as a project', () => {
    const { projectsRoot, ws } = createRoots()
    expect(discoverProjects(projectsRoot, join(ws, 'out')).map((p) => p.root)).toEqual([
      join(projectsRoot, 'acme', 'demo')
    ])
  })

  it('regenerates nothing when the watcher reports a file in it', async () => {
    const { projectsRoot, ws } = createRoots()
    const [plugin] = partCodegen({
      projectsRoot,
      outDir: join(ws, '.generated'),
      target,
      defaultProject: 'acme/demo'
    })
    await plugin!.configResolved!({ command: 'serve' })
    /** Watcher listeners registered by the plugin. */
    const listeners = new Map<string, (file: string) => void>()
    plugin!.configureServer!({
      config: { logger: { info: () => undefined, error: () => undefined } },
      moduleGraph: { invalidateAll: () => undefined, getModulesByFile: () => undefined },
      watcher: {
        add: () => undefined,
        on: (event: string, listener: (file: string) => void) => listeners.set(event, listener)
      },
      middlewares: { use: () => undefined },
      ws: { send: () => undefined }
    } as never)
    const before = snapshot(ws)

    /** First file of the unfinished project. */
    const draftPage = join(projectsRoot, 'acme', 'draft', 'pages', 'home.json')
    writeFileSync(draftPage, '{}')
    listeners.get('add')!(draftPage)
    await (plugin as { closeBundle?: () => Promise<void> }).closeBundle?.()

    const after = snapshot(ws)
    delete after[draftPage]
    expect(after).toEqual(before)
  })
})
