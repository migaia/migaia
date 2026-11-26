import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { main } from '../src/cli.ts'
import { handleMcpJsonRpcRequest, MCP_TOOL_DEFS } from '../src/mcp.ts'
import { generateProjectSkill } from '../src/skill-gen.ts'

/** Temporary project directories cleaned up after each test case. */
const tempDirs: string[] = []

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** Parses the JSON text payload returned by an MCP `tools/call` JSON-RPC response. */
function parseMcpToolPayload(res: Awaited<ReturnType<typeof handleMcpJsonRpcRequest>>): unknown {
  expect(res).toBeDefined()
  expect(res?.error).toBeUndefined()
  /** MCP tool response content block. */
  const result = res?.result as {
    readonly isError?: boolean
    readonly content: readonly { readonly type: string; readonly text: string }[]
  }
  expect(result.isError).not.toBe(true)
  return JSON.parse(result.content[0].text)
}

/** Creates a complete project with store, derive, effect, part, and page for MCP & skill tests. */
function createTraceableProject(): string {
  /** Temporary project root. */
  const root = mkdtempSync(join(tmpdir(), 'partom-mcp-skill-'))
  tempDirs.push(root)
  mkdirSync(join(root, 'stores'), { recursive: true })
  mkdirSync(join(root, 'derives'), { recursive: true })
  mkdirSync(join(root, 'effects'), { recursive: true })
  mkdirSync(join(root, 'parts', 'panel'), { recursive: true })
  mkdirSync(join(root, 'pages'), { recursive: true })

  writeFileSync(
    join(root, 'part.project.json'),
    JSON.stringify({ org: 'acme', project: 'orders', title: 'Orders Console' })
  )
  writeFileSync(
    join(root, 'stores', 'orders.ts'),
    `import { defineStore } from '@migaia/part-host'\nexport default defineStore({ initial: 'initial' })\nexport const initial = { status: 'all', items: [] }\n`
  )
  writeFileSync(
    join(root, 'derives', 'visible-orders.ts'),
    `import { defineDerive } from '@migaia/part-host'\nexport default defineDerive({ reads: ['orders'], compute: 'compute' })\nexport function compute(s: { orders: { items: unknown[] } }) { return s.orders.items }\n`
  )
  writeFileSync(
    join(root, 'effects', 'apply-filter.ts'),
    `import { defineEffect } from '@migaia/part-host'\nexport default defineEffect({ run: 'applyFilter', reads: ['orders'], writes: ['orders'], resources: [] })\nexport function applyFilter() {}\n`
  )
  writeFileSync(
    join(root, 'parts', 'panel', 'index.tsx'),
    `import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'Panel', props: { title: 'string', rows: 'any' }, events: ['onClick'], container: true })\nexport function Panel(props: { children?: unknown }) { return props.children ?? null }\n`
  )
  writeFileSync(
    join(root, 'pages', 'orders.json'),
    JSON.stringify({
      id: 'orders',
      route: '/orders',
      root: {
        id: 'orders-root',
        part: 'panel',
        props: { title: 'Orders' },
        children: [
          {
            id: 'filter-btn',
            part: 'panel',
            props: { title: 'Filter Pending' },
            on: { onClick: 'apply-filter' }
          },
          {
            id: 'orders-list',
            part: 'panel',
            bind: { rows: { derive: 'visible-orders' } }
          }
        ]
      }
    })
  )
  return root
}

