/**
 * Project path aliases reach every build path: the production `vite build`, the dev server, and
 * `ejectProject`, whose output carries the aliases rebased to its `src/` layout in `tsconfig.json`
 * and `vite.config.ts` and keeps the files reached through them.
 */
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import type { IGenerateTarget } from '../src/emit/index.ts'
import { buildProdStaticApp, ejectProject } from '../src/index.ts'
import { startProjectViteDevServer, type IRunningProjectViteDevServer } from '../src/vite/index.ts'

/** Workspace root (three levels above this file). */
const REPO_ROOT = resolve(import.meta.dirname, '../../..')

/** React generation target, loaded from the built plugin. */
let reactTarget: IGenerateTarget

beforeAll(async () => {
  /** Built plugin module. */
  const mod = (await import(
    pathToFileURL(join(REPO_ROOT, 'packages/part-plugin-react/dist/index.js')).href
  )) as { readonly reactTarget: IGenerateTarget }
  reactTarget = mod.reactTarget
})

/** Temporary directories removed after each test. */
const temps: string[] = []

/** Dev servers closed after each test. */
const servers: IRunningProjectViteDevServer[] = []

afterEach(async () => {
  for (const server of servers.splice(0)) await server.close().catch(() => undefined)
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** Fresh temporary directory. */
function tempDir(prefix: string): string {
  /** Created directory. */
  const dir = mkdtempSync(join(tmpdir(), prefix))
  temps.push(dir)
  return dir
}

/** Writes `files` (relative path to text) under `root`. */
function putAll(root: string, files: Readonly<Record<string, string>>): void {
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true })
    writeFileSync(join(root, rel), text, 'utf8')
  }
}

/** Marker text the aliased helper exports; found in the bundle only when the alias resolved. */
const MARKER = 'ALIAS_MARKER_OK'

/** Project files: a part rendering a helper value imported through `@/*`. */
function aliasedProjectFiles(project: string): Record<string, string> {
  return {
    'part.project.json': JSON.stringify({ org: 'acme', project }),
    'tsconfig.json': JSON.stringify({ compilerOptions: { paths: { '@/*': ['./*'] } } }),
    'helpers/label.ts': `import { defineHelper } from '@migaia/part-host'\nexport default defineHelper({})\nexport const LABEL = '${MARKER}'\n`,
    'parts/banner/index.tsx': [
      `import { definePart } from '@migaia/part-host'`,
      `import { LABEL } from '@/helpers/label.ts'`,
      `export default definePart({ component: 'Banner', props: {}, events: [] })`,
      `export function Banner() {`,
      `  return <div className="p-4">{LABEL}</div>`,
      `}`,
      ''
    ].join('\n'),
    'pages/home.json': JSON.stringify({
      id: 'home',
      route: '/',
      root: { id: 'home-banner', part: 'banner' }
    })
  }
}

describe('production build with aliases', () => {
  it('bundles a module imported through a tsconfig alias', async () => {
    /** Project root. */
    const projectDir = tempDir('tianshu-alias-prod-')
    putAll(projectDir, aliasedProjectFiles('aliased'))
    /** Build output. */
    const outDir = tempDir('tianshu-alias-prod-out-')
    /** Build result. */
    const result = await buildProdStaticApp({ projectDir, outDir })
    /** Bundled scripts. */
    const js = result.files
      .filter((file) => file.path.startsWith('assets/') && file.path.endsWith('.js'))
      .map((file) => new TextDecoder().decode(file.content))
      .join('\n')
    expect(js).toContain(MARKER)
  }, 60_000)
})

describe('dev server with aliases', () => {
  it('serves a part whose import goes through a tsconfig alias', async () => {
    /** Workspace temp root. */
    const ws = tempDir('tianshu-alias-dev-')
    /** Project folder under the multi-project root. */
    const projRoot = join(ws, 'projects', 'acme', 'aliased')
    putAll(projRoot, aliasedProjectFiles('aliased'))
    writeFileSync(join(ws, 'index.html'), '<!doctype html><html><body></body></html>\n')
    /** Dev server. */
    const server = await startProjectViteDevServer({
      projectsRoot: join(ws, 'projects'),
      outDir: join(ws, '.generated'),
      viteRoot: ws,
      target: reactTarget,
      defaultProject: 'acme/aliased',
      projectDir: projRoot,
      fsAllow: [ws, realpathSync(ws), REPO_ROOT],
      devtoolsNoop: true
    })
    servers.push(server)
    await server.refresh()
    expect(server.getSlotState()?.lastError).toBeUndefined()
    /** Part module as the browser requests it. */
    const response = await fetch(`${server.origin}/projects/acme/aliased/parts/banner/index.tsx`)
    /** Transformed module text. */
    const text = await response.text()
    expect(response.status, text).toBe(200)
    expect(text).toContain('/projects/acme/aliased/helpers/label.ts')
    expect(text).not.toContain('@/helpers/label.ts')
  }, 60_000)
})

describe('ejectProject with aliases', () => {
  it('keeps aliased files and writes rebased tsconfig paths and a matching Vite alias', async () => {
    /** Project root. */
    const root = tempDir('tianshu-alias-eject-src-')
    // The store binding makes the generated app import the runtime, whose folder is where the
    // eject finds the installed React version.
    putAll(root, {
      ...aliasedProjectFiles('board'),
      'stores/counter.ts': `import { defineStore } from '@migaia/part-host'\nexport default defineStore({ initial: 'initial' })\nexport const initial = { heading: 'Hello' }\n`,
      'parts/banner/index.tsx': [
        `import { definePart } from '@migaia/part-host'`,
        `import { LABEL } from '@/helpers/label.ts'`,
        `export default definePart({ component: 'Banner', props: { heading: 'string' }, events: [] })`,
        `export function Banner(props: { readonly heading?: string }) {`,
        `  return <div className="p-4">{LABEL}{props.heading}</div>`,
        `}`,
        ''
      ].join('\n'),
      'pages/home.json': JSON.stringify({
        id: 'home',
        route: '/',
        root: {
          id: 'home-banner',
          part: 'banner',
          bind: { heading: { store: 'counter', select: 'heading' } }
        }
      })
    })
    /** Output folder. */
    const out = join(tempDir('tianshu-alias-eject-out-'), 'app')
    await ejectProject({ projectDir: root, outDir: out, target: reactTarget })
    expect(readdirSync(join(out, 'src/helpers'))).toEqual(['label.ts'])
    /** Ejected tsconfig. */
    const ts = JSON.parse(readFileSync(join(out, 'tsconfig.json'), 'utf8')) as {
      readonly compilerOptions: { readonly paths?: Readonly<Record<string, readonly string[]>> }
    }
    expect(ts.compilerOptions.paths).toEqual({ '@/*': ['./src/*'] })
    /** Ejected Vite config. */
    const vite = readFileSync(join(out, 'vite.config.ts'), 'utf8')
    expect(vite).toContain('alias')
    expect(vite).toContain(String.raw`/^@\/(.*)$/`)
    expect(vite).toContain('src/$1')
  }, 60_000)
})
