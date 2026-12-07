/**
 * End-to-end stdio `partom mcp` scenario test against an isolated clone of
 * `examples/product-admin`.
 */
import { spawn } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { generateProjectSkill } from '../src/skill-gen.ts'

/** Workspace root directory. */
const REPO_ROOT = resolve(import.meta.dirname, '../../..')
/** CLI TypeScript entrypoint executed via `bun` in a real child process over stdio. */
const CLI_ENTRY = join(REPO_ROOT, 'packages/partom-cli/src/cli.ts')
/** Canonical `examples/product-admin` directory cloned into temp workspaces per test. */
const EXAMPLE_DIR = join(REPO_ROOT, 'examples/product-admin')

/** Temporary directories removed after each test. */
const tempDirs: string[] = []

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/**
 * Sends a batch of JSON-RPC requests over stdio to `partom mcp --project <root>` and parses
 * responses.
 */
function runStdioMcpBatch(
  projectRoot: string,
  requests: readonly Record<string, unknown>[]
): Promise<readonly Record<string, unknown>[]> {
  return new Promise((resolveDone, rejectDone) => {
    const child = spawn('bun', [CLI_ENTRY, 'mcp', '--project', projectRoot], {
      cwd: REPO_ROOT,
      stdio: ['pipe', 'pipe', 'pipe']
    })
    let stdout = ''
    let stderr = ''
    child.stdout.setEncoding('utf8')
    child.stderr.setEncoding('utf8')
    child.stdout.on('data', (chunk: string) => {
      stdout += chunk
    })
    child.stderr.on('data', (chunk: string) => {
      stderr += chunk
    })
    child.on('error', rejectDone)
    child.on('close', (code) => {
      if (code !== 0) {
        rejectDone(new Error(`partom mcp exited with ${code}: ${stderr}`))
        return
      }
      const lines = stdout
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => l.length > 0)
      resolveDone(lines.map((l) => JSON.parse(l) as Record<string, unknown>))
    })
    for (const req of requests) {
      child.stdin.write(`${JSON.stringify(req)}\n`)
    }
    child.stdin.end()
  })
}

/** Extracts the parsed JSON payload from a `tools/call` MCP response. */
function parseToolJson(res: Record<string, unknown>): Record<string, unknown> {
  const result = res.result as { content: { text: string }[]; isError?: boolean }
  return JSON.parse(result.content[0].text) as Record<string, unknown>
}

