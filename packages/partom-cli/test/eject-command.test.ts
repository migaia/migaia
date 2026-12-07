/**
 * `partom eject --project <dir> --out <dir>` writes the plain project `ejectProject` produces and
 * prints its output directory and dependencies; without `--out` it fails with `USAGE_INVALID`.
 */
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { main } from '../src/cli.ts'

/** Temporary directories removed after each test. */
const temps: string[] = []

afterEach(() => {
  vi.restoreAllMocks()
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** Project with a store and one page of a project part. */
function project(): string {
  /** Project root. */
  const root = mkdtempSync(join(tmpdir(), 'partom-eject-'))
  temps.push(root)
  /** Files by relative path. */
  const files: Record<string, string> = {
    'part.project.json': JSON.stringify({ org: 'acme', project: 'eject' }),
    'stores/counter.ts': `import { defineStore } from '@migaia/part-host'\nexport default defineStore({ initial: 'initial' })\nexport const initial = { heading: 'Hello' }\n`,
    'parts/hero-card/index.tsx': `import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'HeroCard', props: { heading: 'string' }, events: [] })\nexport function HeroCard(props: { readonly heading?: string }) { return <h1 className="p-6">{props.heading}</h1> }\n`,
    'pages/home.json': JSON.stringify({
      id: 'home',
      route: '/',
      root: {
        id: 'hero',
        part: 'hero-card',
        bind: { heading: { store: 'counter', select: 'heading' } }
      }
    })
  }
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true })
    writeFileSync(join(root, rel), text)
  }
  return root
}

/** Runs `partom` with `argv`; returns its exit code and what it printed and reported. */
async function run(argv: string[]): Promise<{ code: number; out: string; err: string }> {
  /** Printed lines. */
  const out: string[] = []
  /** Reported lines. */
  const err: string[] = []
  vi.spyOn(console, 'log').mockImplementation((line: unknown) => void out.push(String(line)))
  vi.spyOn(console, 'error').mockImplementation((line: unknown) => void err.push(String(line)))
  /** Exit code. */
  const code = await main(argv)
  vi.restoreAllMocks()
  return { code, out: out.join('\n'), err: err.join('\n') }
}

describe('partom eject', () => {
  it('writes the plain project and prints its directory and dependencies', async () => {
    /** Output directory. */
    const out = join(mkdtempSync(join(tmpdir(), 'partom-eject-out-')), 'app')
    temps.push(dirname(out))
    /** Command result. */
    const result = await run(['eject', '--project', project(), '--out', out])
    expect(result.code).toBe(0)
    /** Printed summary. */
    const summary = JSON.parse(result.out) as {
      readonly outDir: string
      readonly dependencies: Record<string, string>
    }
    expect(summary.outDir).toBe(out)
    expect(summary.dependencies).toHaveProperty('react')
    expect(existsSync(join(out, 'src/.generated/app.tsx'))).toBe(true)
  })

  it('fails without an output directory', async () => {
    /** Command result. */
    const result = await run(['eject', '--project', project()])
    expect(result.code).not.toBe(0)
    expect(result.err).toContain('USAGE_INVALID')
  })
})
