import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { buildGraph, checkProject, scanProject } from '@migaia/part-host'
import { main } from '../src/cli.ts'
import { hashBytesHex } from '../src/sync/index.ts'

/** Temp directories cleaned up after each test. */
const tempDirs: string[] = []
/** Active HTTP stub servers closed after each test. */
const activeServers: CatalogHttpStub[] = []

afterEach(async () => {
  for (const srv of activeServers.splice(0)) await srv.close()
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** Creates a temp directory tracked for cleanup. */
function makeDir(prefix: string): string {
  /** Created temp directory path. */
  const dir = mkdtempSync(join(tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

/** Reads the entire UTF-8 body from an incoming HTTP request. */
async function readRequestBody(req: IncomingMessage): Promise<string> {
  /** Accumulated chunks. */
  const chunks: Buffer[] = []
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : (chunk as Buffer))
  }
  return Buffer.concat(chunks).toString('utf8')
}

/** Minimal real HTTP catalog stub implementing tree sync and environment endpoints. */
class CatalogHttpStub {
  /** Underlying Node HTTP server. */
  readonly #server: Server
  /** Current server revision. */
  rev = 0
  /** Stored project files keyed by relative path. */
  readonly files = new Map<string, Uint8Array>()
  /** Stored blobs keyed by SHA-256 hex digest. */
  readonly #blobs = new Map<string, Uint8Array>()
  /** Per-environment build history stack. */
  readonly envStacks = new Map<
    string,
    { readonly buildId: string; readonly artifactHash: string }[]
  >()

  /** Constructs the HTTP server dispatching to `#handleRequest`. */
  constructor() {
    this.#server = createServer((req, res) => {
      void this.#handleRequest(req, res)
    })
  }

  /** Starts listening on an ephemeral loopback port and returns the base URL. */
  async start(): Promise<string> {
    await new Promise<void>((resolve) => {
      this.#server.listen(0, '127.0.0.1', resolve)
    })
    /** Assigned TCP socket address. */
    const addr = this.#server.address()
    if (addr === null || typeof addr === 'string') {
      throw new Error('Failed to bind ephemeral HTTP port')
    }
    activeServers.push(this)
    return `http://127.0.0.1:${addr.port}`
  }

  /** Closes the HTTP server cleanly. */
  async close(): Promise<void> {
    await new Promise<void>((resolve) => {
      this.#server.close(() => resolve())
    })
  }

  /** Dispatches catalog tree and environment HTTP routes. */
  async #handleRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
    /** Request URL pathname without query string. */
    const urlPath = (req.url ?? '/').split('?')[0]
    /** HTTP method. */
    const method = req.method ?? 'GET'

    if (method === 'GET' && urlPath.endsWith('/tree')) {
      const payload = {
        rev: this.rev,
        files: [...this.files.entries()].map(([path, bytes]) => ({
          path,
          hash: hashBytesHex(bytes),
          size: bytes.byteLength
        })),
        deleted: []
      }
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify(payload))
      return
    }

    if (method === 'GET' && urlPath.includes('/tree/blobs/')) {
      const hash = decodeURIComponent(urlPath.slice(urlPath.lastIndexOf('/') + 1))
      const bytes = this.#blobs.get(hash)
      if (!bytes) {
        res.writeHead(404)
        res.end()
        return
      }
      res.writeHead(200, { 'content-type': 'application/octet-stream' })
      res.end(bytes)
      return
    }

    if (method === 'PUT' && urlPath.endsWith('/tree')) {
      const body = JSON.parse(await readRequestBody(req)) as {
        base: number
        changes: { path: string; hash: string; bytesBase64: string }[]
        deletes: string[]
      }
      if (body.base !== this.rev) {
        res.writeHead(409, { 'content-type': 'application/json' })
        res.end(
          JSON.stringify({ currentRev: this.rev, conflicts: body.changes.map((c) => c.path) })
        )
        return
      }
      for (const change of body.changes) {
        const bytes = new Uint8Array(Buffer.from(change.bytesBase64, 'base64'))
        this.#blobs.set(change.hash, bytes)
        this.files.set(change.path, bytes)
      }
      for (const del of body.deletes) this.files.delete(del)
      this.rev += 1
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(
        JSON.stringify({
          rev: this.rev,
          changed: body.changes.map((c) => c.path),
          deleted: body.deletes
        })
      )
      return
    }

    if (method === 'PUT' && urlPath.includes('/env/')) {
      const env = decodeURIComponent(urlPath.slice(urlPath.lastIndexOf('/env/') + 5))
      const body = JSON.parse(await readRequestBody(req)) as { rev: number }
      const entry = { buildId: `b-${env}-${body.rev}`, artifactHash: `sha-${body.rev}` }
      const stack = this.envStacks.get(env) ?? []
      stack.push(entry)
      this.envStacks.set(env, stack)
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify(entry))
      return
    }

    if (method === 'POST' && urlPath.endsWith('/promote')) {
      const prefix = urlPath.slice(0, urlPath.length - '/promote'.length)
      const toEnv = decodeURIComponent(prefix.slice(prefix.lastIndexOf('/env/') + 5))
      const body = JSON.parse(await readRequestBody(req)) as { from: string }
      const source = this.envStacks.get(body.from)?.at(-1)
      if (!source) {
        res.writeHead(404)
        res.end()
        return
      }
      const stack = this.envStacks.get(toEnv) ?? []
      stack.push(source)
      this.envStacks.set(toEnv, stack)
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify(source))
      return
    }

    if (method === 'POST' && urlPath.endsWith('/rollback')) {
      const prefix = urlPath.slice(0, urlPath.length - '/rollback'.length)
      const env = decodeURIComponent(prefix.slice(prefix.lastIndexOf('/env/') + 5))
      const stack = this.envStacks.get(env) ?? []
      if (stack.length < 2) {
        res.writeHead(409)
        res.end()
        return
      }
      stack.pop()
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify(stack.at(-1)))
      return
    }

    res.writeHead(404)
    res.end()
  }
}

