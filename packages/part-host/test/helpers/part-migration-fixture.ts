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
