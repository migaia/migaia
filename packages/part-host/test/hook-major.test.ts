/**
 * Hook majors: `defineHook` declares `major` and declarative `migrations` over its `args`; a node's
 * hook entry records the major it was written for (`major`, 1 when left out). The check reports an
 * invalid definition (`HOOK_MIGRATION_INVALID`), an entry behind (`HOOK_MAJOR_OUTDATED`) or beyond
 * (`HOOK_MAJOR_UNKNOWN`) at `<node address>#hook:<as>`; `migrateProject` rewrites the entry's args
 * and records the major; `add-node` records it on inserted hook entries.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  checkProject,
  executeEditCommand,
  HostErrorCode,
  migrateProject,
  scanProject
} from '../src/index.ts'
import { cleanupMigrationProjects, treeProject } from './helpers/part-migration-fixture.ts'

afterEach(cleanupMigrationProjects)

/** Box part with no props. */
const BOX = `{ component: 'StatCard', props: {}, events: [], container: true }`

/** Counter hook whose definition fields are `fields` (object literal body). */
function counterHook(fields: string): string {
  return `import { defineHook } from '@migaia/part-host'\nexport default defineHook({ use: 'useCounter', args: { start: 'number', step: 'number' }, ${fields} })\nexport function useCounter() { return 0 }\n`
}

/** Major 2 counter: `initial` became `start`, and `step` defaults to 1. */
const COUNTER_V2 = counterHook(
  `major: 2, migrations: [{ from: 1, ops: [{ rename: { from: 'initial', to: 'start' } }, { default: { prop: 'step', value: 1 } }] }]`
)

/** Project whose counter hook is `hook` and whose home page has one node using it with `entry`. */
function project(hook: string, entry: Record<string, unknown>): string {
  return treeProject(BOX, {
    'hooks/counter.ts': hook,
    'pages/home.json': JSON.stringify(
      {
        id: 'home',
        route: '/',
        root: {
          id: 'home-root',
          part: 'box',
          children: [
            { id: 'kpi', part: 'stat-card', hooks: [{ use: 'counter', as: 'c', ...entry }] }
          ]
        }
      },
      null,
      2
    )
  })
}

/** Hook major findings of `root` as `code address`. */
async function hookFindings(root: string): Promise<string[]> {
  /** Codes under test. */
  const codes = new Set<string>([
    HostErrorCode.HOOK_MIGRATION_INVALID,
    HostErrorCode.HOOK_MAJOR_OUTDATED,
    HostErrorCode.HOOK_MAJOR_UNKNOWN
  ])
  return checkProject(await scanProject(root))
    .filter((f) => f.code !== undefined && codes.has(f.code))
    .map((f) => `${f.code} ${f.address ?? f.path}`)
}

describe('hook majors', () => {
  it('reports an invalid definition, an outdated entry and an unknown major', async () => {
    expect(
      await hookFindings(project(counterHook(`major: 2, migrations: []`), { args: { start: 1 } }))
    ).toContain(`${HostErrorCode.HOOK_MIGRATION_INVALID} hooks/counter.ts`)
    expect(
      await hookFindings(
        project(
          counterHook(
            `major: 2, migrations: [{ from: 1, ops: [{ renameEvent: { from: 'a', to: 'b' } }] }]`
          ),
          {}
        )
      )
    ).toContain(`${HostErrorCode.HOOK_MIGRATION_INVALID} hooks/counter.ts`)
    expect(await hookFindings(project(COUNTER_V2, { args: { initial: 3 } }))).toEqual([
      `${HostErrorCode.HOOK_MAJOR_OUTDATED} node:home/kpi#hook:c`
    ])
    expect(await hookFindings(project(COUNTER_V2, { major: 3, args: { start: 3 } }))).toEqual([
      `${HostErrorCode.HOOK_MAJOR_UNKNOWN} node:home/kpi#hook:c`
    ])
    expect(await hookFindings(project(COUNTER_V2, { major: 2, args: { start: 3 } }))).toEqual([])
  })

  it('migrates the entry args and records the major', async () => {
    /** Project with an outdated entry. */
    const root = project(COUNTER_V2, { args: { initial: 3 } })
    /** Migration result. */
    const result = migrateProject(await scanProject(root))
    if (!result.ok) throw new Error(JSON.stringify(result.failures))
    expect(result.pages.map((p) => [p.path, p.nodes])).toEqual([
      ['pages/home.json', ['node:home/kpi#hook:c']]
    ])
    /** Rewritten page. */
    const page = JSON.parse(result.pages[0]?.text ?? '{}') as {
      root: { children: { hooks: unknown[] }[] }
    }
    expect(page.root.children[0]?.hooks).toEqual([
      { use: 'counter', as: 'c', args: { start: 3, step: 1 }, major: 2 }
    ])
  })

  it('records the hook major on hook entries add-node inserts', async () => {
    /** Project without the node. */
    const root = project(COUNTER_V2, { major: 2, args: { start: 1 } })
    executeEditCommand(
      root,
      'add-node',
      {
        page: 'home',
        parentId: 'home-root',
        node: {
          id: 'kpi-2',
          part: 'stat-card',
          hooks: [{ use: 'counter', as: 'd', args: { start: 0 } }]
        }
      },
      { project: await scanProject(root) }
    )
    /** Written page. */
    const page = JSON.parse(readFileSync(join(root, 'pages/home.json'), 'utf8')) as {
      root: { children: { id: string; hooks: unknown[] }[] }
    }
    expect(page.root.children.find((c) => c.id === 'kpi-2')?.hooks).toEqual([
      { use: 'counter', as: 'd', args: { start: 0 }, major: 2 }
    ])
  })
})
