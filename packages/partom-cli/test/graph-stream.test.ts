/**
 * `partom graph resource <id>` and the MCP `graph_resource` tool list every operation of the
 * resource with its kind (`read`, `write`, `stream`); a stream also shows its fold and the tags it
 * invalidates, so an agent can tell a live feed from a request without opening the source.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildGraph, scanProject } from '@migaia/part-host'
import { executeCliGraphQuery } from '../src/codegen/graph-query.ts'
import { executeMcpTool } from '../src/mcp-tools.ts'

/** Temp project root. */
let root = ''

/** Project files by relative path. */
const FILES: Readonly<Record<string, string>> = {
  'part.project.json': JSON.stringify({ org: 'acme', project: 'stream-graph' }),
  'resources/orders-api.ts': `import { defineResource } from '@migaia/part-host'
export default defineResource({
  operations: { list: 'fetchOrders', advance: 'advanceOrder', events: 'openEvents' },
  reads: ['list'],
  streams: { events: { fold: 'append', maxItems: 50, invalidatesTags: ['orders'] } },
  tags: { list: ['orders'] }
})
export async function fetchOrders() { return [] }
export async function advanceOrder() {}
export function openEvents() { return { url: '/events', options: {} } }
`
}

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'partom-stream-graph-'))
  for (const [rel, text] of Object.entries(FILES)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true })
    writeFileSync(join(root, rel), text)
  }
})

afterAll(() => {
  rmSync(root, { recursive: true, force: true })
})

/** Operations every answer must list, in declaration order. */
const OPERATIONS = [
  { op: 'list', opKind: 'read', material: 'fetchOrders' },
  { op: 'advance', opKind: 'write', material: 'advanceOrder' },
  {
    op: 'events',
    opKind: 'stream',
    material: 'openEvents',
    fold: 'append',
    invalidatesTags: ['orders']
  }
]

describe('resource graph answers', () => {
  it('list operation kinds, fold and invalidated tags on the CLI', async () => {
    /** CLI answer. */
    const answer = executeCliGraphQuery(buildGraph(await scanProject(root)), 'resource', [
      'orders-api'
    ]) as { readonly operations: readonly Record<string, unknown>[] }
    expect(answer.operations).toEqual(OPERATIONS.map((o) => expect.objectContaining(o)))
    expect(answer.operations[0]).not.toHaveProperty('fold')
  })

  it('list the same operations through MCP graph_resource', async () => {
    /** MCP answer. */
    const answer = (await executeMcpTool(root, 'graph_resource', {
      address: 'resource:orders-api'
    })) as { readonly operations: readonly Record<string, unknown>[] }
    expect(answer.operations).toEqual(OPERATIONS.map((o) => expect.objectContaining(o)))
  })
})
