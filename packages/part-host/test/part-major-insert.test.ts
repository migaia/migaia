/**
 * `add-node` with a scanned project records the part's major on inserted nodes above major 1, in
 * the inserted subtree too; major 1 parts get no `partMajor`, and a `partMajor` the payload sets is
 * kept.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { executeEditCommand, scanProject } from '../src/index.ts'
import { cleanupMigrationProjects, migrationProject } from './helpers/part-migration-fixture.ts'

afterEach(() => {
  cleanupMigrationProjects()
})

/** Major 2 stat card. */
const STAT_CARD_V2 = `{ component: 'StatCard', props: {}, events: [], container: true, major: 2, migrations: [{ from: 1, ops: [] }] }`

/** Home page root children after adding `node` to a project whose stat card is `partConfig`. */
async function addNode(partConfig: string, node: Record<string, unknown>): Promise<unknown[]> {
  /** Project root. */
  const root = migrationProject(partConfig, [])
  executeEditCommand(
    root,
    'add-node',
    { page: 'home', parentId: 'home-root', node },
    { project: await scanProject(root) }
  )
  /** Written page. */
  const page = JSON.parse(readFileSync(join(root, 'pages/home.json'), 'utf8')) as {
    root: { children: unknown[] }
  }
  return page.root.children
}

describe('add-node part majors', () => {
  it('records major 2 on the inserted node and its children', async () => {
    expect(
      await addNode(STAT_CARD_V2, {
        id: 'kpi',
        part: 'stat-card',
        children: [{ id: 'kpi-inner', part: 'stat-card' }]
      })
    ).toEqual([
      {
        id: 'kpi',
        part: 'stat-card',
        partMajor: 2,
        children: [{ id: 'kpi-inner', part: 'stat-card', partMajor: 2 }]
      }
    ])
  })

  it('leaves major 1 parts and payload majors alone', async () => {
    expect(
      await addNode(`{ component: 'StatCard', props: {}, events: [] }`, {
        id: 'kpi',
        part: 'stat-card'
      })
    ).toEqual([{ id: 'kpi', part: 'stat-card' }])
    expect(await addNode(STAT_CARD_V2, { id: 'kpi', part: 'stat-card', partMajor: 1 })).toEqual([
      { id: 'kpi', part: 'stat-card', partMajor: 1 }
    ])
  })
})
