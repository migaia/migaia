/**
 * `materialMajors` gives every part and hook unit its current major and how many usages (page,
 * fragment and layout-tree nodes, or hook entries) were written for an older major, so the material
 * center shows which materials still need `partom migrate`.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { materialMajors, scanProject } from '../src/index.ts'
import {
  cleanupMigrationProjects,
  kpiFragment,
  SHELL_LAYOUT,
  STAT_CARD_V2,
  treeProject
} from './helpers/part-migration-fixture.ts'

afterEach(cleanupMigrationProjects)

describe('material majors', () => {
  it('counts outdated usages of a part across pages, fragments and layout trees', async () => {
    /** Project with outdated cards in a fragment and a layout tree, and a current one on a page. */
    const root = treeProject(STAT_CARD_V2, {
      'fragments/kpi.json': kpiFragment({ title: 'Orders' }),
      'layouts/shell.ts': SHELL_LAYOUT,
      'pages/home.json': JSON.stringify({
        id: 'home',
        route: '/',
        root: {
          id: 'home-root',
          part: 'box',
          children: [{ id: 'now', part: 'stat-card', partMajor: 2, props: { heading: 'x' } }]
        }
      })
    })
    /** Majors by unit address. */
    const majors = materialMajors(await scanProject(root))
    expect(majors.get('part:stat-card')).toEqual({ major: 2, outdatedUsages: 2 })
    expect(majors.get('part:box')).toEqual({ major: 1, outdatedUsages: 0 })
  })
})