/**
 * Creates a complete sample project exercising stores, contexts, resources, effects, parts, and
 * pages.
 */
function makeRichProject(): string {
  /** Temporary project root. */
  const root = makeDir('partom-commands-')
  mkdirSync(join(root, 'stores'), { recursive: true })
  mkdirSync(join(root, 'contexts'), { recursive: true })
  mkdirSync(join(root, 'resources'), { recursive: true })
  mkdirSync(join(root, 'effects'), { recursive: true })
  mkdirSync(join(root, 'parts', 'box'), { recursive: true })
  mkdirSync(join(root, 'pages'), { recursive: true })

  writeFileSync(
    join(root, 'part.project.json'),
    JSON.stringify({ org: 'acme', project: 'cmd-demo' }, null, 2)
  )
  writeFileSync(
    join(root, 'stores', 'counter.ts'),
    "import { defineStore } from '@migaia/part-host'\nexport const initial = { count: 0 }\nexport default defineStore({ initial: 'initial' })\n"
  )
  writeFileSync(
    join(root, 'contexts', 'theme.ts'),
    "import { defineContext } from '@migaia/part-host'\nexport default defineContext({ fields: { count: { store: 'counter', select: 'count' } } })\n"
  )
  writeFileSync(
    join(root, 'resources', 'orders.ts'),
    "import { defineResource } from '@migaia/part-host'\nexport async function list() { return [] }\nexport default defineResource({ operations: { list: 'list' }, reads: ['list'] })\n"
  )
  writeFileSync(
    join(root, 'effects', 'bump.ts'),
    "import { defineEffect } from '@migaia/part-host'\nexport function run() {}\nexport default defineEffect({ run: 'run', reads: ['counter'], writes: ['counter'], resources: ['orders'], features: ['toast'] })\n"
  )
  writeFileSync(
    join(root, 'parts', 'box', 'index.tsx'),
    "import { definePart } from '@migaia/part-host'\nexport function Box(props: { title?: string; onClick?: () => void; children?: unknown }) { return props.children ?? null }\nexport default definePart({ component: 'Box', props: { title: 'string' }, events: ['click'], container: true })\n"
  )
  writeFileSync(
    join(root, 'pages', 'home.json'),
    JSON.stringify(
      {
        id: 'home',
        route: '/',
        root: {
          id: 'root-box',
          part: 'box',
          bind: { title: { store: 'counter', select: 'count' } },
          on: { click: { steps: [{ effect: 'bump' }] } }
        }
      },
      null,
      2
    )
  )
  return root
}

