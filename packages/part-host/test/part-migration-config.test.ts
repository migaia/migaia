/**
 * `definePart` `major` and `migrations`: a valid definition passes the check; each misuse (a
 * `major` that is not a positive integer, a missing or repeated `from`, an unknown operation, an
 * operation field of the wrong type) is reported once with `PART_MIGRATION_INVALID` at the part
 * file.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { checkProject, HostErrorCode, scanProject } from '../src/index.ts'
import { cleanupMigrationProjects, migrationProject } from './helpers/part-migration-fixture.ts'

afterEach(() => {
  cleanupMigrationProjects()
})

/** `PART_MIGRATION_INVALID` findings of a project whose `stat-card` part is `partConfig`. */
async function migrationFindings(partConfig: string): Promise<{ path: string }[]> {
  return checkProject(await scanProject(migrationProject(partConfig, [])))
    .filter((f) => f.code === HostErrorCode.PART_MIGRATION_INVALID)
    .map((f) => ({ path: f.path }))
}

/** Part definition source with `major` and `migrations` filled in. */
function statCard(major: string, migrations: string): string {
  return `{ component: 'StatCard', props: { heading: 'string', tone: 'string' }, events: [], major: ${major}, migrations: ${migrations} }`
}

describe('part migration definitions', () => {
  it('pass the check when every step from 1 is declared with known operations', async () => {
    expect(
      await migrationFindings(
        statCard(
          '3',
          `[
            { from: 1, ops: [{ rename: { from: 'title', to: 'heading' } }, { remove: { prop: 'size' } }] },
            { from: 2, ops: [{ default: { prop: 'tone', value: 'neutral' } }, { mapValue: { prop: 'tone', values: { warn: 'warning' } } }, { renameEvent: { from: 'click', to: 'press' } }] }
          ]`
        )
      )
    ).toEqual([])
  })

  it.each([
    ['a major that is not a positive integer', statCard('0', '[]')],
    ['a fractional major', statCard('1.5', '[]')],
    ['a missing step', statCard('3', `[{ from: 1, ops: [] }]`)],
    ['a repeated step', statCard('2', `[{ from: 1, ops: [] }, { from: 1, ops: [] }]`)],
    ['a step outside the majors', statCard('2', `[{ from: 1, ops: [] }, { from: 2, ops: [] }]`)],
    ['an unknown operation', statCard('2', `[{ from: 1, ops: [{ split: { prop: 'a' } }] }]`)],
    [
      'a rename without text fields',
      statCard('2', `[{ from: 1, ops: [{ rename: { from: 1, to: 'b' } }] }]`)
    ],
    [
      'a mapValue without a values object',
      statCard('2', `[{ from: 1, ops: [{ mapValue: { prop: 'tone', values: 'x' } }] }]`)
    ]
  ])('report %s once at the part file', async (_label, config) => {
    expect(await migrationFindings(config)).toEqual([{ path: 'parts/stat-card/index.tsx' }])
  })
})