describe('MCP JSON-RPC graph_trace & edit_node plus generated project skill commands', () => {
  it('traces event -> effect -> store -> derive -> nodes via MCP and applies edit_node to regenerated output', async () => {
    /** Temporary traceable project root. */
    const root = createTraceableProject()
    /** Output directory for generated TSX files. */
    const outDir = join(root, '.generated')

    // 1. Handshake & tool listing over JSON-RPC 2.0
    const initRes = await handleMcpJsonRpcRequest(root, {
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize'
    })
    expect(initRes).toBeDefined()
    const initResult = initRes!.result as { readonly serverInfo: { readonly name: string } }
    expect(initResult.serverInfo.name).toBe('partom-mcp')

    const listRes = await handleMcpJsonRpcRequest(root, {
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/list'
    })
    expect(listRes).toBeDefined()
    const tools = (listRes!.result as { readonly tools: readonly { readonly name: string }[] })
      .tools
    expect(tools.length).toBe(MCP_TOOL_DEFS.length)
    expect(tools.map((t) => t.name)).toContain('graph_trace')
    expect(tools.map((t) => t.name)).toContain('edit_node')

    // 2. Call graph_trace for filter-btn.onClick using unified `address` -> returns full causal chain + file paths
    const traceRes = await handleMcpJsonRpcRequest(root, {
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: {
        name: 'graph_trace',
        arguments: { address: 'node:orders/filter-btn#on.onClick' }
      }
    })
    const traceText = JSON.stringify(parseMcpToolPayload(traceRes))
    expect(traceText).toContain('apply-filter')
    expect(traceText).toContain('effects/apply-filter.ts')
    expect(traceText).toContain('orders')
    expect(traceText).toContain('visible-orders')
    expect(traceText).toContain('orders-list')

    // 3. Call edit_node (set-prop) with unified `address` -> updates page JSON on disk and regenerates output cleanly
    const editRes = await handleMcpJsonRpcRequest(root, {
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: {
        name: 'edit_node',
        arguments: {
          address: 'node:orders/filter-btn',
          command: 'set-prop',
          payload: {
            name: 'title',
            value: 'Filter Shipped'
          }
        }
      }
    })
    const editPayload = parseMcpToolPayload(editRes) as { readonly changed?: boolean }
    expect(editPayload).toBeDefined()

    /** Persisted page JSON updated by MCP `edit_node`. */
    const savedPage = JSON.parse(readFileSync(join(root, 'pages', 'orders.json'), 'utf8')) as {
      readonly root: {
        readonly children: readonly { readonly props?: { readonly title?: string } }[]
      }
    }
    expect(savedPage.root.children[0].props?.title).toBe('Filter Shipped')

    // Regenerate TSX and verify the updated prop appears immediately in emitted output
    expect(await main(['generate', '--project', root, '--out', outDir])).toBe(0)
    /** Generated orders page TSX file. */
    const generatedPageFile = join(outDir, 'pages', 'orders.tsx')
    expect(existsSync(generatedPageFile)).toBe(true)
    expect(readFileSync(generatedPageFile, 'utf8')).toContain('Filter Shipped')
  })

  it('generates project SKILL.md whose listed CLI and MCP commands all execute cleanly', async () => {
    /** Temporary traceable project root. */
    const root = createTraceableProject()
    /** Output directory used when executing the generated `partom generate` command. */
    const outDir = join(root, '.generated-skill')

    /** Generated project skill markdown from `partom skill`. */
    const markdown = await generateProjectSkill(root)
    expect(markdown).toContain('acme/orders')
    expect(markdown).toContain('partom check --project acme/orders')
    expect(markdown).toContain('partom generate --project acme/orders')
    expect(markdown).toContain('partom graph --project acme/orders overview')
    expect(markdown).toContain('partom edit --project acme/orders')
    expect(markdown).toContain('partom mcp --project acme/orders')

    // Execute every command listed in the generated skill doc against `root`
    expect(await main(['check', '--project', root])).toBe(0)
    expect(await main(['generate', '--project', root, '--out', outDir])).toBe(0)
    expect(await main(['graph', 'overview', '--project', root])).toBe(0)
    expect(
      await main([
        'edit',
        'set-prop',
        JSON.stringify({
          page: 'orders',
          nodeId: 'orders-root',
          name: 'title',
          value: 'Orders Updated'
        }),
        '--project',
        root
      ])
    ).toBe(0)
    const mcpCheck = await handleMcpJsonRpcRequest(root, {
      jsonrpc: '2.0',
      id: 10,
      method: 'tools/call',
      params: { name: 'project_check', arguments: {} }
    })
    const checkResult = parseMcpToolPayload(mcpCheck) as { readonly ok: boolean }
    expect(checkResult.ok).toBe(true)
  })
})
