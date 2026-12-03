import { mkdirSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { Readable } from 'node:stream'
import { pathToFileURL } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import type { IGenerateTarget } from '../src/emit/index.ts'
import { HostErrorCode } from '../src/index.ts'
import {
  partCodegen,
  type IPartCodegenController,
  type IViteDevServerLike
} from '../src/vite/index.ts'

/** Repo root used to load the built React target. */
const REPO_ROOT = resolve(import.meta.dirname, '../../..')

/** Temporary workspaces removed after each test. */
const temps: string[] = []

afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** Connect-style middleware signature registered by the plugin. */
type IMiddleware = (req: IncomingMessage, res: ServerResponse, next: () => void) => void

/** Booted dev host double: its workspace, captured middlewares, watcher hooks and ws payloads. */
type IBootedHost = {
  readonly projRoot: string
  readonly middlewares: IMiddleware[]
  readonly emit: (event: string, file: string) => void
  readonly wsPayloads: Record<string, unknown>[]
  readonly controller: IPartCodegenController
}

/** Dynamically loads `reactTarget` from `@migaia/part-plugin-react/dist`. */
async function loadReactTarget(): Promise<IGenerateTarget> {
  const url = pathToFileURL(join(REPO_ROOT, 'packages/part-plugin-react/dist/index.js')).href
  const mod = (await import(url)) as { readonly reactTarget: IGenerateTarget }
  return mod.reactTarget
}

/** Writes one `acme/demo` project with a `box` part and a `home` page under `projectsRoot`. */
function writeDemoProject(projectsRoot: string): string {
  /** Project root of the default project. */
  const projRoot = join(projectsRoot, 'acme', 'demo')
  mkdirSync(join(projRoot, 'parts', 'box'), { recursive: true })
  mkdirSync(join(projRoot, 'pages'), { recursive: true })
  writeFileSync(
    join(projRoot, 'part.project.json'),
    JSON.stringify({ org: 'acme', project: 'demo' })
  )
  writeFileSync(
    join(projRoot, 'parts', 'box', 'index.tsx'),
    `import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'Box', props: { title: 'string' }, events: [] })\nexport function Box(props: { readonly title?: string }) { return <div>{props.title}</div> }\n`
  )
  writeFileSync(
    join(projRoot, 'pages', 'home.json'),
    JSON.stringify({
      id: 'home',
      route: '/',
      root: { id: 'hero', part: 'box', props: { title: 'Before' } }
    })
  )
  return projRoot
}

/** Creates a temporary workspace holding the `acme/demo` project and returns its path. */
function createWorkspace(): string {
  /** Temporary workspace holding one project. */
  const ws = mkdtempSync(join(tmpdir(), 'part-dev-host-projects-'))
  temps.push(ws)
  writeDemoProject(join(ws, 'projects'))
  return ws
}

/**
 * Boots `partCodegen` against a fake dev server and returns the captured hooks. Pass `ws` to boot a
 * second host on a workspace whose generated output already exists.
 */
async function bootHost(ws: string = createWorkspace()): Promise<IBootedHost> {
  /** Directory containing `<org>/<name>` projects. */
  const projectsRoot = join(ws, 'projects')
  /** Root of the only discovered project. */
  const projRoot = join(projectsRoot, 'acme', 'demo')
  /** Controller handed out through `onHostReady`. */
  let controller: IPartCodegenController | undefined
  const [plugin] = partCodegen({
    projectsRoot,
    outDir: join(ws, '.generated'),
    target: await loadReactTarget(),
    defaultProject: 'acme/demo',
    onHostReady: (ready) => {
      controller = ready
    }
  })
  /** Watcher listeners keyed by event name. */
  const listeners = new Map<string, ((file: string) => void)[]>()
  /** Registered dev middlewares. */
  const middlewares: IMiddleware[] = []
  /** Captured HMR payloads. */
  const wsPayloads: Record<string, unknown>[] = []
  /** Minimal Vite dev server double. */
  const server: IViteDevServerLike = {
    config: { logger: { info: () => {}, error: () => {} } },
    moduleGraph: { invalidateAll: () => {} },
    watcher: {
      add: () => {},
      on: (event, fn) => {
        listeners.set(event, [...(listeners.get(event) ?? []), fn])
      }
    },
    middlewares: { use: (fn) => middlewares.push(fn) },
    ws: { send: (payload) => wsPayloads.push(payload as Record<string, unknown>) },
    ssrLoadModule: async (entry) =>
      (await import(pathToFileURL(entry).href)) as Record<string, unknown>,
    transformIndexHtml: async (_u, html) => html
  }
  plugin.config?.({}, { command: 'serve' })
  await plugin.configResolved?.({ command: 'serve' })
  plugin.configureServer?.(server)
  expect(controller).toBeDefined()
  return {
    projRoot,
    middlewares,
    wsPayloads,
    controller: controller!,
    emit: (event, file) => {
      for (const fn of listeners.get(event) ?? []) fn(file)
    }
  }
}

/** Runs the captured middlewares in order starting at `idx`. */
function runMiddlewareAt(
  middlewares: readonly IMiddleware[],
  idx: number,
  req: IncomingMessage,
  res: ServerResponse
): void {
  /** Middleware at `idx`. */
  const mw = middlewares[idx]
  if (mw !== undefined) mw(req, res, () => runMiddlewareAt(middlewares, idx + 1, req, res))
}

/** Sends a JSON POST through the middlewares and resolves with the status and JSON body. */
async function postJson(
  middlewares: readonly IMiddleware[],
  url: string,
  body: Record<string, unknown>
): Promise<{ readonly status: number; readonly body: Record<string, unknown> }> {
  /** Deferred response resolved on `end()`. */
  const deferred = Promise.withResolvers<{
    readonly status: number
    readonly body: Record<string, unknown>
  }>()
  /** Recorded status code. */
  let status = 200
  /** Request stream carrying the JSON body. */
  const req = Object.assign(Readable.from([Buffer.from(JSON.stringify(body))]), {
    url,
    method: 'POST',
    headers: { 'content-type': 'application/json' }
  }) as unknown as IncomingMessage
  /** Minimal response capturing the JSON payload. */
  const res = {
    writableEnded: false,
    setHeader: () => res,
    end: (chunk?: string) => {
      deferred.resolve({
        status,
        body: chunk ? (JSON.parse(String(chunk)) as Record<string, unknown>) : {}
      })
    },
    get statusCode() {
      return status
    },
    set statusCode(code: number) {
      status = code
    }
  } as unknown as ServerResponse
  runMiddlewareAt(middlewares, 0, req, res)
  return await deferred.promise
}

describe('dev host project addressing', () => {
  it('rejects a refresh for an unknown project id instead of refreshing the default project', async () => {
    /** Booted host with only `acme/demo`. */
    const host = await bootHost()
    /** Rejection reason of the refresh. */
    const failure = await host.controller.refreshSlot('acme/missing').then(
      () => undefined,
      (error: unknown) => error
    )
    expect(failure).toBeInstanceOf(Error)
    expect((failure as { code?: string }).code).toBe(HostErrorCode.DEV_PROJECT_NOT_FOUND)
  })

  it('answers an edit naming an unknown project with a coded 404 and leaves every project unchanged', async () => {
    /** Booted host with only `acme/demo`. */
    const host = await bootHost()
    /** Page file of the default project. */
    const homeJson = join(host.projRoot, 'pages', 'home.json')
    /** Page source before the edit. */
    const before = readFileSync(homeJson, 'utf8')
    /** Response of the misaddressed edit. */
    const response = await postJson(host.middlewares, '/__part/edit', {
      project: 'acme/missing',
      command: 'set-prop',
      payload: { page: 'home', nodeId: 'hero', name: 'title', value: 'After' }
    })
    expect(response.status).toBe(404)
    expect(response.body.code).toBe(HostErrorCode.DEV_PROJECT_NOT_FOUND)
    expect(readFileSync(homeJson, 'utf8')).toBe(before)
  })

  it('still edits the default project when no project id is given', async () => {
    /** Booted host with only `acme/demo`. */
    const host = await bootHost()
    /** Response of the unaddressed edit. */
    const response = await postJson(host.middlewares, '/__part/edit', {
      command: 'set-prop',
      payload: { page: 'home', nodeId: 'hero', name: 'title', value: 'After' }
    })
    expect(response.status).toBe(200)
    expect(readFileSync(join(host.projRoot, 'pages', 'home.json'), 'utf8')).toContain('After')
  })
})

describe('dev host full reload when the wiring exports change', () => {
  it('reloads on the first export change when the generated wiring already existed at boot', async () => {
    /** Workspace whose output a first host generated. */
    const ws = createWorkspace()
    /** First host; its initial pass writes `wiring.ts`. */
    const first = await bootHost(ws)
    await first.controller.refreshSlot()
    /** Second host on the same output; its passes find `wiring.ts` unchanged until messages appear. */
    const host = await bootHost(ws)
    await host.controller.refreshSlot()
    mkdirSync(join(host.projRoot, 'messages'), { recursive: true })
    /** Messages unit that adds the `i18n` wiring export. */
    const messagesFile = join(host.projRoot, 'messages', 'common.ts')
    writeFileSync(
      messagesFile,
      `import { defineMessages } from '@migaia/part-host'\nexport const commonMessages = { en: { hello: 'Hello' }, zh: { hello: '你好' } } as const\nexport default defineMessages({ defaultLocale: 'en', catalogs: 'commonMessages' })\n`
    )
    await host.controller.refreshSlot()
    expect(host.wsPayloads.filter((p) => p.type === 'full-reload')).toHaveLength(1)
  })

  it('reloads when the first messages unit is added and again when the last one is removed', async () => {
    /** Booted host whose project starts without messages. */
    const host = await bootHost()
    /** Messages unit added and then removed. */
    const messagesFile = join(host.projRoot, 'messages', 'common.ts')
    mkdirSync(join(host.projRoot, 'messages'), { recursive: true })
    writeFileSync(
      messagesFile,
      `import { defineMessages } from '@migaia/part-host'\nexport const commonMessages = { en: { hello: 'Hello' }, zh: { hello: '你好' } } as const\nexport default defineMessages({ defaultLocale: 'en', catalogs: 'commonMessages' })\n`
    )
    host.emit('add', messagesFile)
    // The slot queue runs this refresh after the one the watcher event queued.
    await host.controller.refreshSlot()
    expect(host.wsPayloads.filter((p) => p.type === 'full-reload')).toHaveLength(1)

    unlinkSync(messagesFile)
    host.emit('unlink', messagesFile)
    await host.controller.refreshSlot()
    expect(host.wsPayloads.filter((p) => p.type === 'full-reload')).toHaveLength(2)
  })
})
