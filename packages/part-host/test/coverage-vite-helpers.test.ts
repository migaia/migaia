import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import { Readable } from 'node:stream'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  consumeUploadBody,
  extractNodeSnippet,
  findNode,
  readRequestBody,
  sendJson
} from '../src/vite/http.ts'
import { attachDevHtmlMiddleware, type IViteDevServerLike } from '../src/vite/spa.ts'
import {
  buildTailwindViteConfig,
  injectShadcnThemeImport,
  partTailwind,
  projectUsesShadcn,
  SHADCN_THEME_CSS_ID
} from '../src/vite/tailwind.ts'
import type { IProject } from '../src/scan.ts'
import { fakeRequest, fakeResponse, type IFakeResponse } from './helpers/fake-http.ts'

/** Temporary directories removed after each test. */
const temps: string[] = []

afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('vite http helpers', () => {
  it('finds nodes in children, slots and column templates', () => {
    /** Page tree with a column template and a nested child. */
    const root = {
      id: 'root',
      props: { columns: [{ key: 'a' }, { template: { id: 'tpl-x', children: [{ id: 'deep' }] } }] },
      children: [{ id: 'child', children: [{ id: 'grand' }] }]
    }
    expect(findNode(root, 'root')).toBe(root)
    expect(findNode(root, 'deep')).toEqual({ id: 'deep' })
    expect(findNode(root, 'grand')).toEqual({ id: 'grand' })
    expect(findNode(root, 'missing')).toBeUndefined()
  })

  it('reads string and buffer request bodies as UTF-8', async () => {
    expect(await readRequestBody(fakeRequest(['he', Buffer.from('llo ✓')]))).toBe('hello ✓')
  })

  it('counts uploaded bytes and reports client aborts as a state', async () => {
    expect(await consumeUploadBody(fakeRequest(['ab', Buffer.from('✓')]))).toEqual({
      bytes: 5,
      aborted: false
    })
    /** Stream that delivers one chunk then is destroyed with an error. */
    const aborted = new Readable({ read() {} })
    aborted.push(Buffer.from('xyz'))
    setTimeout(() => aborted.destroy(new Error('aborted')), 5)
    expect(await consumeUploadBody(aborted as unknown as IncomingMessage)).toEqual({
      bytes: 3,
      aborted: true
    })
  })

  it('rethrows stream errors when the request was not destroyed', async () => {
    /** Read failure surfaced while the request is still open. */
    const failure = new Error('read failed')
    /** Async iterable request that fails without being destroyed. */
    const req = {
      destroyed: false,
      [Symbol.asyncIterator]: () => ({ next: () => Promise.reject(failure) })
    }
    await expect(consumeUploadBody(req as unknown as IncomingMessage)).rejects.toBe(failure)
  })

  it('sends JSON with status and content type', () => {
    const { fake, res } = fakeResponse()
    sendJson(res, 201, { ok: true })
    expect(fake).toMatchObject({
      statusCode: 201,
      headers: { 'content-type': 'application/json' },
      body: '{"ok":true}'
    })
  })

  it('extracts node and template snippets from generated pages', () => {
    /** Generated page with hoisted constants, nodes and templates. */
    const generated = [
      `import x from 'y'`,
      '',
      'const hoisted = 1',
      '/** node "card" */',
      'const Node_card = memo(() => {',
      '  return null',
      '})',
      '',
      '/** node "plain" */',
      'function Node_plain() { return null }',
      '',
      '/** template "row" */',
      'const Tpl_row = () => null',
      'const next = 2',
      '/** template "both" */',
      'x',
      '/** other */',
      'const z = 3'
    ].join('\n')
    expect(extractNodeSnippet(generated, 'card')).toBe(
      'const hoisted = 1\n/** node "card" */\nconst Node_card = memo(() => {\n  return null\n})'
    )
    expect(extractNodeSnippet(generated, 'missing')).toBe('')
    // A node comment at the very start of the file keeps its first character.
    expect(
      extractNodeSnippet('/** node "first" */\nfunction Node_first() { return null }', 'first')
    ).toBe('/** node "first" */\nfunction Node_first() { return null }')
    expect(extractNodeSnippet(generated, 'row')).toBe(
      '/** template "row" */\nconst Tpl_row = () => null'
    )
    expect(extractNodeSnippet(generated, 'both')).toBe('/** template "both" */\nx')
    expect(extractNodeSnippet('/** template "t" */\nbody\n/** after */', 't')).toBe(
      '/** template "t" */\nbody'
    )
    expect(extractNodeSnippet('/** template "t" */\nbody\nconst after = 1', 't')).toBe(
      '/** template "t" */\nbody'
    )
    expect(extractNodeSnippet('/** template "t" */\nbody only', 't')).toBe(
      '/** template "t" */\nbody only'
    )
    // A node without a memo terminator ends at the next blank line.
    expect(extractNodeSnippet('a\n\n/** node "n" */\nfunction n() {}\n\nrest', 'n')).toBe(
      '/** node "n" */\nfunction n() {}'
    )
    // Without a following blank line the snippet runs to the end of the file.
    expect(extractNodeSnippet('a\n\n/** node "n" */\nfunction n() {}', 'n')).toBe(
      '/** node "n" */\nfunction n() {}'
    )
  })
})

