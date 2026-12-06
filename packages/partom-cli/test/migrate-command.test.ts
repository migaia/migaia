/**
 * `partom migrate`: without `--write` it reports the pages and nodes it would rewrite and changes
 * no file; with `--write` it writes exactly the text `migrateProject` returns; when the migrated
 * project fails the check it exits with the problems code, reports `PART_MIGRATION_FAILED` with the
 * failing addresses, and leaves every file unchanged.
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { migrateProject, scanProject } from '@migaia/part-host'
import { main } from '../src/cli.ts'

/** Temp project roots removed after each test. */
const roots: string[] = []

afterEach(() => {
  vi.restoreAllMocks()
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

/** Project with a major 2 `stat-card` whose step is `ops`, and a home page node with `props`. */
function project(ops: string, props: Record<string, unknown>): string {
  /** Fresh project root. */
  const root = mkdtempSync(join(tmpdir(), 'partom-migrate-'))
  roots.push(root)
  /** Project files by relative path. */
  const files: Record<string, string> = {
    'part.project.json': JSON.stringify({ org: 'acme', project: 'migrate' }),
    'parts/stat-card/index.tsx': `import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'StatCard', props: { heading: 'string' }, events: [], major: 2, migrations: [{ from: 1, ops: ${ops} }] })\nexport function StatCard() { return null }\n`,
    'pages/home.json': JSON.stringify({
      id: 'home',
      route: '/',
      root: { id: 'kpi', part: 'stat-card', props }
    })
  }
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true })
    writeFileSync(join(root, rel), text)
  }
  return root
}

/** Runs `partom` with `argv` and returns its exit code and the JSON it printed. */
async function run(argv: string[]): Promise<{ code: number; out: Record<string, unknown> }> {
  /** Printed lines. */
  const lines: string[] = []
  vi.spyOn(console, 'log').mockImplementation((line: unknown) => void lines.push(String(line)))
  /** Exit code. */
  const code = await main(argv)
  vi.restoreAllMocks()
  return { code, out: JSON.parse(lines.join('\n') || '{}') as Record<string, unknown> }
}

/** Step renaming `title` to `heading`. */
const RENAME = `[{ rename: { from: 'title', to: 'heading' } }]`

describe('partom migrate', () => {
  it('reports without writing, then writes what migrateProject returns', async () => {
    /** Project with one outdated node. */
    const root = project(RENAME, { title: 'Orders' })
    /** Original page text. */
    const original = readFileSync(join(root, 'pages/home.json'), 'utf8')
    /** Expected rewrite. */
    const expected = migrateProject(await scanProject(root))
    if (!expected.ok) throw new Error('fixture should migrate')
    /** Dry run. */
    const dry = await run(['migrate', '--project', root])
    expect(dry.code).toBe(0)
    expect(dry.out).toEqual({
      ok: true,
      written: false,
      pages: [{ path: 'pages/home.json', nodes: ['node:home/kpi'] }]
    })
    expect(readFileSync(join(root, 'pages/home.json'), 'utf8')).toBe(original)
    /** Writing run. */
    const written = await run(['migrate', '--project', root, '--write'])
    expect(written.code).toBe(0)
    expect(written.out.written).toBe(true)
    expect(readFileSync(join(root, 'pages/home.json'), 'utf8')).toBe(expected.pages[0]?.text)
  })

  it('exits with problems and writes nothing when the result fails the check', async () => {
    /** Project whose step leaves an undeclared prop. */
    const root = project('[]', { title: 'Orders' })
    /** Original page text. */
    const original = readFileSync(join(root, 'pages/home.json'), 'utf8')
    /** Failing run. */
    const failed = await run(['migrate', '--project', root, '--write'])
    expect(failed.code).toBe(1)
    expect(failed.out).toMatchObject({
      ok: false,
      code: 'PART_MIGRATION_FAILED',
      failures: [{ address: 'node:home/kpi' }]
    })
    expect(readFileSync(join(root, 'pages/home.json'), 'utf8')).toBe(original)
  })
})
