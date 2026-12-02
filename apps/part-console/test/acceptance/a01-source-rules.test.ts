/**
 * Acceptance A01 — source rules that past rounds broke repeatedly. Reviewer-owned; do not edit.
 *
 * - No UI text chosen by a locale conditional anywhere in apps or plugin parts (aliases included).
 * - No branching on part ids in app or plugin code to make one item pass.
 * - No inline `style` objects in app metadata or app sources.
 * - App lint covers `metadata/`.
 * - No literal UI text in the Demo project (pages, fragments, parts, models).
 * - Every Demo store, derive, resource, effect, model and context declares a zh/en title.
 * - The platform apps pass `partom check --strict`, and their metadata is formatted.
 * - No home-made Tailwind candidate regex in the styling pipeline.
 */
import { spawnSync } from 'node:child_process'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'
import { REPO_ROOT } from './harness.ts'

/** Directories never scanned (generated output and dependencies). */
const SKIP_DIRS = new Set(['node_modules', 'dist', 'generated', '.generated', 'test', '.turbo'])

/** Lists source files with the given extensions below `dir`, iteratively. */
function listSources(dir: string, exts: readonly string[]): string[] {
  const out: string[] = []
  const stack = [dir]
  while (stack.length > 0) {
    const cur = stack.pop() as string
    for (const name of readdirSync(cur)) {
      const full = join(cur, name)
      if (statSync(full).isDirectory()) {
        if (!SKIP_DIRS.has(name)) stack.push(full)
      } else if (exts.some((e) => name.endsWith(e))) out.push(full)
    }
  }
  return out
}

/** Source roots of the two platform apps and every part plugin package. */
function scanRoots(): string[] {
  const roots = [
    'apps/part-console/src',
    'apps/part-console/metadata',
    'apps/part-editor/src',
    'apps/part-editor/metadata'
  ]
  for (const pkg of readdirSync(join(REPO_ROOT, 'packages'))) {
    if (pkg.startsWith('part-plugin-') || pkg === 'part-layouts') roots.push(`packages/${pkg}/src`)
  }
  return roots
    .map((r) => join(REPO_ROOT, r))
    .filter((r) => {
      try {
        return statSync(r).isDirectory()
      } catch {
        return false
      }
    })
}

/** Finds `pattern` per line in every scanned source; returns `path:line: text` hits. */
function grepSources(pattern: RegExp, exts: readonly string[] = ['.ts', '.tsx']): string[] {
  const hits: string[] = []
  for (const root of scanRoots()) {
    for (const file of listSources(root, exts)) {
      const lines = readFileSync(file, 'utf8').split('\n')
      for (let i = 0; i < lines.length; i += 1) {
        if (pattern.test(lines[i] ?? ''))
          hits.push(
            `${relative(REPO_ROOT, file)}:${i + 1}: ${(lines[i] ?? '').trim().slice(0, 140)}`
          )
      }
    }
  }
  return hits
}