/** Dev server double capturing the registered middleware. */
type IFakeServer = {
  readonly server: IViteDevServerLike
  readonly middlewares: ((req: IncomingMessage, res: ServerResponse, next: () => void) => void)[]
}

/** Creates a dev server double whose `transformIndexHtml` tags the HTML with the URL. */
function fakeServer(): IFakeServer {
  /** Registered middlewares. */
  const middlewares: IFakeServer['middlewares'] = []
  /** Structural server double. */
  const server = {
    middlewares: { use: (fn: IFakeServer['middlewares'][number]) => middlewares.push(fn) },
    transformIndexHtml: async (url: string, html: string) => `${html}<!-- ${url} -->`
  } as unknown as IViteDevServerLike
  return { server, middlewares }
}

/** Runs `middleware` for one request and reports whether it called `next`. */
async function runMiddleware(
  middleware: IFakeServer['middlewares'][number],
  method: string,
  url: string | undefined
): Promise<{ readonly next: boolean; readonly fake: IFakeResponse }> {
  const { fake, res } = fakeResponse()
  /** True once `next` is called. */
  let calledNext = false
  middleware({ method, url } as IncomingMessage, res, () => {
    calledNext = true
  })
  if (!calledNext) await fake.ended
  return { next: calledNext, fake }
}

describe('attachDevHtmlMiddleware', () => {
  it('registers nothing without routes', () => {
    const { server, middlewares } = fakeServer()
    attachDevHtmlMiddleware(server, {})
    expect(middlewares).toHaveLength(0)
  })

  it('serves transformed HTML for matching GET/HEAD routes and passes everything else on', async () => {
    /** Directory holding the studio HTML entry. */
    const dir = mkdtempSync(join(tmpdir(), 'part-spa-'))
    temps.push(dir)
    writeFileSync(join(dir, 'studio.html'), '<html></html>')
    const { server, middlewares } = fakeServer()
    attachDevHtmlMiddleware(server, {
      '/studio': join(dir, 'studio.html'),
      '/gone': join(dir, 'missing.html')
    })
    /** The registered middleware. */
    const middleware = middlewares[0]
    /** Served nested route. */
    const served = await runMiddleware(middleware, 'GET', '/studio/pages?x=1')
    expect(served.next).toBe(false)
    expect(served.fake).toMatchObject({
      statusCode: 200,
      headers: { 'content-type': 'text/html; charset=utf-8' },
      body: '<html></html><!-- /studio/pages?x=1 -->'
    })
    expect((await runMiddleware(middleware, 'HEAD', '/studio')).next).toBe(false)
    expect((await runMiddleware(middleware, 'GET', '/studio/index.html')).next).toBe(false)
    expect((await runMiddleware(middleware, 'POST', '/studio')).next).toBe(true)
    expect((await runMiddleware(middleware, 'GET', '/studio/app.js')).next).toBe(true)
    expect((await runMiddleware(middleware, 'GET', '/studios')).next).toBe(true)
    expect((await runMiddleware(middleware, 'GET', '/gone')).next).toBe(true)
    expect((await runMiddleware(middleware, 'GET', undefined)).next).toBe(true)
  })
})

/** Project view whose config lists `plugins`. */
function pluginProject(plugins?: string[]): IProject {
  return { config: { plugins } } as IProject
}

describe('vite tailwind wiring', () => {
  it('adds the Tailwind plugin only when the user config lacks it', () => {
    /** Plugins supplied when missing. */
    const added = buildTailwindViteConfig({ plugins: [{ name: 'other' }, null, [['x']]] })
    expect(Array.isArray(added?.plugins)).toBe(true)
    expect(added?.plugins.length).toBeGreaterThan(0)
    expect(buildTailwindViteConfig(undefined)?.plugins.length).toBeGreaterThan(0)
    expect(buildTailwindViteConfig('nope')).toBeDefined()
    expect(buildTailwindViteConfig({ plugins: [[{ name: '@tailwindcss/vite:scan' }]] })).toBe(
      undefined
    )
    expect(buildTailwindViteConfig({ plugins: partTailwind() })).toBeUndefined()
  })

  it('detects shadcn projects and injects the theme import once', () => {
    expect(projectUsesShadcn(undefined)).toBe(false)
    expect(projectUsesShadcn(pluginProject())).toBe(false)
    expect(projectUsesShadcn(pluginProject(['router']))).toBe(false)
    expect(projectUsesShadcn(pluginProject(['shadcn']))).toBe(true)
    expect(projectUsesShadcn(pluginProject(['./plugins/shadcn']))).toBe(true)
    expect(projectUsesShadcn(pluginProject(['@migaia/part-plugin-shadcn']))).toBe(true)
    expect(projectUsesShadcn(pluginProject(['../packages/part-plugin-shadcn']))).toBe(true)
    /** Injected app source. */
    const injected = injectShadcnThemeImport('export {}\n')
    expect(injected).toBe(`import '${SHADCN_THEME_CSS_ID}'\nexport {}\n`)
    expect(injectShadcnThemeImport(injected)).toBe(injected)
  })
})
