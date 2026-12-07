/**
 * A server apart from any dev server (the hosted project endpoint) can still exchange focus and
 * activity with people through an agent channel it passes in: `graph_focus` is offered and reads
 * the channel's focus and what the person views, `preview_problems` reads the problems the preview
 * reported, and each tool call reports its activity to the channel. Without a channel the hosted
 * server offers no `graph_focus`, as before.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { IAgentChannel, IMcpActivityReport } from '../src/agent-report.ts'
import { handleMcpJsonRpcRequest } from '../src/mcp.ts'

/** Temporary project roots removed after each test. */
const roots: string[] = []

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

/** Project with one part and one page. */
function project(): string {
  /** Project root. */
  const root = mkdtempSync(join(tmpdir(), 'partom-mcp-channel-'))
  roots.push(root)
  /** Files by relative path. */
  const files: Record<string, string> = {
    'part.project.json': JSON.stringify({ org: 'acme', project: 'hosted' }),
    'parts/hero/index.tsx': `import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'Hero', props: { title: 'string' }, events: [] })\nexport function Hero() { return null }\n`,
    'pages/home.json': JSON.stringify({
      id: 'home',
      route: '/',
      root: { id: 'hero', part: 'hero', props: { title: 'Hi' } }
    })
  }
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true })
    writeFileSync(join(root, rel), text)
  }
  return root
}

/** Channel holding a focus on the hero node and recording reports. */
class RecordingChannel implements IAgentChannel {
  /** Reports received. */
  readonly reports: IMcpActivityReport[] = []
  /** Records one report. */
  report(activity: IMcpActivityReport): void {
    this.reports.push(activity)
  }
  /** The focus a person set on the hero node. */
  async focus() {
    return {
      ok: true,
      focus: { address: 'node:home/hero', addresses: ['node:home/hero'], ts: 1 },
      trail: [],
      viewing: { page: 'home', selected: ['node:home/hero'], ts: 2 }
    }
  }
  /** Cursors asked for problems. */
  readonly asked: number[] = []
  /** One problem the preview reported. */
  async problems(after: number) {
    this.asked.push(after)
    return {
      cursor: 1,
      items: [{ seq: 1, kind: 'app', message: 'HTTP 500', page: '/', ts: 3 }]
    }
  }
}

/** Parsed text of a tool result. */
function toolValue(res: unknown): Record<string, unknown> {
  /** Tool result content. */
  const content = (res as { result: { content: { text: string }[] } }).result.content
  return JSON.parse(content[0]?.text ?? '{}') as Record<string, unknown>
}

/** Tool names a hosted server offers with `channel`, or without one. */
async function offeredTools(channel?: IAgentChannel): Promise<string[]> {
  /** Tool list answer. */
  const res = (await handleMcpJsonRpcRequest(
    project(),
    { jsonrpc: '2.0', id: 1, method: 'tools/list' },
    { local: false, ...(channel ? { channel } : {}) }
  )) as { result: { tools: { name: string }[] } }
  return res.result.tools.map((tool) => tool.name)
}

describe('hosted agent channel', () => {
  it('offers graph_focus and preview_problems only with a channel', async () => {
    expect(await offeredTools()).not.toContain('graph_focus')
    expect(await offeredTools()).not.toContain('preview_problems')
    expect(await offeredTools(new RecordingChannel())).toContain('graph_focus')
    expect(await offeredTools(new RecordingChannel())).toContain('preview_problems')
  })

  it('reads what the person views and what the preview reported', async () => {
    /** Channel under test. */
    const channel = new RecordingChannel()
    /** Project root. */
    const root = project()
    /** Focus answer. */
    const focus = toolValue(
      await handleMcpJsonRpcRequest(
        root,
        { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'graph_focus' } },
        { local: false, readOnly: true, channel }
      )
    )
    expect(focus.viewing).toEqual({ page: 'home', selected: ['node:home/hero'], ts: 2 })
    /** Problems answer. */
    const problems = toolValue(
      await handleMcpJsonRpcRequest(
        root,
        {
          jsonrpc: '2.0',
          id: 2,
          method: 'tools/call',
          params: { name: 'preview_problems', arguments: { after: 0 } }
        },
        { local: false, readOnly: true, channel }
      )
    )
    expect(problems).toEqual({
      cursor: 1,
      items: [{ seq: 1, kind: 'app', message: 'HTTP 500', page: '/', ts: 3 }]
    })
    expect(channel.asked).toEqual([0])
    // Reading presence is not work on the project: it leaves no activity.
    expect(channel.reports).toEqual([])
  })

  it('reads the focus from the channel and reports tool calls to it', async () => {
    /** Channel under test. */
    const channel = new RecordingChannel()
    /** Project root. */
    const root = project()
    /** Focus answer. */
    const focus = toolValue(
      await handleMcpJsonRpcRequest(
        root,
        { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'graph_focus' } },
        { local: false, readOnly: true, channel }
      )
    )
    expect((focus.focus as { address: string }).address).toBe('node:home/hero')
    expect(Object.keys(focus.impacts as object)).toEqual(['node:home/hero'])
    await handleMcpJsonRpcRequest(
      root,
      {
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: { name: 'graph_node', arguments: { address: 'node:home/hero' } }
      },
      { local: false, readOnly: true, channel }
    )
    expect(channel.reports.map((r) => [r.tool, r.addresses])).toEqual([
      ['graph_node', ['node:home/hero']]
    ])
  })
})
