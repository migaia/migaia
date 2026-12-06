/**
 * Page node `agent` declarations: a valid declaration passes the check; each misuse (empty or
 * non-string `events`, an event the node has no steps for, a `describe` that is neither text nor
 * `$t`) is reported once with `AGENT_EVENT_INVALID` at the page file. Every declared event gets a
 * kind from its steps (`write` when they call an effect or resource or change a store, nested
 * branches included; `ui` otherwise), and graph nodes and `graph_node` carry the declaration.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  agentEventKind,
  buildGraph,
  checkProject,
  HostErrorCode,
  queryNode,
  scanProject,
  type IEventChain
} from '../src/index.ts'

/** Temp project roots removed after each test. */
const roots: string[] = []

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

/** Box node handling `press` (a resource write) and `hover` (navigation only), with `agent`. */
function box(agent: unknown): Record<string, unknown> {
  return {
    id: 'home-box',
    part: 'box',
    on: {
      press: { steps: [{ resource: 'orders-api.advance', args: { id: 'o1' } }] },
      hover: { steps: [{ navigate: '/orders' }] }
    },
    ...(agent === undefined ? {} : { agent })
  }
}

/** Creates a project whose home page root is `root`. */
function project(root: Record<string, unknown>): string {
  /** Fresh project root. */
  const dir = mkdtempSync(join(tmpdir(), 'part-agent-config-'))
  roots.push(dir)
  /** Project files by relative path. */
  const files: Record<string, string> = {
    'part.project.json': JSON.stringify({ org: 'acme', project: 'agent' }),
    'resources/orders-api.ts': `import { defineResource } from '@migaia/part-host'\nexport default defineResource({ operations: { advance: 'advanceOrder' } })\nexport async function advanceOrder(): Promise<void> {}\n`,
    'parts/box/index.tsx': `import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'Box', props: { text: 'string' }, events: ['press', 'hover'], container: true })\nexport function Box() { return null }\n`,
    'pages/home.json': JSON.stringify({ id: 'home', route: '/', root })
  }
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, rel)), { recursive: true })
    writeFileSync(join(dir, rel), text)
  }
  return dir
}

/** `AGENT_EVENT_INVALID` findings of the project at `root`, with their file. */
async function agentFindings(root: string): Promise<{ path: string; message: string }[]> {
  return checkProject(await scanProject(root))
    .filter((f) => f.message.includes(`[${HostErrorCode.AGENT_EVENT_INVALID}]`))
    .map((f) => ({ path: f.path, message: f.message }))
}

describe('agent declarations', () => {
  it('pass the check with text or $t descriptions', async () => {
    expect(await agentFindings(project(box({ events: ['press'], describe: 'Advance' })))).toEqual(
      []
    )
    expect(
      await agentFindings(project(box({ events: ['press', 'hover'], describe: { $t: 'a:b' } })))
    ).toEqual([])
  })

  it.each([
    ['empty events', { events: [] }],
    ['events that are not strings', { events: [1] }],
    ['events that are not a list', { events: 'press' }],
    ['a repeated event', { events: ['press', 'press'] }],
    ['an inherited name used as an event', { events: ['constructor'] }],
    ['an event with no steps on the node', { events: ['click'] }],
    ['a describe that is neither text nor $t', { events: ['press'], describe: 3 }]
  ])('report %s once at the page file', async (_label, agent) => {
    expect(await agentFindings(project(box(agent)))).toEqual([
      { path: 'pages/home.json', message: expect.any(String) }
    ])
  })
})

describe('agent event kinds', () => {
  it.each([
    [{ steps: [{ effect: 'order-actions' }] }, 'write'],
    [{ steps: [{ resource: 'orders-api.advance' }] }, 'write'],
    [{ steps: [{ set: { store: 'ui', select: 'theme' }, value: 'dark' }] }, 'write'],
    [{ steps: [{ dispatch: { store: 'ui', type: 'x' } }] }, 'write'],
    [{ steps: [{ patch: { store: 'ui', ops: [] } }] }, 'write'],
    [JSON.parse('{"steps":[{"when":true,"then":[{"effect":"order-actions"}]}]}'), 'write'],
    [{ steps: [{ navigate: '/orders' }, { theme: 'dark' }] }, 'ui']
  ])('of %j is %s', (chain, kind) => {
    expect(agentEventKind(chain as unknown as IEventChain)).toBe(kind)
  })

  it('reach graph nodes and graph_node', async () => {
    /** Graph of a project with a declared node. */
    const graph = buildGraph(
      await scanProject(project(box({ events: ['press', 'hover'], describe: 'Advance' })))
    )
    /** Page node in the graph. */
    const node = graph.nodes.find((n) => n.key === 'node:home/home-box')
    expect(node?.agentEvents).toEqual([
      { event: 'press', kind: 'write' },
      { event: 'hover', kind: 'ui' }
    ])
    expect(queryNode(graph, 'home', 'home-box')?.agent).toEqual({
      events: [
        { event: 'press', kind: 'write' },
        { event: 'hover', kind: 'ui' }
      ],
      describe: 'Advance'
    })
  })
})
