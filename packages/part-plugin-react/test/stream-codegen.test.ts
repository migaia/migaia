/**
 * The React target emits one `ResourceStream` per stream operation, typed by its fold (event list
 * for `append`, payload for `replace`, `string` for text, the fold's return for a custom fold), and
 * never a write call or query-engine mutation for it, whichever engine the resource uses. Bindings
 * to a stream read that stream, and the effect context types leave streams out.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { buildGraph, generateProjectTypes, scanProject, type IProject } from '@migaia/part-host'
import { reactTarget } from '../src/index.ts'

/** Temp project roots removed after each test. */
const roots: string[] = []

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

/** Resource module; `emit` is an optional `emit: '<engine>',` line. */
function resourceSource(emit: string): string {
  return `import { defineResource } from '@migaia/part-host'
export type IOrderEventPayload = { readonly id: string; readonly status: string }
export default defineResource({
  ${emit}
  operations: { list: 'fetchOrders', advance: 'advanceOrder', events: 'openEvents', latest: 'openEvents', log: 'openEvents', total: 'openEvents' },
  reads: ['list'],
  streams: {
    events: { payload: 'IOrderEventPayload', fold: 'append', maxItems: 50, events: ['order'], invalidatesTags: ['orders'], retry: { maxAttempts: 20 } },
    latest: { payload: 'IOrderEventPayload', fold: 'replace' },
    log: { fold: 'replace', parse: 'text' },
    total: { payload: 'IOrderEventPayload', fold: 'countEvents' }
  },
  tags: { list: ['orders'] }
})
export async function fetchOrders(): Promise<IOrderEventPayload[]> { return [] }
export async function advanceOrder(input: { id: string }): Promise<void> { void input }
export function openEvents() { return { url: '/events', options: {} } }
export function countEvents(prev: number | undefined): number { return (prev ?? 0) + 1 }
`
}

/** Generated files of a project whose resource uses `emit`, keyed by file name below the output. */
async function emitProject(emit: string): Promise<{
  readonly files: ReadonlyMap<string, string>
  readonly project: IProject
}> {
  /** Fresh project root. */
  const root = mkdtempSync(join(tmpdir(), 'react-stream-codegen-'))
  roots.push(root)
  /** Project files by relative path. */
  const files: Record<string, string> = {
    'part.project.json': JSON.stringify({ org: 'acme', project: 'streams' }),
    'part.config.ts': `import { defineProjectConfig } from '@migaia/part-host'\nexport default defineProjectConfig({ plugins: ['query-tanstack', 'query-ahooks'] })\n`,
    'resources/orders-api.ts': resourceSource(emit),
    'parts/box/index.tsx': `import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'Box', props: { text: 'string', rows: 'array' }, events: [], container: true })\nexport function Box() { return null }\n`,
    'pages/home.json': JSON.stringify({
      id: 'home',
      route: '/',
      root: {
        id: 'home-box',
        part: 'box',
        props: { text: { resource: 'orders-api.events', select: 'connection.state' } },
        children: [
          {
            id: 'home-feed',
            part: 'box',
            props: { rows: { resource: 'orders-api.events', select: 'data' } }
          },
          {
            id: 'home-state',
            part: 'box',
            props: { text: { resource: 'orders-api.events.status' } }
          }
        ]
      }
    })
  }
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true })
    writeFileSync(join(root, rel), text)
  }
  /** Scanned project. */
  const project = await scanProject(root)
  /** Output folder. */
  const outDir = join(root, '.generated')
  /** Emitted files by absolute path. */
  const emitted = reactTarget.emit(project, buildGraph(project), { outDir, dev: false })
  return {
    files: new Map([...emitted].map(([path, text]) => [path.slice(outDir.length + 1), text])),
    project
  }
}

/** Generated wiring module. */
function wiringOf(files: ReadonlyMap<string, string>): string {
  /** Wiring text. */
  const wiring = files.get('wiring.ts')
  if (wiring === undefined) throw new Error(`no wiring.ts in ${[...files.keys()].join(', ')}`)
  return wiring
}

describe('stream codegen', () => {
  it('emits one typed ResourceStream per stream with its settings', async () => {
    /** Wiring of the built-in engine. */
    const wiring = wiringOf((await emitProject('')).files)
    expect(wiring).toContain(
      'export const read_orders_api_events = new ResourceStream<readonly IStreamEvent<payload_orders_api_events>[], payload_orders_api_events>("orders-api.events", op_orders_api_events, { fold: "append", maxItems: 50, events: ["order"], invalidatesTags: ["orders"], retry: {"maxAttempts":20} })'
    )
    expect(wiring).toContain(
      'new ResourceStream<payload_orders_api_latest, payload_orders_api_latest>("orders-api.latest"'
    )
    expect(wiring).toContain(
      'new ResourceStream<string, string>("orders-api.log", op_orders_api_log, { fold: "replace", parse: "text" })'
    )
    expect(wiring).toContain(
      'new ResourceStream<ReturnType<typeof fold_orders_api_total>, payload_orders_api_total>("orders-api.total", op_orders_api_total, { fold: fold_orders_api_total })'
    )
    expect(wiring).toContain('type IOrderEventPayload as payload_orders_api_events')
    expect(wiring).toContain('countEvents as fold_orders_api_total')
    expect(wiring).toContain("new ResourceRead('orders-api.list'")
  })

  it('never turns a stream into a write call, for the built-in, tanstack and ahooks engines', async () => {
    for (const emit of ['', "emit: 'tanstack',", "emit: 'ahooks',"]) {
      /** Wiring for this engine. */
      const wiring = wiringOf((await emitProject(emit)).files)
      expect(wiring, emit).toContain('export const read_orders_api_events = new ResourceStream<')
      /** The command object effects receive. */
      const commands = wiring.slice(wiring.indexOf('export const resource_orders_api'))
      expect(commands, emit).toContain('advance')
      for (const op of ['events', 'latest', 'log', 'total']) {
        expect(commands, `${emit} ${op}`).not.toMatch(new RegExp(`\\b${op}\\s*:`))
        expect(wiring, `${emit} ${op}`).not.toMatch(
          new RegExp(`(useMutation|mutationFn|runResourceWrite)[^\\n]*op_orders_api_${op}\\b`)
        )
      }
    }
  })

  it('binds pages to the stream and leaves streams out of the effect context types', async () => {
    for (const emit of ['', "emit: 'tanstack',"]) {
      /** Emitted project. */
      const out = await emitProject(emit)
      /** Generated page module. */
      const page = [...out.files.entries()].find(([name]) => name.includes('home'))?.[1] ?? ''
      expect(page, emit).toContain('read_orders_api_events')
      expect(page, emit).toMatch(/useResourceSelect\(read_orders_api_events/)
      /** Generated project types. */
      const types = generateProjectTypes(out.project)
      /** Resource map entry of the resource. */
      const entry = types.slice(types.indexOf('"orders-api": {')).split('\n')[0] ?? ''
      expect(entry).toContain('"list"')
      expect(entry).toContain('"advance"')
      for (const op of ['events', 'latest', 'log', 'total']) expect(entry).not.toContain(`"${op}"`)
    }
  })
})
