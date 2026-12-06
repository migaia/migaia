/**
 * Page node `partMajor` against its part's `major`: a node at the current major passes; an older
 * one (omitted = 1) reports `PART_MAJOR_OUTDATED`, a newer one or one that is not a positive
 * integer reports `PART_MAJOR_UNKNOWN`, each once at the page file with the node address.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { checkProject, HostErrorCode, scanProject } from '../src/index.ts'
import { cleanupMigrationProjects, migrationProject } from './helpers/part-migration-fixture.ts'

afterEach(() => {
  cleanupMigrationProjects()
})

/** Major 2 stat card with one step from 1. */
const STAT_CARD_V2 = `{ component: 'StatCard', props: { heading: 'string' }, events: [], major: 2, migrations: [{ from: 1, ops: [{ rename: { from: 'title', to: 'heading' } }] }] }`

/** Major findings of a project whose home page holds one stat card `node`. */
async function majorFindings(node: Record<string, unknown>): Promise<unknown[]> {
  return checkProject(
    await scanProject(migrationProject(STAT_CARD_V2, [{ id: 'kpi', part: 'stat-card', ...node }]))
  )
    .filter(
      (f) =>
        f.code === HostErrorCode.PART_MAJOR_OUTDATED || f.code === HostErrorCode.PART_MAJOR_UNKNOWN
    )
    .map((f) => ({ code: f.code, path: f.path, address: f.address }))
}

describe('page node part majors', () => {
  it('pass at the current major', async () => {
    expect(await majorFindings({ partMajor: 2, props: { heading: 'Orders' } })).toEqual([])
  })

  it.each([
    ['an omitted major', {}, HostErrorCode.PART_MAJOR_OUTDATED],
    ['an older major', { partMajor: 1 }, HostErrorCode.PART_MAJOR_OUTDATED],
    ['a newer major', { partMajor: 3 }, HostErrorCode.PART_MAJOR_UNKNOWN],
    [
      'a major that is not a positive integer',
      { partMajor: 'two' },
      HostErrorCode.PART_MAJOR_UNKNOWN
    ]
  ])('report %s once at the page file', async (_label, node, code) => {
    expect(await majorFindings(node)).toEqual([
      { code, path: 'pages/home.json', address: 'node:home/kpi' }
    ])
  })

  it('stay silent for parts without a major', async () => {
    /** Findings of a major-1 part used without `partMajor`. */
    const findings = checkProject(
      await scanProject(
        migrationProject(`{ component: 'StatCard', props: {}, events: [] }`, [
          { id: 'kpi', part: 'stat-card' }
        ])
      )
    ).filter((f) => f.code?.startsWith('PART_MAJOR') === true)
    expect(findings).toEqual([])
  })
})