describe('partom CLI command suite (pull, push, doctor, graph, types, import, extract, dev, build, edit, publish, promote, rollback)', () => {
  it('runs doctor, graph queries, types, dev, build, and edit commands cleanly', async () => {
    /** Temporary project root. */
    const root = makeRichProject()
    /** Dev codegen directory. */
    const devOut = join(root, '.generated-dev')
    /** Prod codegen directory. */
    const prodOut = join(root, '.generated-prod')
    /** Generated project `.d.ts` output path. */
    const typesOut = join(root, '.generated-types', 'project.d.ts')

    // doctor
    expect(await main(['doctor', '--project', root])).toBe(0)

    // graph queries across store, event, context, feature, resource, overview
    expect(await main(['graph', 'store', 'counter', '--project', root])).toBe(0)
    expect(await main(['graph', 'event', 'home', 'root-box', 'click', '--project', root])).toBe(0)
    expect(await main(['graph', 'context', 'theme', '--project', root])).toBe(0)
    expect(await main(['graph', 'feature', 'toast', '--project', root])).toBe(0)
    expect(await main(['graph', 'resource', 'orders', '--project', root])).toBe(0)
    expect(await main(['graph', 'overview', '--project', root])).toBe(0)

    // types
    expect(await main(['types', '--project', root, '--out', typesOut])).toBe(0)
    /** Emitted declaration file text. */
    const dtsText = readFileSync(typesOut, 'utf8')
    expect(dtsText).toContain('IProjectStoreId')
    expect(dtsText).toContain('"counter"')
    expect(dtsText).toContain('IProjectEffectContextMap')

    // dev vs build (prod emits a real static app bundle with zero dev markers or metadata)
    expect(await main(['dev', '--project', root, '--out', devOut])).toBe(0)
    expect(await main(['build', '--project', root, '--out', prodOut])).toBe(0)
    /** Generated dev page TSX. */
    const devPage = readFileSync(join(devOut, 'pages', 'home.tsx'), 'utf8')
    expect(devPage).toContain('data-node="root-box"')
    expect(devPage).toContain('devRecord')
    /** Built static prod `index.html` and hashed JS asset. */
    const prodHtml = readFileSync(join(prodOut, 'index.html'), 'utf8')
    expect(prodHtml).toContain('<div id="root">')
    const jsMatch = /src="(?:\.\/)?(assets\/[^"]+\.js)"/.exec(prodHtml)
    expect(jsMatch?.[1]).toBeDefined()
    const prodJs = readFileSync(join(prodOut, jsMatch![1]!), 'utf8')
    expect(prodJs).not.toContain('data-node=')
    expect(prodJs).not.toContain('devRecord')
    expect(prodJs).not.toContain('definePart(')

    // edit
    expect(
      await main([
        'edit',
        'add-node',
        JSON.stringify({
          page: 'home',
          parentId: 'root-box',
          node: { id: 'child-1', part: 'box' }
        }),
        '--project',
        root
      ])
    ).toBe(0)
    /** Updated page JSON containing `child-1`. */
    const edited = JSON.parse(readFileSync(join(root, 'pages', 'home.json'), 'utf8')) as {
      root: { children?: readonly { readonly id: string }[] }
    }
    expect(edited.root.children?.map((c) => c.id)).toEqual(['child-1'])
  })

  it('produces contract-valid units from both `partom import` and `partom extract`', async () => {
    /** Temporary project root receiving imported APIs and extracted parts. */
    const root = makeRichProject()

    // 1. `partom import <openapi.json> --out <dir>`
    /** Minimal valid OpenAPI 3.0 spec file. */
    const specPath = join(root, 'petstore.openapi.json')
    writeFileSync(
      specPath,
      JSON.stringify(
        {
          openapi: '3.0.3',
          info: { title: 'Orders API', version: '1.0.0' },
          paths: {
            '/orders': {
              get: {
                tags: ['orders'],
                operationId: 'listOrders',
                responses: { '200': { description: 'OK' } }
              }
            }
          },
          components: {
            schemas: {
              OrderItem: {
                type: 'object',
                required: ['id'],
                properties: {
                  id: { type: 'string' },
                  total: { type: 'number' }
                }
              }
            }
          }
        },
        null,
        2
      )
    )
    /** Output directory for imported OpenAPI artifacts. */
    const importOut = join(root, 'imported')
    expect(await main(['import', specPath, '--out', importOut])).toBe(0)
    expect(existsSync(join(importOut, 'resources', 'orders.http-api.json'))).toBe(true)
    expect(existsSync(join(importOut, 'models', 'order-item.json'))).toBe(true)

    // 2. `partom extract <component.tsx> <parts/dir>`
    /** Raw React component source file to extract. */
    const rawComp = join(root, 'promo-badge.tsx')
    writeFileSync(
      rawComp,
      [
        'export type IPromoBadgeProps = {',
        '  readonly label: string',
        "  readonly tone?: 'info' | 'warning'",
        '  readonly onDismiss?: () => void',
        '}',
        'export function PromoBadge(_props: IPromoBadgeProps) { return null }',
        ''
      ].join('\n')
    )
    /** Destination part directory under the project's `parts/` folder. */
    const extractedDir = join(root, 'parts', 'promo-badge')
    expect(await main(['extract', rawComp, extractedDir])).toBe(0)
    expect(existsSync(join(extractedDir, 'index.tsx'))).toBe(true)

    // Both imported and extracted units pass `scanProject` + `buildGraph` + `checkProject`.
    /** Scanned project including the extracted part. */
    const project = await scanProject(root)
    const graph = buildGraph(project)
    expect(project.units.has('part:promo-badge')).toBe(true)
    expect(graph.problems).toEqual([])
    expect(checkProject(project).filter((f) => f.level === 'error')).toEqual([])
  })

  it('executes pull, push, publish, promote, and rollback over HTTP against catalog service', async () => {
    /** Local HTTP catalog stub server. */
    const stub = new CatalogHttpStub()
    /** Ephemeral loopback base URL. */
    const serviceUrl = await stub.start()
    /** Local project checkout directory. */
    const root = makeRichProject()

    // push v1 -> publish dev -> promote dev prod
    expect(await main(['push', '--project', root, '--service', serviceUrl])).toBe(0)
    expect(stub.rev).toBe(1)
    expect(await main(['publish', 'dev', '--project', root, '--service', serviceUrl])).toBe(0)
    expect(await main(['promote', 'dev', 'prod', '--project', root, '--service', serviceUrl])).toBe(
      0
    )

    // edit + push v2 -> publish dev -> promote dev prod -> rollback prod restores v1
    writeFileSync(
      join(root, 'pages', 'home.json'),
      JSON.stringify(
        {
          id: 'home',
          route: '/',
          title: 'Updated Home',
          root: {
            id: 'root-box',
            part: 'box',
            bind: { title: { store: 'counter', select: 'count' } },
            on: { click: { steps: [{ effect: 'bump' }] } }
          }
        },
        null,
        2
      )
    )
    expect(await main(['push', '--project', root, '--service', serviceUrl])).toBe(0)
    expect(stub.rev).toBe(2)
    expect(await main(['publish', 'dev', '--project', root, '--service', serviceUrl])).toBe(0)
    expect(await main(['promote', 'dev', 'prod', '--project', root, '--service', serviceUrl])).toBe(
      0
    )
    expect(stub.envStacks.get('prod')?.at(-1)?.artifactHash).toBe('sha-2')

    expect(await main(['rollback', 'prod', '--project', root, '--service', serviceUrl])).toBe(0)
    expect(stub.envStacks.get('prod')?.at(-1)?.artifactHash).toBe('sha-1')

    // Fresh checkout pulls the pushed files cleanly via `partom pull`.
    /** Second clean checkout directory. */
    const peer = makeDir('partom-peer-')
    writeFileSync(
      join(peer, 'part.project.json'),
      JSON.stringify({ org: 'acme', project: 'cmd-demo' }, null, 2)
    )
    expect(await main(['pull', '--project', peer, '--service', serviceUrl])).toBe(0)
    /** Pulled page JSON verifying title synchronized from remote. */
    const pulledHome = JSON.parse(readFileSync(join(peer, 'pages', 'home.json'), 'utf8')) as {
      title?: string
    }
    expect(pulledHome.title).toBe('Updated Home')
  })
})