describe('live stdio partom mcp scenario against examples/product-admin', () => {
  it('proves locate, unknown-address suggestions, catalog pagination, contract edit, rename, findings+fix, resources, and compact skill', async () => {
    const tempRoot = mkdtempSync(join(tmpdir(), 'partom-mcp-scenario-'))
    tempDirs.push(tempRoot)
    const projRoot = join(tempRoot, 'product-admin')
    cpSync(EXAMPLE_DIR, projRoot, {
      recursive: true,
      filter: (src) => !src.includes('node_modules') && !src.includes('.generated')
    })
    // Also copy sibling `examples/ui-lib` so relative library refs resolve identically.
    cpSync(join(REPO_ROOT, 'examples/ui-lib'), join(tempRoot, 'ui-lib'), {
      recursive: true,
      filter: (src) => !src.includes('node_modules') && !src.includes('.generated')
    })

    // 1. Live stdio batch: initialize, locate, unknown-address error, catalog pagination, resources, dryRun create_unit.
    const responses = await runStdioMcpBatch(projRoot, [
      { jsonrpc: '2.0', id: 1, method: 'initialize', params: {} },
      {
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: { name: 'graph_find', arguments: { query: 'order-status' } }
      },
      {
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: { name: 'graph_part', arguments: { address: 'part:shadcn:button' } }
      },
      {
        jsonrpc: '2.0',
        id: 4,
        method: 'tools/call',
        params: { name: 'graph_store', arguments: { address: 'store:nope-missing' } }
      },
      {
        jsonrpc: '2.0',
        id: 5,
        method: 'tools/call',
        params: { name: 'catalog_parts', arguments: { limit: 5 } }
      },
      { jsonrpc: '2.0', id: 6, method: 'resources/list', params: {} },
      {
        jsonrpc: '2.0',
        id: 7,
        method: 'resources/read',
        params: { uri: 'partom://types' }
      },
      {
        jsonrpc: '2.0',
        id: 8,
        method: 'tools/call',
        params: {
          name: 'create_unit',
          arguments: {
            address: 'effect:agent-probe',
            config: { reads: ['orders-view'], writes: [], resources: [] },
            dryRun: true
          }
        }
      },
      {
        jsonrpc: '2.0',
        id: 9,
        method: 'tools/call',
        params: {
          name: 'create_unit',
          arguments: {
            address: 'effect:agent-probe',
            config: { reads: ['orders-view'], writes: [], resources: [] }
          }
        }
      }
    ])

    // Initialize advertises tools, resources, prompts.
    const initCaps = (responses[0].result as { capabilities: Record<string, unknown> }).capabilities
    expect(initCaps.tools).toBeDefined()
    expect(initCaps.resources).toBeDefined()
    expect(initCaps.prompts).toBeDefined()

    // Locate: finds orders table status cell node with exact file, line, and JSON pointer.
    const findData = parseToolJson(responses[1]) as {
      items: { address: string; loc: { file: string; line: number; pointer?: string } }[]
    }
    const statusHit = findData.items.find((i) => i.address === 'node:orders/order-status')
    expect(statusHit).toBeDefined()
    expect(statusHit?.loc.line).toBeGreaterThan(1)
    expect(statusHit?.loc.pointer).toContain('/root/children/')

    // Plugin part outside the cloned project is named by its package (no `../` path that climbs
    // out of the project), and that package path names a real file.
    const btnData = parseToolJson(responses[2]) as { part: { loc?: { file: string } } }
    /** Package-anchored location of the plugin part. */
    const btnFile = btnData.part.loc?.file ?? ''
    expect(btnFile.startsWith('@migaia/part-plugin-shadcn/')).toBe(true)
    expect(
      existsSync(
        join(
          REPO_ROOT,
          'packages/part-plugin-shadcn',
          btnFile.slice('@migaia/part-plugin-shadcn/'.length)
        )
      )
    ).toBe(true)

    // Unknown address returns isError + coded UNKNOWN_ADDRESS + suggestions.
    const errResult = responses[3].result as { isError?: boolean; content: { text: string }[] }
    expect(errResult.isError).toBe(true)
    const errPayload = JSON.parse(errResult.content[0].text) as {
      code: string
      suggestions: string[]
    }
    expect(errPayload.code).toBe('UNKNOWN_ADDRESS')
    expect(errPayload.suggestions.length).toBeGreaterThan(0)

    // Catalog paginates with limit & nextCursor.
    const catData = parseToolJson(responses[4]) as { items: unknown[]; nextCursor?: string }
    expect(catData.items).toHaveLength(5)
    expect(catData.nextCursor).toBe('5')

    // Resources list & read partom://types.
    const resList = (responses[5].result as { resources: { uri: string }[] }).resources
    expect(resList.some((r) => r.uri === 'partom://types')).toBe(true)
    const typesText = (responses[6].result as { contents: { text: string }[] }).contents[0].text
    expect(typesText).toContain('IProjectEffectContext')

    // dryRun create_unit returns added diff without writing; real create_unit writes typed stub.
    const dryData = parseToolJson(responses[7]) as { dryRun: boolean; diffs: { file: string }[] }
    expect(dryData.dryRun).toBe(true)
    expect(dryData.diffs.some((d) => d.file === 'effects/agent-probe.ts')).toBe(true)
    expect(existsSync(join(projRoot, 'effects/agent-probe.ts'))).toBe(true)

    // 2. Seed undeclared store access in effects/agent-probe.ts -> project_check returns code/loc/fix -> apply fix -> clean!
    writeFileSync(
      join(projRoot, 'effects/agent-probe.ts'),
      `import { defineEffect } from '@migaia/part-host'
export function run(ctx: any) { return ctx.stores['orders-view'].get() }
export default defineEffect({ run: 'run', reads: [], writes: [], resources: [] })
`,
      'utf8'
    )
    const driftRes = await runStdioMcpBatch(projRoot, [
      {
        jsonrpc: '2.0',
        id: 10,
        method: 'tools/call',
        params: { name: 'project_check', arguments: { address: 'effect:agent-probe' } }
      }
    ])
    const driftData = parseToolJson(driftRes[0]) as {
      ok: boolean
      findings: {
        code?: string
        loc?: { line: number }
        fix?: { command: string; payload: Record<string, unknown> }
      }[]
    }
    expect(driftData.ok).toBe(false)
    const driftFinding = driftData.findings.find((f) => f.code === 'CONTRACT_DRIFT')
    expect(driftFinding?.loc?.line).toBeGreaterThan(0)
    expect(driftFinding?.fix).toBeDefined()

    // Apply mechanical fix via edit_unit_config + rename store:orders-view -> store:orders-board.
    const fixAndRenameRes = await runStdioMcpBatch(projRoot, [
      {
        jsonrpc: '2.0',
        id: 11,
        method: 'tools/call',
        params: { name: 'edit_unit_config', arguments: driftFinding!.fix!.payload }
      },
      {
        jsonrpc: '2.0',
        id: 12,
        method: 'tools/call',
        params: { name: 'project_check', arguments: { address: 'effect:agent-probe' } }
      },
      {
        jsonrpc: '2.0',
        id: 13,
        method: 'tools/call',
        params: {
          name: 'rename',
          arguments: { address: 'store:orders-view', to: 'store:orders-board' }
        }
      },
      {
        jsonrpc: '2.0',
        id: 14,
        method: 'tools/call',
        params: { name: 'project_check', arguments: {} }
      }
    ])
    expect(parseToolJson(fixAndRenameRes[1]).ok).toBe(true)
    expect(parseToolJson(fixAndRenameRes[2]).ok).toBe(true)
    expect(readFileSync(join(projRoot, 'pages/orders.json'), 'utf8')).toContain('orders-board')
    expect(parseToolJson(fixAndRenameRes[3]).ok).toBe(true)

    // 3. Skill stays compact (< 4000 bytes) and documents workflow without dumping every unit.
    const skill = await generateProjectSkill(projRoot)
    expect(skill.length).toBeLessThan(4000)
    expect(skill).toContain('Canonical Address Grammar')
    expect(skill).toContain('Progressive-Disclosure Workflow')
    expect(skill).toContain('graph_find')
  }, 45_000)
})
