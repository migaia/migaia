/**
 * In local dev the editor follows an agent the same way it follows the hosted catalog: the dev
 * server reports a revision that moves when project files change, a feed of the agent's MCP calls
 * read after a cursor, and refuses a whole page write based before an outside change to that page
 * (an agent editing the file), while the editor's own earlier writes never conflict. It also keeps
 * the problems the preview reported and the page and selection the person views, for the agent.
 */
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import type { IGenerateTarget } from '../src/emit/index.ts'
import { startProjectViteDevServer, type IRunningProjectViteDevServer } from '../src/vite/index.ts'

/** Repository root used to resolve `@migaia/part-plugin-react/dist`. */
const REPO_ROOT = resolve(import.meta.dirname, '../../..')

/** Temp directories removed after each test. */
const temps: string[] = []

/** Dev servers closed after each test. */
const servers: IRunningProjectViteDevServer[] = []

afterEach(async () => {
  for (const srv of servers.splice(0)) await srv.close().catch(() => undefined)
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** Page document with banner `title`. */
function pageJson(title: string): string {
  return JSON.stringify({
    id: 'home',
    route: '/',
    root: { id: 'home-banner', part: 'banner', props: { title } }
  })
}

/** Seeds a one-page project; returns its roots and the home page path. */
function createProject(): {
  readonly ws: string
  readonly projectsRoot: string
  readonly projRoot: string
  readonly page: string
} {
  /** Workspace temp root. */
  const ws = mkdtempSync(join(tmpdir(), 'tianshu-remote-follow-'))
  temps.push(ws)
  /** Project root. */
  const projRoot = join(ws, 'projects', 'acme', 'follow')
  mkdirSync(join(projRoot, 'parts', 'banner'), { recursive: true })
  mkdirSync(join(projRoot, 'pages'), { recursive: true })
  writeFileSync(
    join(projRoot, 'part.project.json'),
    JSON.stringify({ org: 'acme', project: 'follow' })
  )
  writeFileSync(
    join(projRoot, 'parts', 'banner', 'index.tsx'),
    [
      `import { definePart } from '@migaia/part-host'`,
      `export default definePart({ component: 'Banner', props: { title: 'string' }, events: [] })`,
      `export function Banner(props: { readonly title?: string }) {`,
      `  return <div>{props.title}</div>`,
      `}`,
      ''
    ].join('\n')
  )
  /** Home page file. */
  const page = join(projRoot, 'pages', 'home.json')
  writeFileSync(page, pageJson('Initial'))
  writeFileSync(join(ws, 'index.html'), '<!doctype html><html><body></body></html>\n')
  return { ws, projectsRoot: join(ws, 'projects'), projRoot, page }
}

/** Revision the dev server at `origin` reports. */
async function revOf(origin: string): Promise<number> {
  return ((await (await fetch(`${origin}/__part/rev`)).json()) as { readonly rev: number }).rev
}

/** Waits (bounded) until the reported revision passes `after`; returns it. */
async function revAfter(origin: string, after: number): Promise<number> {
  // Bounded: 100 polls of 100 ms.
  for (let i = 0; i < 100; i += 1) {
    /** Reported revision. */
    const rev = await revOf(origin)
    if (rev > after) return rev
    await new Promise((resolveWait) => setTimeout(resolveWait, 100))
  }
  throw new Error('revision did not move')
}

/** Writes page `home` with `title` through the dev server, based on revision `base`. */
function writePage(origin: string, base: number, title: string): Promise<Response> {
  return fetch(`${origin}/__part/page/home?base=${base}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: pageJson(title)
  })
}

describe('local dev follows outside edits', () => {
  it('reports revisions, refuses stale page writes, and keeps its own writes', async () => {
    /** Built React target. */
    const target = (
      (await import(
        pathToFileURL(join(REPO_ROOT, 'packages/part-plugin-react/dist/index.js')).href
      )) as { readonly reactTarget: IGenerateTarget }
    ).reactTarget
    const proj = createProject()
    const srv = await startProjectViteDevServer({
      projectsRoot: proj.projectsRoot,
      outDir: join(proj.ws, '.generated'),
      viteRoot: proj.ws,
      target,
      defaultProject: 'acme/follow',
      projectDir: proj.projRoot,
      fsAllow: [proj.ws, realpathSync(proj.ws), REPO_ROOT],
      devtoolsNoop: true
    })
    servers.push(srv)
    await srv.refresh()
    /** State as the editor first loads it. */
    const first = (await (await fetch(`${srv.origin}/__part/state`)).json()) as {
      readonly rev?: number
    }
    expect(typeof first.rev).toBe('number')
    /** Revision the editor loaded the page at. */
    const loaded = first.rev as number
    expect(await revOf(srv.origin)).toBe(loaded)

    // An agent edits the page file directly.
    writeFileSync(proj.page, pageJson('Agent'))
    /** Revision after the outside edit. */
    const agentRev = await revAfter(srv.origin, loaded)

    /** Write based before the agent edit. */
    const stale = await writePage(srv.origin, loaded, 'Stale')
    expect(stale.status).toBe(409)
    expect(((await stale.json()) as { readonly code?: string }).code).toBe('PAGE_CONFLICT')
    expect(JSON.parse(readFileSync(proj.page, 'utf8')).root.props.title).toBe('Agent')

    expect((await writePage(srv.origin, agentRev, 'Human')).status).toBe(200)
    await revAfter(srv.origin, agentRev)
    expect((await writePage(srv.origin, agentRev, 'Human 2')).status).toBe(200)
    expect(JSON.parse(readFileSync(proj.page, 'utf8')).root.props.title).toBe('Human 2')
  }, 30_000)

  it('serves the agent calls after a cursor', async () => {
    /** Built React target. */
    const target = (
      (await import(
        pathToFileURL(join(REPO_ROOT, 'packages/part-plugin-react/dist/index.js')).href
      )) as { readonly reactTarget: IGenerateTarget }
    ).reactTarget
    const proj = createProject()
    const srv = await startProjectViteDevServer({
      projectsRoot: proj.projectsRoot,
      outDir: join(proj.ws, '.generated'),
      viteRoot: proj.ws,
      target,
      defaultProject: 'acme/follow',
      projectDir: proj.projRoot,
      fsAllow: [proj.ws, realpathSync(proj.ws), REPO_ROOT],
      devtoolsNoop: true
    })
    servers.push(srv)
    await srv.refresh()
    for (const tool of ['graph_node', 'edit_node'])
      await fetch(`${srv.origin}/__part/agent/event`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ type: 'read', tool, addresses: ['node:home/home-banner'] })
      })
    /** Feed from the start. */
    const all = (await (await fetch(`${srv.origin}/__part/agent/activity?after=0`)).json()) as {
      readonly cursor: number
      readonly items: readonly { readonly tool: string; readonly seq: number }[]
    }
    expect(all.cursor).toBe(2)
    expect(all.items.map((item) => [item.seq, item.tool])).toEqual([
      [1, 'graph_node'],
      [2, 'edit_node']
    ])
    /** Feed after the first call. */
    const rest = (await (await fetch(`${srv.origin}/__part/agent/activity?after=1`)).json()) as {
      readonly items: readonly { readonly tool: string }[]
    }
    expect(rest.items.map((item) => item.tool)).toEqual(['edit_node'])
  }, 30_000)

  it('keeps preview problems and what the person views for the agent', async () => {
    /** Built React target. */
    const target = (
      (await import(
        pathToFileURL(join(REPO_ROOT, 'packages/part-plugin-react/dist/index.js')).href
      )) as { readonly reactTarget: IGenerateTarget }
    ).reactTarget
    const proj = createProject()
    const srv = await startProjectViteDevServer({
      projectsRoot: proj.projectsRoot,
      outDir: join(proj.ws, '.generated'),
      viteRoot: proj.ws,
      target,
      defaultProject: 'acme/follow',
      projectDir: proj.projRoot,
      fsAllow: [proj.ws, realpathSync(proj.ws), REPO_ROOT],
      devtoolsNoop: true
    })
    servers.push(srv)
    await srv.refresh()
    for (const message of ['HTTP 500', 'x is undefined'])
      expect(
        (
          await fetch(`${srv.origin}/__part/preview/problem`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ kind: 'app', message, page: '/', ts: 1 })
          })
        ).status
      ).toBe(200)
    /** Problems after the first. */
    const problems = (await (
      await fetch(`${srv.origin}/__part/preview/problems?after=1`)
    ).json()) as {
      readonly cursor: number
      readonly items: readonly { readonly message: string; readonly seq: number }[]
    }
    expect(problems.cursor).toBe(2)
    expect(problems.items.map((item) => [item.seq, item.message])).toEqual([[2, 'x is undefined']])

    expect(
      (
        await fetch(`${srv.origin}/__part/agent/viewing`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ page: 'home', selected: ['node:home/home-banner'] })
        })
      ).status
    ).toBe(200)
    /** Focus answer, carrying what the person views. */
    const focus = (await (await fetch(`${srv.origin}/__part/agent/focus`)).json()) as {
      readonly viewing?: { readonly page: string; readonly selected: readonly string[] }
    }
    expect(focus.viewing).toMatchObject({ page: 'home', selected: ['node:home/home-banner'] })
  }, 30_000)
})
