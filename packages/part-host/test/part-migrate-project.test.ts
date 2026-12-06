/**
 * `migrateProject` as a whole: it returns every rewritten page with the migrated node addresses; a
 * second run on the written result rewrites nothing; when the migrated project fails the contract
 * check it returns the failing addresses and no pages; nodes naming an unknown major are failures
 * and are not rewritten.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { HostErrorCode, migrateProject, scanProject } from '../src/index.ts'
import { cleanupMigrationProjects, migrationProject } from './helpers/part-migration-fixture.ts'

afterEach(() => {
  cleanupMigrationProjects()
})

/** Major 2 stat card renaming `title` to `heading`. */
const RENAME_TITLE = `{ component: 'StatCard', props: { heading: 'string' }, events: [], major: 2, migrations: [{ from: 1, ops: [{ rename: { from: 'title', to: 'heading' } }] }] }`

/** Major 2 stat card whose step leaves `title` behind although only `heading` is declared. */
const KEEPS_TITLE = `{ component: 'StatCard', props: { heading: 'string' }, events: [], major: 2, migrations: [{ from: 1, ops: [] }] }`

describe('migrateProject', () => {
  it('rewrites outdated nodes once and is idempotent after writing', async () => {
    /** Project with two outdated nodes and one current node. */
    const root = migrationProject(RENAME_TITLE, [
      { id: 'a', part: 'stat-card', props: { title: 'A' } },
      { id: 'b', part: 'stat-card', partMajor: 1, props: { title: 'B' } },
      { id: 'c', part: 'stat-card', partMajor: 2, props: { heading: 'C' } }
    ])
    /** First run. */
    const first = migrateProject(await scanProject(root))
    expect(first.ok).toBe(true)
    if (!first.ok) return
    expect(first.pages.map((p) => [p.path, p.nodes])).toEqual([
      ['pages/home.json', ['node:home/a', 'node:home/b']]
    ])
    expect(first.pages[0]?.text.endsWith('\n')).toBe(true)
    writeFileSync(join(root, 'pages/home.json'), first.pages[0]?.text ?? '')
    /** Second run on the written project. */
    const second = migrateProject(await scanProject(root))
    expect(second).toEqual({ ok: true, pages: [] })
    expect(readFileSync(join(root, 'pages/home.json'), 'utf8')).toBe(first.pages[0]?.text)
  })

  it('returns failing addresses and no pages when the result fails the check', async () => {
    /** Result for a migration that keeps an undeclared prop. */
    const result = migrateProject(
      await scanProject(
        migrationProject(KEEPS_TITLE, [
          { id: 'a', part: 'stat-card', props: { title: 'A' } },
          { id: 'ok', part: 'stat-card', props: { heading: 'fine' } }
        ])
      )
    )
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.failures.map((f) => f.address)).toEqual(['node:home/a'])
    expect(result.failures[0]?.findings.length).toBeGreaterThan(0)
  })

  it('reports nodes naming an unknown major as failures', async () => {
    /** Result for a node beyond the part major. */
    const result = migrateProject(
      await scanProject(
        migrationProject(RENAME_TITLE, [{ id: 'a', part: 'stat-card', partMajor: 5 }])
      )
    )
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.failures).toEqual([
      {
        address: 'node:home/a',
        findings: [expect.objectContaining({ code: HostErrorCode.PART_MAJOR_UNKNOWN })]
      }
    ])
  })
})
