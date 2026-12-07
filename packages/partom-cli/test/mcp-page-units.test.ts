/**
 * The agent adds and deletes pages through MCP like any unit: `create_unit` with `page:<id>` (and a
 * `route`/`title` config) writes a page the project graph lists, and `remove_unit` deletes it
 * again. Both tools tell the agent that pages are addressed this way.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { executeMcpTool, MCP_TOOL_DEFS } from '../src/mcp.ts'

/** Temporary project roots removed after each test. */
const roots: string[] = []

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

/** Project root with the single page `home`. */
function onePageProject(): string {
  /** Project root. */
  const root = mkdtempSync(join(tmpdir(), 'mcp-page-units-'))
  roots.push(root)
  mkdirSync(join(root, 'pages'), { recursive: true })
  writeFileSync(join(root, 'part.project.json'), JSON.stringify({ org: 'acme', project: 'shop' }))
  writeFileSync(
    join(root, 'pages/home.json'),
    JSON.stringify({ id: 'home', route: '/', root: { id: 'home-root', part: 'shadcn:stack' } })
  )
  return root
}

/** Page ids the agent's overview lists. */
async function pageIds(root: string): Promise<string[]> {
  /** Overview. */
  const overview = (await executeMcpTool(root, 'graph_overview', {}, null)) as {
    readonly surfaces: { readonly pages: readonly string[] }
  }
  return [...overview.surfaces.pages].sort()
}

describe('pages through MCP', () => {
  it('creates and removes a page by its address', async () => {
    /** Project root. */
    const root = onePageProject()
    await executeMcpTool(
      root,
      'create_unit',
      { address: 'page:promo', config: { route: '/promo', title: 'Promo' } },
      null
    )
    expect(await pageIds(root)).toEqual(['home', 'promo'])
    await executeMcpTool(root, 'remove_unit', { address: 'page:promo' }, null)
    expect(await pageIds(root)).toEqual(['home'])
  })

  it('tells the agent pages are created and removed by address', () => {
    /** Descriptions of create_unit and remove_unit. */
    const [create, remove] = ['create_unit', 'remove_unit'].map(
      (name) => MCP_TOOL_DEFS.find((tool) => tool.name === name)?.description
    )
    expect(create).toContain('page:<id>')
    expect(remove).toContain('page')
  })
})
