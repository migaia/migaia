/**
 * Stream operations in `defineResource({ streams })`: a valid declaration passes the check and
 * shows as a `stream` operation in the graph; every misuse (unknown or read operation, missing fold
 * export, unbounded `append`, tags or invalidation on a stream, a page step or loader calling a
 * stream) is reported with `STREAM_OP_INVALID` or the existing loader code, at the file that holds
 * it.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  buildGraph,
  checkProject,
  HostErrorCode,
  isStreamOp,
  scanProject,
  type IResourceConfig
} from '../src/index.ts'

/** Temp project roots removed after each test. */
const roots: string[] = []

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

/** Valid streams declaration used as the base of every case. */
const VALID_STREAMS = `{
    events: { payload: 'IOrderEventPayload', fold: 'append', maxItems: 50, events: ['order'], invalidatesTags: ['orders'] },
    latest: { payload: 'IOrderEventPayload', fold: 'replace' },
    log: { fold: 'appendLine', parse: 'text' }
  }`

/** Resource module with `config` as the `defineResource` argument body. */
function resourceSource(config: string): string {
  return `import { defineResource } from '@migaia/part-host'
export type IOrderEventPayload = { readonly id: string; readonly status: string }
export default defineResource({
  operations: { list: 'fetchOrders', advance: 'advanceOrder', events: 'openEvents', latest: 'openEvents', log: 'openEvents' },
  ${config}
})
export async function fetchOrders(): Promise<IOrderEventPayload[]> { return [] }
export async function advanceOrder(input: { id: string }): Promise<void> { void input }
export function openEvents() { return { url: '/events', options: {} } }
export function appendLine(prev: string | undefined, event: { data: string }): string { return (prev ?? '') + event.data }
`
}

/** Creates a project whose `orders-api` resource uses `config`; `page` is the home page root. */
function project(config: string, page?: Record<string, unknown>): string {
  /** Fresh project root. */
  const root = mkdtempSync(join(tmpdir(), 'part-stream-config-'))
  roots.push(root)
  /** Project files by relative path. */
  const files: Record<string, string> = {
    'part.project.json': JSON.stringify({ org: 'acme', project: 'streams' }),
    'resources/orders-api.ts': resourceSource(config),
    'parts/box/index.tsx': `import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'Box', props: { text: 'string' }, events: ['click'], container: true })\nexport function Box() { return null }\n`
  }
  if (page !== undefined) files['pages/home.json'] = JSON.stringify(page)
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true })
    writeFileSync(join(root, rel), text)
  }
  return root
}

/** `STREAM_OP_INVALID` findings of the project at `root`, with their file. */
async function streamFindings(root: string): Promise<{ path: string; message: string }[]> {
  /** Scanned project. */
  const scanned = await scanProject(root)
  return checkProject(scanned)
    .filter((f) => f.message.includes(`[${HostErrorCode.STREAM_OP_INVALID}]`))
    .map((f) => ({ path: f.path, message: f.message }))
}

describe('valid stream declarations', () => {
  it('pass the check and appear as stream operations even when reads is left out', async () => {
    /** Project without `reads`. */
    const root = project(`streams: ${VALID_STREAMS}, tags: { list: ['orders'] }`)
    expect(await streamFindings(root)).toEqual([])
    /** Graph of the project. */
    const graph = buildGraph(await scanProject(root))
    /** Operation kinds by node id. */
    const kinds = Object.fromEntries(
      graph.nodes.filter((n) => n.kind === 'resource-op').map((n) => [n.id, n.opKind])
    )
    expect(kinds).toEqual({
      'orders-api#list': 'write',
      'orders-api#advance': 'write',
      'orders-api#events': 'stream',
      'orders-api#latest': 'stream',
      'orders-api#log': 'stream'
    })
  })

  it('isStreamOp names only the operations under streams', () => {
    /** Config with one stream. */
    const config = {
      kind: 'resource',
      operations: { list: 'a', events: 'b' },
      streams: { events: { fold: 'replace' } }
    } as IResourceConfig
    expect(isStreamOp(config, 'events')).toBe(true)
    expect(isStreamOp(config, 'list')).toBe(false)
    expect(isStreamOp(config, 'toString')).toBe(false)
    expect(isStreamOp({ kind: 'resource', operations: { list: 'a' } }, 'list')).toBe(false)
  })
})

describe('stream misuse in the resource', () => {
  it.each([
    ['a stream that is not an operation', `streams: { ghost: { fold: 'replace' } }`],
    ['a stream that is also a read', `reads: ['list', 'latest'], streams: ${VALID_STREAMS}`],
    ['a fold that names no export', `streams: { latest: { fold: 'missingFold' } }`],
    ['append without maxItems', `streams: { events: { fold: 'append' } }`],
    ['append with maxItems 0', `streams: { events: { fold: 'append', maxItems: 0 } }`],
    ['tags on a stream', `streams: ${VALID_STREAMS}, tags: { events: ['orders'] }`],
    [
      'invalidates keyed by a stream',
      `streams: ${VALID_STREAMS}, invalidates: { latest: ['list'] }`
    ],
    [
      'invalidates pointing at a stream',
      `reads: ['list'], streams: ${VALID_STREAMS}, invalidates: { advance: ['latest'] }`
    ],
    [
      'invalidatesTags keyed by a stream',
      `streams: ${VALID_STREAMS}, invalidatesTags: { events: ['orders'] }`
    ]
  ])('reports %s once at the resource file', async (_label, config) => {
    expect(await streamFindings(project(config))).toEqual([
      { path: 'resources/orders-api.ts', message: expect.any(String) }
    ])
  })
})

describe('stream misuse in pages', () => {
  it('reports a resource step that calls a stream', async () => {
    /** Project whose page calls the stream as a write. */
    const root = project(`reads: ['list'], streams: ${VALID_STREAMS}`, {
      id: 'home',
      route: '/',
      root: {
        id: 'home-box',
        part: 'box',
        on: { click: { steps: [{ resource: 'orders-api.events' }] } }
      }
    })
    /** Graph problems. */
    const problems = buildGraph(await scanProject(root)).problems
    expect(problems.filter((p) => p.includes(`[${HostErrorCode.STREAM_OP_INVALID}]`))).toHaveLength(
      1
    )
  })

  it('reports a page loader that names a stream even when reads is left out', async () => {
    /** Project whose page loads the stream. */
    const root = project(`streams: ${VALID_STREAMS}`, {
      id: 'home',
      route: '/',
      loader: 'orders-api.events',
      root: { id: 'home-box', part: 'box' }
    })
    /** Loader findings. */
    const loader = checkProject(await scanProject(root)).filter((f) =>
      f.message.includes(`[${HostErrorCode.INVALID_ROUTE_EXTRA}]`)
    )
    expect(loader).toHaveLength(1)
  })
})
