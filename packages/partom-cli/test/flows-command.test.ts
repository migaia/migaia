/**
 * `partom flows` prints every flow with whether it is enabled and which step needs which missing
 * Feature, and exits 0 whether or not flows are enabled (a disabled flow is a state, not a
 * failure).
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { main } from '../src/cli.ts'

/** Temp project roots removed after each test. */
const roots: string[] = []

afterEach(() => {
  vi.restoreAllMocks()
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

/** Project with an `approve` flow needing `approval` and a `ship` flow needing nothing. */
function project(): string {
  /** Fresh project root. */
  const root = mkdtempSync(join(tmpdir(), 'partom-flows-'))
  roots.push(root)
  /** Project files by relative path. */
  const files: Record<string, string> = {
    'part.project.json': JSON.stringify({ org: 'acme', project: 'flows' }),
    'parts/box/index.tsx': `import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'Box', props: {}, events: [] })\nexport function Box() { return null }\n`,
    'pages/home.json': JSON.stringify({ id: 'home', route: '/', root: { id: 'b', part: 'box' } }),
    'flows/approve.ts': `import { defineFlow } from '@migaia/part-host'\nexport default defineFlow({ start: 'review', steps: { review: { features: ['approval'] } } })\n`,
    'flows/ship.ts': `import { defineFlow } from '@migaia/part-host'\nexport default defineFlow({ start: 'pack', steps: { pack: {} } })\n`
  }
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true })
    writeFileSync(join(root, rel), text)
  }
  return root
}

/** Runs `partom` with `argv` and returns its exit code and the JSON it printed. */
async function run(argv: string[]): Promise<{ code: number; out: unknown }> {
  /** Printed lines. */
  const lines: string[] = []
  vi.spyOn(console, 'log').mockImplementation((line: unknown) => void lines.push(String(line)))
  /** Exit code. */
  const code = await main(argv)
  vi.restoreAllMocks()
  return { code, out: JSON.parse(lines.join('\n') || '{}') as unknown }
}

describe('partom flows', () => {
  it('prints each flow with its status and missing Features', async () => {
    /** Command result. */
    const result = await run(['flows', '--project', project()])
    expect(result.code).toBe(0)
    /** Flows in folder order, which the file system decides. */
    const { ok, flows } = result.out as { ok: boolean; flows: readonly unknown[] }
    expect(ok).toBe(true)
    expect(new Set(flows)).toEqual(
      new Set([
        { id: 'approve', enabled: false, missing: [{ step: 'review', feature: 'approval' }] },
        { id: 'ship', enabled: true, missing: [] }
      ])
    )
  })
})