describe('A01 source rules', () => {
  it('has no locale-conditional UI text (including isZh/isEn aliases)', () => {
    const localeTest = String.raw`(?:\bis(?:Zh|En|Chinese|English)\b|locale\s*===?\s*['"](?:zh|en)|lang\s*===?\s*['"](?:zh|en))`
    // A branch that only normalizes the locale tag itself (`? 'zh' : 'en'`) is not UI text.
    const hits = grepSources(
      new RegExp(`${localeTest}[^?\\n]*\\?\\s*['"\`](?!(?:zh|en)(?:-[A-Z]{2})?['"\`])`)
    )
    expect(hits).toEqual([])
  })

  it('has no branching on part ids in app or plugin code', () => {
    const hits = grepSources(/\bpartId\s*===?\s*['"]|\bpart\s*===?\s*['"][a-z-]+:[a-z-]+['"]/)
    expect(hits).toEqual([])
  })

  it('has no inline style objects in app sources or app metadata', () => {
    const appHits = grepSources(/style=\{\{/).filter((h) => h.startsWith('apps/'))
    const jsonHits = grepSources(/"style"\s*:\s*\{/, ['.json']).filter((h) => h.startsWith('apps/'))
    expect([...appHits, ...jsonHits]).toEqual([])
  })

  it('lints app metadata', () => {
    for (const app of ['part-console', 'part-editor']) {
      const pkg = JSON.parse(
        readFileSync(join(REPO_ROOT, 'apps', app, 'package.json'), 'utf8')
      ) as { scripts: Record<string, string> }
      expect(pkg.scripts.lint, `${app} lint script`).toMatch(/\bmetadata\b/)
    }
  })

  it('keeps every Demo UI text in the message catalog, not as a literal', () => {
    const demo = join(REPO_ROOT, 'examples/orders-app')
    const hits: string[] = []
    // Page and fragment JSON: user-visible keys must hold a `{ "$t": … }` reference.
    const jsonKey =
      /"(header|label|emptyText|title|description|placeholder|text|caption|alt|tooltip)"\s*:\s*"[^"]*[A-Za-z\p{Script=Han}]/u
    // Part and model sources: literal labels, English fallbacks and literal validation messages.
    const tsText =
      /\b(label|header|title|placeholder|emptyText|description|caption)\s*:\s*['"`][A-Z\p{Script=Han}]|\?\?\s*['"`][A-Z\p{Script=Han}]|return\s+['"`][A-Z\p{Script=Han}][^'"`]*\s/u
    for (const [dir, pattern, exts] of [
      ['pages', jsonKey, ['.json']],
      ['fragments', jsonKey, ['.json']],
      ['parts', tsText, ['.ts', '.tsx']],
      ['models', tsText, ['.ts']]
    ] as const) {
      const root = join(demo, dir)
      try {
        statSync(root)
      } catch {
        continue
      }
      for (const file of listSources(root, exts)) {
        const lines = readFileSync(file, 'utf8').split('\n')
        for (let i = 0; i < lines.length; i += 1) {
          if (pattern.test(lines[i] ?? ''))
            hits.push(`${relative(REPO_ROOT, file)}:${i + 1}: ${(lines[i] ?? '').trim()}`)
        }
      }
    }
    expect(hits).toEqual([])
  })

  it('gives every Demo store, derive, resource, effect, model and context a zh/en title', () => {
    const demo = join(REPO_ROOT, 'examples/orders-app')
    const missing: string[] = []
    for (const dir of ['stores', 'derives', 'resources', 'effects', 'models', 'contexts']) {
      const root = join(demo, dir)
      try {
        statSync(root)
      } catch {
        continue
      }
      for (const file of listSources(root, ['.ts'])) {
        const src = readFileSync(file, 'utf8')
        if (!/export default define\w+\(/.test(src)) continue
        if (!/\btitle\s*:\s*\{\s*zh\s*:\s*['"`][^'"`]*\p{Script=Han}/u.test(src))
          missing.push(relative(REPO_ROOT, file))
      }
    }
    expect(missing).toEqual([])
  })

  it('keeps the platform apps clean under `partom check --strict`', () => {
    for (const app of ['part-console', 'part-editor']) {
      const run = spawnSync(
        'bun',
        [
          join(REPO_ROOT, 'packages/partom-cli/src/cli.ts'),
          'check',
          '--project',
          join(REPO_ROOT, 'apps', app, 'metadata'),
          '--strict'
        ],
        { encoding: 'utf8' }
      )
      const out = `${run.stdout}${run.stderr}`
      const messages = out.match(/"message": "(?:[^"\\]|\\.)*"/g) ?? []
      expect(messages, `${app} strict findings`).toEqual([])
      expect(out, `${app} strict check`).toMatch(/"ok": true/)
    }
  })

  it('formats app metadata with the repository formatter (size limits count formatted code)', () => {
    for (const app of ['part-console', 'part-editor']) {
      const run = spawnSync('bun', ['x', 'oxfmt', '--check', 'metadata'], {
        cwd: join(REPO_ROOT, 'apps', app),
        encoding: 'utf8'
      })
      expect(run.status, `${app} metadata formatting:\n${run.stdout}${run.stderr}`).toBe(0)
    }
  })

  it('uses Tailwind’s own candidate scanner, not a home-made regex', () => {
    const src = readFileSync(join(REPO_ROOT, 'packages/part-host/src/compile-tailwind.ts'), 'utf8')
    expect(src).not.toMatch(/TOKEN_PATTERN|content\.match\(/)
  })
})
