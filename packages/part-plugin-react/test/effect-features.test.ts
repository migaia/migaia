/**
 * The generated effect runner passes `features` holding exactly the Features the effect declares
 * and some plugin provides, each imported from its provider module; a declared Feature without a
 * provider is left out.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { buildGraph, scanProject } from '@migaia/part-host'
import { reactTarget } from '../src/index.ts'

/** Temp project roots removed after each test. */
const roots: string[] = []

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

/** Generated `wiring.ts` of a project whose plugin provides `approval` and effect needs two. */
async function wiring(): Promise<string> {
  /** Fresh project root. */
  const root = mkdtempSync(join(tmpdir(), 'react-effect-features-'))
  roots.push(root)
  /** Project files by relative path. */
  const files: Record<string, string> = {
    'part.project.json': JSON.stringify({ org: 'acme', project: 'features' }),
    'part.config.ts': `import { defineProjectConfig } from '@migaia/part-host'\nexport default defineProjectConfig({ plugins: ['./plugins/backend'] })\n`,
    'plugins/backend/plugin.json': JSON.stringify({ name: 'backend', entry: './plugin.mjs' }),
    'plugins/backend/plugin.mjs': `import { join } from 'node:path'\nexport default { name: 'backend', features: { approval: { modulePath: join(import.meta.dirname, 'features.ts'), exportName: 'approvalApi' } } }\n`,
    'plugins/backend/features.ts': `export const approvalApi = { request: async () => true }\n`,
    'effects/refund.ts': `import { defineEffect } from '@migaia/part-host'\nexport default defineEffect({ run: 'refund', reads: [], writes: [], resources: [], features: ['approval', 'refunds'] })\nexport function refund(ctx: any) { void ctx.features?.approval; void ctx.features?.refunds }\n`,
    'parts/box/index.tsx': `import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'Box', props: {}, events: ['click'], container: true })\nexport function Box() { return null }\n`,
    'pages/home.json': JSON.stringify({
      id: 'home',
      route: '/',
      root: { id: 'home-root', part: 'box', on: { click: 'refund' } }
    })
  }
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true })
    writeFileSync(join(root, rel), text)
  }
  /** Scanned project. */
  const project = await scanProject(root)
  /** Output folder. */
  const outDir = join(root, '.generated')
  /** Emitted files by absolute path. */
  const emitted = reactTarget.emit(project, buildGraph(project), { outDir, dev: false })
  /** Wiring text. */
  const text = emitted.get(join(outDir, 'wiring.ts'))
  if (text === undefined) throw new Error('no wiring.ts')
  return text
}

describe('effect Features', () => {
  it('passes only provided declared Features to the effect', async () => {
    /** Generated wiring. */
    const text = await wiring()
    expect(text).toMatch(
      /import \{ approvalApi as feature_approval \} from '[^']*plugins\/backend\/features\.ts'/
    )
    expect(text).toContain("features: { 'approval': feature_approval },")
    expect(text).not.toContain('feature_refunds')
  })
})
