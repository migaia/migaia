/**
 * The binding picker lists a stream operation by its snapshot: `status`, `connection.state` and
 * `data`, where `data` has the shape the fold produces (a list of events for `append`, the payload
 * for `replace`, the fold's return for a custom fold). Read operations keep their old entries.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  bindingShape,
  bindingSourceUnits,
  listBindingSources,
  projectUnitTypes,
  scanProject,
  type IBindingSourceGroup,
  type IPageNode
} from '../src/index.ts'

/** Temp project root. */
let root = ''
/** Source groups of the page node. */
let groups: readonly IBindingSourceGroup[] = []
/** Unit types of the project. */
let unitTypes: ReturnType<typeof projectUnitTypes> = {}

/** Project files by relative path. */
const FILES: Readonly<Record<string, string>> = {
  'part.project.json': JSON.stringify({ org: 'acme', project: 'stream-sources' }),
  'resources/orders-api.ts': `import { defineResource } from '@migaia/part-host'
export type IOrderEventPayload = { readonly id: string; readonly status: string }
export default defineResource({
  operations: { list: 'fetchOrders', events: 'openEvents', latest: 'openEvents', log: 'openEvents' },
  reads: ['list'],
  streams: {
    events: { payload: 'IOrderEventPayload', fold: 'append', maxItems: 50 },
    latest: { payload: 'IOrderEventPayload', fold: 'replace' },
    log: { fold: 'appendLine', parse: 'text' }
  }
})
export async function fetchOrders(): Promise<IOrderEventPayload[]> { return [] }
export function openEvents() { return { url: '/events', options: {} } }
export function appendLine(prev: string | undefined, event: { data: string }): string { return (prev ?? '') + event.data }
`,
  'parts/box/index.tsx': `import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'Box', props: { text: 'string' }, events: [] })\nexport function Box() { return null }\n`,
  'pages/home.json': JSON.stringify({
    id: 'home',
    route: '/',
    root: { id: 'home-box', part: 'box' }
  })
}

beforeAll(async () => {
  root = mkdtempSync(join(tmpdir(), 'part-stream-sources-'))
  for (const [rel, text] of Object.entries(FILES)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true })
    writeFileSync(join(root, rel), text)
  }
  /** Scanned project. */
  const project = await scanProject(root)
  unitTypes = projectUnitTypes(project)
  groups =
    listBindingSources({
      units: bindingSourceUnits(project),
      unitTypes,
      page: project.pages.find((p) => p.id === 'home') as { root: IPageNode },
      nodeId: 'home-box'
    }) ?? []
})

afterAll(() => {
  rmSync(root, { recursive: true, force: true })
})

/** Every entry of `groups` by label, children included. */
function entries(): Map<string, { readonly type: string; readonly binding: unknown }> {
  /** Entries by label. */
  const out = new Map<string, { readonly type: string; readonly binding: unknown }>()
  /** Entries still to visit. */
  const stack = groups.flatMap((g) => g.entries)
  while (stack.length > 0) {
    /** Entry being visited. */
    const entry = stack.pop() as (typeof stack)[number]
    out.set(entry.label, { type: entry.type, binding: entry.binding })
    for (const child of entry.children ?? []) stack.push(child)
  }
  return out
}

describe('stream operation sources', () => {
  it('offer status and connection state with their value sets', () => {
    /** Entries by label. */
    const all = entries()
    expect(all.get('resource:orders-api.events.status')).toEqual({
      type: "'loading' | 'ready' | 'error'",
      binding: { resource: 'orders-api.events', select: 'status' }
    })
    expect(all.get('resource:orders-api.events.connection.state')).toEqual({
      type: "'connecting' | 'open' | 'reconnecting' | 'closed'",
      binding: { resource: 'orders-api.events', select: 'connection.state' }
    })
  })

  it('type data as an event list for append, the payload for replace, the fold result otherwise', () => {
    /** Entries by label. */
    const all = entries()
    expect(all.get('resource:orders-api.events.data')).toEqual({
      type: 'IStreamEvent[]',
      binding: { resource: 'orders-api.events', select: 'data' }
    })
    expect(all.get('resource:orders-api.events.data[].data.status')?.type).toBe('string')
    expect(all.get('resource:orders-api.latest.data')?.type).toBe('IOrderEventPayload')
    expect(all.get('resource:orders-api.latest.data.status')).toEqual({
      type: 'string',
      binding: { resource: 'orders-api.latest', select: 'data.status' }
    })
    expect(all.get('resource:orders-api.log.data')?.type).toBe('string')
  })

  it('give a binding to status or connection state the same value set as its entry', () => {
    expect(
      bindingShape({ unitTypes }, { resource: 'orders-api.events', select: 'status' })
    ).toEqual({ kind: 'union', text: "'loading' | 'ready' | 'error'" })
    expect(
      bindingShape({ unitTypes }, { resource: 'orders-api.events', select: 'connection.state' })
    ).toEqual({ kind: 'union', text: "'connecting' | 'open' | 'reconnecting' | 'closed'" })
    expect(bindingShape({ unitTypes }, { resource: 'orders-api.latest.data.status' })).toEqual({
      kind: 'string'
    })
  })

  it('leave read operations as before', () => {
    /** Entries by label. */
    const all = entries()
    expect(all.get('resource:orders-api.list')).toEqual({
      type: 'IOrderEventPayload[]',
      binding: { resource: 'orders-api.list' }
    })
    expect(all.has('resource:orders-api.list.status')).toBe(false)
  })
})
