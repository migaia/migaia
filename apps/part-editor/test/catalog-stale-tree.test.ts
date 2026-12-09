/**
 * A tree read the catalog answered before a page write landed must not roll the editor workspace
 * back when its answer arrives after that write.
 */
import { createHash } from 'node:crypto'
import { afterEach, describe, expect, it } from 'vitest'
import { EditorServer } from '../src/server.ts'
import { CatalogHeader } from '../src/text.ts'

/** Servers stopped after each test, last first. */
const cleanups: (() => Promise<void> | void)[] = []

afterEach(async () => {
  while (cleanups.length > 0) await cleanups.pop()?.()
})

/** Catalog blob hash of `text`. */
function sha256(text: string): string {
  return createHash('sha256').update(text).digest('hex')
}

/** Page `home` whose banner shows `title`. */
function homePage(title: string): string {
  return JSON.stringify({
    id: 'home',
    route: '/',
    root: { id: 'home-banner', part: 'banner', props: { title } }
  })
}

/** Project prefix of the stub catalog routes. */
const PROJECT = '/t/t1/w/acme/p/stale-app'

/**
 * Stub catalog whose tree reads and tree pushes can each be held: a held read keeps the tree as it
 * was when the read arrived, as a slow answer from a busy catalog would.
 */
class StubCatalog {
  /** Current files by path. */
  readonly files = new Map<string, string>([
    ['part.project.json', JSON.stringify({ org: 'acme', project: 'stale-app' })],
    [
      'parts/banner/index.tsx',
      [
        `import { definePart } from '@migaia/part-host'`,
        `export default definePart({ component: 'Banner', props: { title: 'string' }, events: [] })`,
        `export function Banner(props: { readonly title?: string }) {`,
        `  return <div>{props.title}</div>`,
        `}`,
        ''
      ].join('\n')
    ],
    ['pages/home.json', homePage('Old Title')]
  ])
  /** Every file content ever stored, by hash, so an old tree's blobs stay readable. */
  readonly blobs = new Map<string, string>()
  /** Tree revision. */
  rev = 1
  /** Gate of the next tree read, when it is to be held. */
  holdRead: PromiseWithResolvers<void> | undefined
  /** Resolved when a held tree read has arrived. */
  readArrived = Promise.withResolvers<void>()
  /** Gate of the next tree push, when it is to be held. */
  holdPush: PromiseWithResolvers<void> | undefined
  /** Resolved when a held tree push has arrived. */
  pushArrived = Promise.withResolvers<void>()

  /** Records the starting files as blobs. */
  constructor() {
    for (const content of this.files.values()) this.blobs.set(sha256(content), content)
  }

  /** Answers one catalog request. */
  async answer(req: Request): Promise<Response> {
    /** Request path. */
    const path = new URL(req.url).pathname
    if (path === '/cmd/editor.redeem')
      return Response.json(
        { output: { tenant: 't1', workspace: 'acme', project: 'stale-app' } },
        { headers: { [CatalogHeader.sessionSet]: 'sid-1', [CatalogHeader.sessionMaxAge]: '3600' } }
      )
    if (path === '/cmd/auth.me')
      return Response.json({
        output: {
          user: { id: 'u1' },
          editor: { tenant: 't1', workspace: 'acme', project: 'stale-app' }
        }
      })
    if (path === `${PROJECT}/tree` && req.method === 'GET') return this.#treeRead()
    if (path.startsWith(`${PROJECT}/tree/blobs/`)) {
      /** Content of the requested hash. */
      const content = this.blobs.get(path.split('/').pop() ?? '')
      return content === undefined ? new Response('', { status: 404 }) : new Response(content)
    }
    if (path === `${PROJECT}/tree` && req.method === 'PUT') return this.#treePush(req)
    return Response.json({ output: { url: null } })
  }

