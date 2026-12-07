/**
 * Nodes inside project fragments (`fragment:<id>`) and layout trees (`layout:<id>`) are checked
 * against their part's major like page nodes: an outdated node reports `PART_MAJOR_OUTDATED` on the
 * fragment or layout file with the node's address in that tree.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { checkProject, HostErrorCode, scanProject } from '../src/index.ts'
import {
  cleanupMigrationProjects,
  kpiFragment,
  SHELL_LAYOUT,
  STAT_CARD_V2,
  treeProject
} from './helpers/part-migration-fixture.ts'

afterEach(cleanupMigrationProjects)

describe('part majors in fragments and layout trees', () => {
  it('reports outdated nodes in a fragment and in a layout tree', async () => {
    /** Project with an outdated card in each tree. */
    const root = treeProject(STAT_CARD_V2, {
      'fragments/kpi.json': kpiFragment({ title: 'Orders' }),
      'layouts/shell.ts': SHELL_LAYOUT
    })
    /** Outdated findings as `path address`. */
    const outdated = checkProject(await scanProject(root))
      .filter((f) => f.code === HostErrorCode.PART_MAJOR_OUTDATED)
      .map((f) => `${f.path} ${f.address}`)
    expect(outdated.sort()).toEqual([
      'fragments/kpi.json node:fragment:kpi/kpi-card',
      'layouts/shell.ts node:layout:shell/shell-card'
    ])
  })
})
