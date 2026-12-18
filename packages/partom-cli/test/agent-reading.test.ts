/**
 * What an agent gets when it reads the console's own project graph: every item the map shows has an
 * address the tools accept, contracts say what can be filled in, and answers stay small unless the
 * agent asks for everything.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { executeMcpTool, handleMcpJsonRpcRequest } from '../src/mcp.ts'

/** Console metadata project, read only. */
const ROOT = join(import.meta.dirname, '../../../apps/part-console/metadata')
/** Largest default answer of a graph query, in characters (about 3,000 tokens). */
const BRIEF_LIMIT = 12_000
/** Map panel button whose press writes a store most of the console reads. */
const BUTTON = 'node:fragment:project-graph-inspector/project-graph-inspector-open-editor'

/** Answer of tool `name` without an agent channel. */
async function tool(name: string, args: Record<string, unknown>): Promise<any> {
  return executeMcpTool(ROOT, name, args, null)
}

describe('an agent reads the project graph', () => {
  it('accepts the address of one item of every kind on the map', async () => {
    /** Generated graph the project map draws. */
    const graph = JSON.parse(
      readFileSync(
        join(import.meta.dirname, '../../../apps/part-console/src/generated/graph.json'),
        'utf8'
      )
    ) as { readonly nodes: readonly { readonly key: string; readonly kind: string }[] }
    /** First item of each kind. */
    const samples = new Map<string, string>()
    for (const node of graph.nodes) if (!samples.has(node.kind)) samples.set(node.kind, node.key)
    /** Kinds whose item a query refuses, with the refusal. */
    const refused: string[] = []
    for (const [kind, address] of samples) {
      try {
        const impact = await tool('graph_impact', { address })
        if (impact?.target?.key !== address) refused.push(`${kind}: ${address} not resolved`)
        await tool('contract_get', { address })
      } catch (error) {
        refused.push(`${kind}: ${(error as Error).message}`)
      }
    }
    expect(refused).toEqual([])
  }, 120_000)

  it('tells what a fragment takes and what its slot is for', async () => {
    const fragment = await tool('contract_get', { address: 'fragment:shadcn:multi-select' })
    expect(fragment.config.props.triggerLabel).toBe('string')
    expect(fragment.config.slots.selectedTags.description).toContain('badges')
    const slot = await tool('contract_get', { address: 'slot:shadcn:multi-select#selectedTags' })
    expect(slot).toMatchObject({
      kind: 'slot',
      owner: 'fragment:shadcn:multi-select',
      config: { required: false }
    })
  })

  it('gives a page node its own config and the contract of its part', async () => {
    const node = await tool('contract_get', { address: BUTTON })
    expect(node.config.part).toBe('shadcn:button')
    expect(node.config.on.press).toBeDefined()
    expect(node.io.props.properties.variant.enum).toContain('secondary')
  })

  it('finds fragments and slots by name, the best match first', async () => {
    const found = await tool('graph_find', { query: 'multi-select' })
    expect(found.items[0].address).toBe('fragment:shadcn:multi-select')
    expect(found.items.map((i: { address: string }) => i.address)).toContain(
      'slot:shadcn:multi-select#selectedTags'
    )
  })

  it.each([
    ['graph_overview', {}],
    ['graph_trace', { address: `${BUTTON}#on.press` }],
    ['graph_impact', { address: 'store:ui' }],
    ['graph_impact', { address: 'part:shadcn:button' }],
    ['graph_node', { address: BUTTON }],
    ['graph_part', { address: 'part:shadcn:stack' }],
    ['graph_store', { address: 'store:ui' }],
    ['graph_resource', { address: 'resource:catalog' }],
    ['graph_find', { query: 'project' }],
    ['catalog_units', {}],
    ['catalog_parts', {}]
  ] as const)(
    'answers %s %j briefly',
    async (name, args) => {
      const response = await handleMcpJsonRpcRequest(
        ROOT,
        { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } },
        { local: false }
      )
      /** Text the agent receives. */
      const text = (response!.result as { content: { text: string }[] }).content[0].text
      expect(text.length).toBeLessThan(BRIEF_LIMIT)
    },
    60_000
  )

  it('says how much a brief answer left out and gives it all on request', async () => {
    const args = { address: 'part:shadcn:button' }
    const brief = await tool('graph_part', args)
    const full = await tool('graph_part', { ...args, detail: 'full' })
    expect(brief.omitted.instances).toBe(full.instances.length - brief.instances.length)
    expect(full.instances.length).toBeGreaterThan(brief.instances.length)
    expect(full.omitted).toBeUndefined()
  }, 60_000)

  it('names the pages an event reaches and how many nodes react per page or fragment', async () => {
    const trace = await tool('graph_trace', { address: `${BUTTON}#on.press` })
    expect(trace.affectedPages).toContain('workspaces-projects')
    expect(trace.affectedNodesIn['fragment:project-graph-inspector']).toBeGreaterThan(0)
    expect(trace.effects[0].effect.key).toBe('effect:open-editor')
  }, 60_000)

  it('shows a tried edit as changed lines, not as two whole files', async () => {
    const tried = await tool('edit_node', {
      address: BUTTON,
      command: 'set-prop',
      payload: { name: 'variant', value: 'ghost' },
      dryRun: true
    })
    expect(tried.diffs).toHaveLength(1)
    expect(tried.diffs[0].before).toBeUndefined()
    expect(tried.diffs[0].diff).toMatch(/^-.*"secondary"/m)
    expect(tried.diffs[0].diff).toMatch(/^\+.*"ghost"/m)
    expect(JSON.stringify(tried).length).toBeLessThan(BRIEF_LIMIT)
  }, 60_000)
})
