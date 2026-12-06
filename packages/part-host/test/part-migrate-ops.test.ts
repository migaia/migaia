/**
 * `migrateProject` operations: `rename` and `remove` act on `props` and `bind`, `default` writes
 * only a missing prop, `mapValue` replaces only literal strings, `renameEvent` renames `on` and
 * `agent.events`, steps 1→2→3 apply in order, and the node records the part's current major.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { migrateProject, scanProject } from '../src/index.ts'
import { cleanupMigrationProjects, migrationProject } from './helpers/part-migration-fixture.ts'

afterEach(() => {
  cleanupMigrationProjects()
})

/** Major 3 stat card: step 1 renames and removes, step 2 defaults, maps and renames an event. */
const STAT_CARD_V3 = `{
  component: 'StatCard',
  props: { heading: 'string', tone: 'string', note: 'string' },
  events: ['press'],
  major: 3,
  migrations: [
    { from: 1, ops: [{ rename: { from: 'title', to: 'heading' } }, { remove: { prop: 'size' } }] },
    { from: 2, ops: [
      { mapValue: { prop: 'tone', values: { warn: 'warning' } } },
      { default: { prop: 'tone', value: 'neutral' } },
      { default: { prop: 'note', value: 'n/a' } },
      { renameEvent: { from: 'click', to: 'press' } }
    ] }
  ]
}`

/** The migrated home page root's first child after migrating a project holding `node`. */
async function migrateOne(node: Record<string, unknown>): Promise<Record<string, unknown>> {
  /** Migration result. */
  const result = migrateProject(
    await scanProject(migrationProject(STAT_CARD_V3, [{ id: 'kpi', part: 'stat-card', ...node }]))
  )
  if (!result.ok) throw new Error(JSON.stringify(result.failures))
  /** Rewritten home page. */
  const page = JSON.parse(result.pages[0]?.text ?? '{}') as {
    root: { children: Record<string, unknown>[] }
  }
  return page.root.children[0] as Record<string, unknown>
}

describe('migration operations', () => {
  it('apply steps in order to props, bindings and events', async () => {
    expect(
      await migrateOne({
        props: { title: 'Orders', size: 'lg', tone: 'warn' },
        bind: { note: { store: 'kpi', select: 'note' } },
        on: { click: { steps: [{ navigate: '/orders' }] } },
        agent: { events: ['click'] }
      })
    ).toEqual({
      id: 'kpi',
      part: 'stat-card',
      partMajor: 3,
      props: { heading: 'Orders', tone: 'warning' },
      bind: { note: { store: 'kpi', select: 'note' } },
      on: { press: { steps: [{ navigate: '/orders' }] } },
      agent: { events: ['press'] }
    })
  })

  it('move bindings on rename and remove, and leave bound values unmapped', async () => {
    expect(
      await migrateOne({
        bind: {
          title: { store: 'kpi', select: 'title' },
          size: { store: 'kpi', select: 'size' },
          tone: { store: 'kpi', select: 'tone' }
        }
      })
    ).toEqual({
      id: 'kpi',
      part: 'stat-card',
      partMajor: 3,
      props: { note: 'n/a' },
      bind: {
        heading: { store: 'kpi', select: 'title' },
        tone: { store: 'kpi', select: 'tone' }
      }
    })
  })

  it('start from the recorded major', async () => {
    expect(await migrateOne({ partMajor: 2, props: { heading: 'Orders', tone: 'calm' } })).toEqual({
      id: 'kpi',
      part: 'stat-card',
      partMajor: 3,
      props: { heading: 'Orders', tone: 'calm', note: 'n/a' }
    })
  })
})
