/**
 * `partom skill --dir`: writes a skill folder with an entry `SKILL.md`, one contract reference per
 * unit kind, the catalog command reference and `llms.txt`; regenerating rebuilds `references/` byte
 * for byte; `--dir` and `--out` together are a usage error.
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { main } from '../src/cli.ts'

/** Temporary folders removed after each test. */
const roots: string[] = []

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

/** New temporary folder. */
function tempDir(prefix: string): string {
  /** Folder path. */
  const dir = mkdtempSync(join(tmpdir(), prefix))
  roots.push(dir)
  return dir
}

/** Project with a part (with an event payload), a store, an effect and one page. */
function project(): string {
  /** Project root. */
  const root = tempDir('partom-skill-')
  /** Files by relative path. */
  const files: Record<string, string> = {
    'part.project.json': JSON.stringify({ org: 'acme', project: 'orders', title: 'Orders' }),
    'stores/orders.ts': `import { defineStore } from '@migaia/part-host'\nexport default defineStore({ initial: 'initial' })\nexport const initial = { status: 'all' }\n`,
    'effects/apply-filter.ts': `import { defineEffect } from '@migaia/part-host'\nexport default defineEffect({ run: 'applyFilter', reads: ['orders'], writes: ['orders'], resources: [] })\nexport function applyFilter() {}\n`,
    'parts/panel/index.tsx': `import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'Panel', props: { title: 'string' }, events: ['onPick'], eventPayloads: { onPick: 'string' } })\nexport function Panel() { return null }\n`,
    'pages/home.json': JSON.stringify({
      id: 'home',
      route: '/',
      root: { id: 'panel', part: 'panel', props: { title: 'Hi' } }
    })
  }
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true })
    writeFileSync(join(root, rel), text)
  }
  return root
}

/** Text of `rel` under `dir`. */
function read(dir: string, rel: string): string {
  return readFileSync(join(dir, rel), 'utf8')
}

describe('partom skill --dir', () => {
  it('writes the entry, per-kind contract references, the command reference and llms.txt', async () => {
    /** Project root. */
    const root = project()
    /** Skill folder. */
    const out = join(tempDir('partom-skill-out-'), 'skill')
    expect(await main(['skill', '--project', root, '--dir', out])).toBe(0)
    /** Entry text. */
    const skill = read(out, 'SKILL.md')
    expect(skill.startsWith('---\nname: acme-orders\n')).toBe(true)
    expect(skill).toContain('references/part.md')
    /** Part reference. */
    const parts = read(out, 'references/part.md')
    expect(parts).toContain('part:panel')
    expect(parts).toContain('"title"')
    expect(parts).toContain('onPick')
    expect(read(out, 'references/store.md')).toContain('store:orders')
    expect(read(out, 'references/effect.md')).toContain('effect:apply-filter')
    expect(read(out, 'references/commands.md')).toContain('# Part catalog commands')
    /** Index for language models. */
    const llms = read(out, 'llms.txt')
    expect(llms.startsWith('# ')).toBe(true)
    for (const rel of ['SKILL.md', 'references/part.md', 'references/store.md'])
      expect(llms).toContain(rel)
  })

  it('rebuilds references byte for byte and drops stale ones', async () => {
    /** Project root. */
    const root = project()
    /** Skill folder. */
    const out = join(tempDir('partom-skill-out-'), 'skill')
    expect(await main(['skill', '--project', root, '--dir', out])).toBe(0)
    /** First part reference. */
    const first = read(out, 'references/part.md')
    writeFileSync(join(out, 'references', 'model.md'), 'stale')
    writeFileSync(join(out, 'notes.md'), 'mine')
    expect(await main(['skill', '--project', root, '--dir', out])).toBe(0)
    expect(existsSync(join(out, 'references', 'model.md'))).toBe(false)
    expect(read(out, 'notes.md')).toBe('mine')
    expect(read(out, 'references/part.md')).toBe(first)
  })

  it('refuses --dir together with --out', async () => {
    /** Output base. */
    const base = tempDir('partom-skill-out-')
    expect(
      await main([
        'skill',
        '--project',
        project(),
        '--dir',
        join(base, 'skill'),
        '--out',
        join(base, 'SKILL.md')
      ])
    ).not.toBe(0)
    expect(existsSync(join(base, 'skill'))).toBe(false)
  })
})
