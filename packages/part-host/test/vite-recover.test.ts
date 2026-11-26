import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import type { IGenerateTarget } from '../src/emit/index.ts'
import { partCodegen, type IViteDevServerLike } from '../src/vite/index.ts'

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

/** Runs a list of Connect-style middlewares in order starting at `idx`. */
function runMiddlewareAt(
  middlewares: readonly ((req: IncomingMessage, res: ServerResponse, next: () => void) => void)[],
  idx: number,
  req: IncomingMessage,
  res: ServerResponse
): void {
  /** Next middleware handler at `idx`. */
  const mw = middlewares[idx]
  if (mw !== undefined) mw(req, res, () => runMiddlewareAt(middlewares, idx + 1, req, res))
}

/** Captures a JSON response written by a Connect-style middleware handler. */
async function queryDevMiddleware(
  middlewares: readonly ((req: IncomingMessage, res: ServerResponse, next: () => void) => void)[],
  url: string
): Promise<{ readonly status: number; readonly body: Record<string, unknown> }> {
  /** Deferred promise resolved once the response `end()` fires. */
  const deferred = Promise.withResolvers<{
    readonly status: number
    readonly body: Record<string, unknown>
  }>()
  /** Recorded HTTP status code. */
  let status = 200
  /** Tracks whether the response stream ended. */
  let ended = false
  /** Minimal IncomingMessage stub. */
  const req = { url, method: 'GET' } as IncomingMessage
  /** Minimal ServerResponse stub capturing the JSON payload. */
  const res = {
    get writableEnded() {
      return ended
    },
    setHeader: () => res,
    end: (chunk?: string) => {
      ended = true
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

describe('dev error overlay retention and automatic recovery', () => {
  it('keeps last working generated page on invalid metadata, reports overlay error, and recovers when fixed', async () => {
    /** Temporary workspace holding one project. */
    const ws = mkdtempSync(join(tmpdir(), 'tianshu-recover-'))
    temps.push(ws)
    const projectsRoot = join(ws, 'projects')
    const projRoot = join(projectsRoot, 'acme', 'demo')
    const outDir = join(ws, '.generated')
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
    /** Path to `home.json` modified during the test. */
    const homeJson = join(projRoot, 'pages', 'home.json')
    writeFileSync(
      homeJson,
      JSON.stringify({
        id: 'home',
        route: '/',
        root: { id: 'hero', part: 'box', props: { title: 'Healthy Output' } }
      })
    )

    const reactTarget = await loadReactTarget()
    const [plugin] = partCodegen({ projectsRoot, outDir, target: reactTarget })

    /** Watcher event listeners keyed by event name. */
    const listeners = new Map<string, ((file: string) => void)[]>()
    /** Registered dev middlewares. */
    const middlewares: ((req: IncomingMessage, res: ServerResponse, next: () => void) => void)[] =
      []
    /** Captured Vite WebSocket overlay/reload payloads. */
    const wsPayloads: Record<string, unknown>[] = []
    /** Minimal Vite dev server double exposing watcher, middlewares, and ws.send. */
    const server: IViteDevServerLike = {
      config: { logger: { info: () => {}, error: () => {} } },
      moduleGraph: { invalidateAll: () => {} },
      watcher: {
        add: () => {},
        on: (event, fn) => {
          const list = listeners.get(event) ?? []
          list.push(fn)
          listeners.set(event, list)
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

    /** Generated page file path. */
    const generatedPage = join(outDir, 'acme', 'demo', 'pages', 'home.tsx')
    /** Last known good generated TSX text. */
    const healthySnapshot = readFileSync(generatedPage, 'utf8')
    expect(healthySnapshot).toContain('Healthy Output')

    // Write broken metadata referencing an unknown part -> overlay error sent, previous page kept.
    writeFileSync(
      homeJson,
      JSON.stringify({
        id: 'home',
        route: '/',
        root: { id: 'hero', part: 'non-existent-part', props: { title: 'Broken' } }
      })
    )
    for (const fn of listeners.get('change') ?? []) fn(homeJson)
    await new Promise((r) => setTimeout(r, 100))

    expect(readFileSync(generatedPage, 'utf8')).toBe(healthySnapshot)
    expect(wsPayloads.some((p) => p.type === 'error')).toBe(true)
    const errPayload = wsPayloads.find((p) => p.type === 'error') as {
      readonly err?: { readonly message?: string }
    }
    expect(errPayload.err?.message).toContain('non-existent-part')

    const brokenState = await queryDevMiddleware(middlewares, '/__part/state')
    expect(brokenState.status).toBe(200)
    expect(String(brokenState.body.error ?? '')).toContain('non-existent-part')

    // Fix the metadata -> dev server automatically recovers and updates generated output.
    writeFileSync(
      homeJson,
      JSON.stringify({
        id: 'home',
        route: '/',
        root: { id: 'hero', part: 'box', props: { title: 'Recovered Output' } }
      })
    )
    for (const fn of listeners.get('change') ?? []) fn(homeJson)
    await new Promise((r) => setTimeout(r, 100))

    expect(readFileSync(generatedPage, 'utf8')).toContain('Recovered Output')
    expect(wsPayloads.some((p) => p.type === 'full-reload')).toBe(true)
    const recoveredState = await queryDevMiddleware(middlewares, '/__part/state')
    expect(recoveredState.body.error).toBeUndefined()
  })
})
