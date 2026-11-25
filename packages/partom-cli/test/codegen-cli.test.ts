import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { main } from '../src/cli.ts'
import { extractPartToDir } from '../src/extract.ts'
import { executeMcpTool } from '../src/mcp.ts'
import { generateProjectSkill } from '../src/skill-gen.ts'

/** Temp directories cleaned up after each test case. */
const tempDirs: string[] = []

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** Creates a minimal valid Tianshu project for CLI tests. */
function makeSampleProject(): string {
  /** Temporary project root. */
  const root = mkdtempSync(join(tmpdir(), 'partom-cli-test-'))
  tempDirs.push(root)
  mkdirSync(join(root, 'stores'), { recursive: true })
  mkdirSync(join(root, 'parts', 'box'), { recursive: true })
  mkdirSync(join(root, 'pages'), { recursive: true })
  writeFileSync(join(root, 'part.project.json'), JSON.stringify({ org: 'acme', project: 'demo' }))
  writeFileSync(
    join(root, 'stores', 'counter.ts'),
    `import { defineStore } from '@migaia/part-host'\nexport default defineStore({ initial: 'initial' })\nexport const initial = { count: 0 }\n`
  )
  writeFileSync(
    join(root, 'parts', 'box', 'index.tsx'),
    `import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'Box', props: { title: 'string' }, events: [], container: true })\nexport function Box(props: any) { return props.children ?? null }\n`
  )
  writeFileSync(
    join(root, 'pages', 'home.json'),
    JSON.stringify({
      id: 'home',
      route: '/',
      root: { id: 'root-box', part: 'box', bind: { title: { store: 'counter', select: 'count' } } }
    })
  )
  return root
}

describe('@migaia/partom-cli Tianshu commands', () => {
  it('runs check, generate, graph, usage, edit, doctor, skill, extract, and MCP tool dispatch', async () => {
    /** Temporary project directory. */
    const root = makeSampleProject()
    /** Output directory for codegen. */
    const outDir = join(root, '.generated')

    expect(await main(['check', '--project', root])).toBe(0)
    expect(await main(['doctor', '--project', root])).toBe(0)
    expect(await main(['generate', '--project', root, '--out', outDir])).toBe(0)
    expect(existsSync(join(outDir, 'wiring.ts'))).toBe(true)
    expect(existsSync(join(outDir, 'pages', 'home.tsx'))).toBe(true)
    expect(await main(['graph', 'overview', '--project', root])).toBe(0)
    expect(await main(['usage', 'store:counter', '--project', root])).toBe(0)

    // Edit command adds a child node
    expect(
      await main([
        'edit',
        'add-node',
        JSON.stringify({ parentId: 'root-box', page: 'home', node: { id: 'c1', part: 'box' } }),
        '--project',
        root
      ])
    ).toBe(0)
    expect(
      JSON.parse(readFileSync(join(root, 'pages', 'home.json'), 'utf8')).root.children
    ).toHaveLength(1)

    // MCP tool dispatch works directly
    /** MCP graph overview response. */
    const mcpOverview = (await executeMcpTool(root, 'graph_overview', {})) as {
      readonly surfaces?: { readonly pages?: readonly string[] }
    }
    expect(mcpOverview.surfaces?.pages).toEqual(['home'])

    // Skill markdown generation
    /** Generated project SKILL.md contents. */
    const skillMd = await generateProjectSkill(root)
    expect(skillMd).toContain('partom check')
    expect(skillMd).toContain('acme/demo')

    // Component extract produces a definePart unit importing `@migaia/part-host`
    /** Source component file to extract. */
    const srcComp = join(root, 'raw-badge.tsx')
    writeFileSync(
      srcComp,
      `export function RawBadge(props: { label: string; onClick?: () => void }) { return null }\n`
    )
    /** Extracted part output directory. */
    const extractedDir = join(root, 'parts', 'raw-badge')
    /** Extract outcome. */
    const extracted = extractPartToDir(srcComp, extractedDir)
    expect(readFileSync(extracted.outputFile, 'utf8')).toContain("from '@migaia/part-host'")
  })
})
