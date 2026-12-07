/**
 * `migrateProject` rewrites outdated nodes in project fragments and layout trees: the fragment file
 * is written as the editor writes it, the layout file changes only inside its tree literal, and the
 * rewritten project passes the check (a second run rewrites nothing).
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { checkProject, HostErrorCode, migrateProject, scanProject } from '../src/index.ts'
import {
  cleanupMigrationProjects,
  kpiFragment,
  SHELL_LAYOUT,
  STAT_CARD_V2,
  treeProject
} from './helpers/part-migration-fixture.ts'

afterEach(cleanupMigrationProjects)

describe('migrating fragments and layout trees', () => {
  it('rewrites both trees and leaves the layout text outside the tree unchanged', async () => {
    /** Project with an outdated card in each tree. */
    const root = treeProject(STAT_CARD_V2, {
      'fragments/kpi.json': kpiFragment({ title: 'Orders' }),
      'layouts/shell.ts': SHELL_LAYOUT
    })
    /** Migration result. */
    const result = migrateProject(await scanProject(root))
    if (!result.ok) throw new Error(JSON.stringify(result.failures))
    /** Rewritten files by path. */
    const byPath = new Map(result.pages.map((p) => [p.path, p]))
    expect(byPath.get('fragments/kpi.json')?.nodes).toEqual(['node:fragment:kpi/kpi-card'])
    expect(JSON.parse(byPath.get('fragments/kpi.json')?.text ?? '{}')).toEqual({
      id: 'kpi',
      root: {
        id: 'kpi-root',
        part: 'box',
        children: [
          { id: 'kpi-card', part: 'stat-card', props: { heading: 'Orders' }, partMajor: 2 }
        ]
      }
    })
    expect(byPath.get('layouts/shell.ts')?.nodes).toEqual(['node:layout:shell/shell-card'])
    /** Rewritten layout text. */
    const layout = byPath.get('layouts/shell.ts')?.text ?? ''
    /** Text before the tree literal. */
    const head = SHELL_LAYOUT.slice(0, SHELL_LAYOUT.indexOf('root:'))
    /** Text after the tree literal. */
    const tail = SHELL_LAYOUT.slice(SHELL_LAYOUT.lastIndexOf('  }\n})'))
    expect(layout.startsWith(head)).toBe(true)
    expect(layout.endsWith(tail)).toBe(true)
    expect(layout).toContain("props: { heading: 'Revenue' }")
    expect(layout).toContain('partMajor: 2')
    expect(layout).not.toContain('title')
    for (const page of result.pages) writeFileSync(join(root, page.path), page.text)
    /** Project after writing. */
    const after = await scanProject(root)
    expect(checkProject(after).filter((f) => f.code === HostErrorCode.PART_MAJOR_OUTDATED)).toEqual(
      []
    )
    expect(migrateProject(after)).toEqual({ ok: true, pages: [] })
    expect(readFileSync(join(root, 'layouts/shell.ts'), 'utf8')).toContain('/** Shell layout')
  })
})