  /** Tree listing, taken when the read arrives; held when a gate is set. */
  async #treeRead(): Promise<Response> {
    /** Listing at arrival. */
    const output = {
      rev: this.rev,
      files: [...this.files].map(([path, content]) => ({
        path,
        hash: sha256(content),
        size: Buffer.byteLength(content)
      }))
    }
    /** Gate of this read. */
    const gate = this.holdRead
    this.holdRead = undefined
    if (gate !== undefined) {
      this.readArrived.resolve()
      await gate.promise
    }
    return Response.json({ output })
  }

  /** Applies a push; held when a gate is set. */
  async #treePush(req: Request): Promise<Response> {
    /** Pushed changes. */
    const body = (await req.json()) as {
      readonly changes?: readonly { readonly path: string; readonly content: string }[]
    }
    /** Gate of this push. */
    const gate = this.holdPush
    this.holdPush = undefined
    if (gate !== undefined) {
      this.pushArrived.resolve()
      await gate.promise
    }
    for (const change of body.changes ?? []) {
      this.files.set(change.path, change.content)
      this.blobs.set(sha256(change.content), change.content)
    }
    this.rev += 1
    return Response.json({ output: { rev: this.rev } })
  }
}

/** Banner title of page `home` in an editor state answer. */
async function homeTitle(answer: Promise<Response>): Promise<unknown> {
  /** Editor state. */
  const state = (await (await answer).json()) as {
    readonly pages: readonly {
      readonly id: string
      readonly root: { readonly props?: { readonly title?: unknown } }
    }[]
  }
  return state.pages.find((page) => page.id === 'home')?.root.props?.title
}

describe('editor workspace and a late tree read', () => {
  it('keeps a landed page write when an older tree answer arrives after it', async () => {
    /** Stub catalog. */
    const stub = new StubCatalog()
    /** Catalog server. */
    const catalog = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch: (req) => stub.answer(req) })
    cleanups.push(() => catalog.stop(true))
    /** Editor server against the stub. */
    const editor = new EditorServer({
      service: `http://127.0.0.1:${catalog.port}`,
      editorOrigin: 'http://127.0.0.1',
      appClient: 'test-secret',
      maxPreviewSlots: 1
    })
    /** Editor origin. */
    const origin = new URL(await editor.start(0)).origin
    cleanups.push(() => editor.stop())
    /** Session cookie of a launched editor. */
    const cookie =
      (
        (
          await fetch(`${origin}/launch`, {
            method: 'POST',
            headers: { 'content-type': 'application/json', origin: 'http://127.0.0.1' },
            body: JSON.stringify({ ticket: 'tkt-1' })
          })
        ).headers.get('set-cookie') ?? ''
      ).split(';')[0] ?? ''
    expect(await homeTitle(fetch(`${origin}/__part/state`, { headers: { cookie } }))).toBe(
      'Old Title'
    )

    // The write reaches the catalog and waits there; a state read starts meanwhile and its tree
    // answer, taken before the write applies, is held until the write has landed.
    /** Gate holding the write at the catalog. */
    const pushGate = Promise.withResolvers<void>()
    stub.holdPush = pushGate
    /** Page write. */
    const write = fetch(`${origin}/__part/page/home?base=1`, {
      method: 'POST',
      headers: { cookie, origin: 'http://127.0.0.1', 'content-type': 'application/json' },
      body: homePage('Written Title')
    })
    await stub.pushArrived.promise
    /** Gate holding the late tree answer. */
    const readGate = Promise.withResolvers<void>()
    stub.holdRead = readGate
    /** State read whose tree answer is late. */
    const lateRead = fetch(`${origin}/__part/state`, { headers: { cookie } })
    await stub.readArrived.promise
    pushGate.resolve()
    expect((await write).status).toBe(200)
    readGate.resolve()
    // The answer, sent after the write landed, shows the write, as does the next read.
    expect(await homeTitle(lateRead)).toBe('Written Title')
    expect(await homeTitle(fetch(`${origin}/__part/state`, { headers: { cookie } }))).toBe(
      'Written Title'
    )
  }, 60_000)
})
