/**
 * Shared fixture for part major and migration tests: a temp project with one `stat-card` part whose
 * definition and home page nodes each test supplies.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

/** Temp project roots created by `migrationProject`. */
const roots: string[] = []

/** Removes every project root created since the last call. */
export function cleanupMigrationProjects(): void {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
}

/**
 * Creates a project whose `stat-card` part is defined by `partConfig` (object literal source) and
 * whose home page root holds `children`.
 */
export function migrationProject(partConfig: string, children: readonly unknown[]): string {
  /** Fresh project root. */
  const root = mkdtempSync(join(tmpdir(), 'part-migrate-'))
  roots.push(root)
  /** Project files by relative path. */
  const files: Record<string, string> = {
    'part.project.json': JSON.stringify({ org: 'acme', project: 'migrate' }),
    'parts/box/index.tsx': `import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'Box', props: {}, events: [], container: true })\nexport function Box() { return null }\n`,
    'parts/stat-card/index.tsx': `import { definePart } from '@migaia/part-host'\nexport default definePart(${partConfig})\nexport function StatCard() { return null }\n`,
    'pages/home.json': JSON.stringify(
      { id: 'home', route: '/', root: { id: 'home-root', part: 'box', children } },
      null,
      2
    )
  }
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true })
    writeFileSync(join(root, rel), text)
  }
  return root
}

/** Major 2 `stat-card` whose step renames `title` to `heading`. */
export const STAT_CARD_V2 = `{ component: 'StatCard', props: { heading: 'string' }, events: [], major: 2, migrations: [{ from: 1, ops: [{ rename: { from: 'title', to: 'heading' } }] }] }`

/**
 * Creates a project like `migrationProject` with `stat-card` defined by `partConfig`, an empty home
 * page, and the extra `files` (relative path to text).
 */
export function treeProject(partConfig: string, files: Readonly<Record<string, string>>): string {
  /** Project root with an empty home page. */
  const root = migrationProject(partConfig, [])
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true })
    writeFileSync(join(root, rel), text)
  }
  return root
}

/** Fragment `kpi` holding one `stat-card` node `kpi-card` with `props`. */
export function kpiFragment(props: Readonly<Record<string, unknown>>): string {
  return `${JSON.stringify(
    {
      id: 'kpi',
      root: {
        id: 'kpi-root',
        part: 'box',
        children: [{ id: 'kpi-card', part: 'stat-card', props }]
      }
    },
    null,
    2
  )}\n`
}

/** Layout `shell` whose tree holds one `stat-card` node `shell-card` with `title` set. */
export const SHELL_LAYOUT = `import { defineLayout } from '@migaia/part-host'

/** Shell layout: a stat card above the content slot. */
export default defineLayout({
  slots: { content: { required: true } },
  root: {
    id: 'shell-root',
    part: 'box',
    children: [
      { id: 'shell-card', part: 'stat-card', props: { title: 'Revenue' } },
      { slot: 'content' }
    ]
  }
})
`
