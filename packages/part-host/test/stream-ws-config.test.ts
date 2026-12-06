/**
 * WebSocket stream operations in `defineResource({ streams })`: a valid `transport: 'websocket'`
 * declaration passes the check; each WebSocket-only misuse (unknown transport, `protocols` or
 * `send` on an SSE stream, `events` on a WebSocket stream, `protocols` that are not strings) is
 * reported once with `STREAM_OP_INVALID`. A page step may call a WebSocket stream (it sends) but
 * still not an SSE stream. Project types give a WebSocket operation a send signature and leave SSE
 * streams out; graph nodes, `graph_resource` and `contract_get` carry each stream's transport.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  buildGraph,
  buildUnitContractSchema,
  checkProject,
  generateProjectTypes,
  HostErrorCode,
  queryResource,
  scanProject
} from '../src/index.ts'

/** Temp project roots removed after each test. */
const roots: string[] = []

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

/**
 * Valid streams: `notes` over WebSocket with a send type, `quiet` over WebSocket without one,
 * `events` over SSE.
 */
const VALID_STREAMS = `{
    notes: { transport: 'websocket', protocols: ['ops-notes.v1'], payload: 'IOpsNote', send: 'IOpsNoteDraft', fold: 'replace' },
    quiet: { transport: 'websocket', fold: 'replace' },
    events: { transport: 'sse', payload: 'IOpsNote', fold: 'replace', events: ['note'] }
  }`

/** Resource module with `config` as the `defineResource` argument body. */
function resourceSource(config: string): string {
  return `import { defineResource } from '@migaia/part-host'
export type IOpsNote = { readonly id: string; readonly text: string; readonly at: string }
export type IOpsNoteDraft = { readonly text: string }
export default defineResource({
  operations: { list: 'fetchNotes', notes: 'openNotes', quiet: 'openNotes', events: 'openNotes' },
  reads: ['list'],
  ${config}
})
export async function fetchNotes(): Promise<IOpsNote[]> { return [] }
export function openNotes() { return { url: '/notes', options: {} } }
`
}

/** Creates a project whose `ops-notes-api` resource uses `config`; `page` is the home page root. */
function project(config: string, page?: Record<string, unknown>): string {
  /** Fresh project root. */
  const root = mkdtempSync(join(tmpdir(), 'part-stream-ws-config-'))
  roots.push(root)
  /** Project files by relative path. */
  const files: Record<string, string> = {
    'part.project.json': JSON.stringify({ org: 'acme', project: 'ws' }),
    'resources/ops-notes-api.ts': resourceSource(config),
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

/** Home page whose box click runs one resource step calling `reference`. */
function stepPage(reference: string): Record<string, unknown> {
  return {
    id: 'home',
    route: '/',
    root: {
      id: 'home-box',
      part: 'box',
      on: { click: { steps: [{ resource: reference, args: { text: 'hi' } }] } }
    }
  }
}

describe('WebSocket stream declarations', () => {
  it('pass the check', async () => {
    expect(await streamFindings(project(`streams: ${VALID_STREAMS}`))).toEqual([])
  })

  it.each([
    ['an unknown transport', `streams: { notes: { transport: 'ftp', fold: 'replace' } }`],
    ['protocols on an SSE stream', `streams: { events: { fold: 'replace', protocols: ['v1'] } }`],
    ['send on an SSE stream', `streams: { events: { fold: 'replace', send: 'IOpsNoteDraft' } }`],
    [
      'events on a WebSocket stream',
      `streams: { notes: { transport: 'websocket', fold: 'replace', events: ['note'] } }`
    ],
    [
      'protocols that are not strings',
      `streams: { notes: { transport: 'websocket', fold: 'replace', protocols: [1] } }`
    ],
    [
      'protocols that are not a list',
      `streams: { notes: { transport: 'websocket', fold: 'replace', protocols: 'v1' } }`
    ]
  ])('report %s once at the resource file', async (_label, config) => {
    expect(await streamFindings(project(config))).toEqual([
      { path: 'resources/ops-notes-api.ts', message: expect.any(String) }
    ])
  })
})

describe('resource steps on streams', () => {
  it('accept a step that sends on a WebSocket stream', async () => {
    /** Project whose page sends a note. */
    const root = project(`streams: ${VALID_STREAMS}`, stepPage('ops-notes-api.notes'))
    /** Graph problems. */
    const problems = buildGraph(await scanProject(root)).problems
    expect(problems.filter((p) => p.includes(`[${HostErrorCode.STREAM_OP_INVALID}]`))).toEqual([])
  })

  it('still report a step that calls an SSE stream', async () => {
    /** Project whose page calls the SSE stream. */
    const root = project(`streams: ${VALID_STREAMS}`, stepPage('ops-notes-api.events'))
    /** Graph problems. */
    const problems = buildGraph(await scanProject(root)).problems
    expect(problems.filter((p) => p.includes(`[${HostErrorCode.STREAM_OP_INVALID}]`))).toHaveLength(
      1
    )
  })
})

describe('WebSocket stream types and graph', () => {
  it('give WebSocket operations a send signature and leave SSE streams out of project types', async () => {
    /** Generated project types. */
    const types = generateProjectTypes(await scanProject(project(`streams: ${VALID_STREAMS}`)))
    /** Resource map entry of the resource. */
    const entry = types.slice(types.indexOf('"ops-notes-api": {')).split('\n')[0] ?? ''
    expect(entry).toContain(
      `readonly "notes": (message: import("../resources/ops-notes-api.ts").IOpsNoteDraft) => Promise<void>`
    )
    expect(entry).toContain('readonly "quiet": (message: unknown) => Promise<void>')
    expect(entry).toContain('readonly "list"')
    expect(entry).not.toContain('"events"')
  })

  it('carry each stream transport on graph nodes, graph_resource and contract_get', async () => {
    /** Scanned project. */
    const scanned = await scanProject(project(`streams: ${VALID_STREAMS}`))
    /** Project graph. */
    const graph = buildGraph(scanned)
    /** Transport by operation node id. */
    const nodes = Object.fromEntries(
      graph.nodes.filter((n) => n.kind === 'resource-op').map((n) => [n.id, n.transport])
    )
    expect(nodes).toEqual({
      'ops-notes-api#list': undefined,
      'ops-notes-api#notes': 'websocket',
      'ops-notes-api#quiet': 'websocket',
      'ops-notes-api#events': 'sse'
    })
    /** Operations as `graph_resource` lists them. */
    const operations = queryResource(graph, 'ops-notes-api')?.operations ?? []
    expect(Object.fromEntries(operations.map((o) => [o.op, o.transport]))).toEqual(
      Object.fromEntries(Object.entries(nodes).map(([id, t]) => [id.split('#')[1], t]))
    )
    /** Contract of the resource. */
    const contract = buildUnitContractSchema(scanned, graph, 'resource:ops-notes-api') as {
      readonly io: { readonly operations: Record<string, { readonly transport?: string }> }
    }
    expect(contract.io.operations.notes?.transport).toBe('websocket')
    expect(contract.io.operations.events?.transport).toBe('sse')
    expect(contract.io.operations.list?.transport).toBeUndefined()
  })
})
