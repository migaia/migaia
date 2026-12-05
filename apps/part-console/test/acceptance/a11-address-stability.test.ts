/**
 * Acceptance A11 (continued) — editor addresses are stable and escape exemptions stay pinned:
 *
 * - Two dev generations of the same editor and console metadata mark the same set of node addresses
 *   and give the same graph node keys, so an address an agent saved still names the same node after
 *   a regeneration.
 * - Each platform app's escape exemption budget (`part.exemptions.json`, absent means 0) is at most
 *   the budget pinned here. The budget may only go down: raising it needs a reviewer edit of this
 *   file.
 */
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { REPO_ROOT } from './harness.ts'

/** The partom CLI entry run from source. */
const CLI = join(REPO_ROOT, 'packages/partom-cli/src/cli.ts')

/** Metadata folders of the two platform apps. */
const APPS = {
  editor: join(REPO_ROOT, 'apps/part-editor/metadata'),
  console: join(REPO_ROOT, 'apps/part-console/metadata')
} as const

/** Pinned escape exemption budget of each app; neither app needs an exemption. */
const PINNED_BUDGET: Readonly<Record<keyof typeof APPS, number>> = { editor: 0, console: 0 }

/** Output folders made by this file, removed after it. */
const made: string[] = []

/** Generates `metadata` in dev mode into a fresh folder; returns it. */
function generateDev(metadata: string): string {
  /** Fresh output folder. */
  const out = mkdtempSync(join(tmpdir(), 'tianshu-a11-stable-'))
  made.push(out)
  /** Generator run. */
  const run = spawnSync(process.execPath, [CLI, 'generate', '--project', metadata, '--out', out], {
    encoding: 'utf8'
  })
  expect(run.status, `${run.stdout}${run.stderr}`).toBe(0)
  return out
}

/** Every `data-address` value the generated pages and fragments of `out` mark, sorted. */
function addresses(out: string): readonly string[] {
  /** Addresses found. */
  const found = new Set<string>()
  for (const dir of ['pages', 'fragments']) {
    if (!existsSync(join(out, dir))) continue
    for (const entry of readdirSync(join(out, dir))) {
      if (!entry.endsWith('.tsx')) continue
      /** Generated source of one page or fragment. */
      const source = readFileSync(join(out, dir, entry), 'utf8')
      for (const match of source.matchAll(/["']?data-address["']?\s*[=:]\s*["'](node:[^"']+)["']/g))
        if (match[1] !== undefined) found.add(match[1])
    }
  }
  return [...found].sort()
}

/** Graph node keys of the generated `out`, sorted. */
function graphKeys(out: string): readonly string[] {
  /** Generated graph. */
  const graph = JSON.parse(readFileSync(join(out, 'graph.json'), 'utf8')) as {
    readonly nodes: readonly { readonly key: string }[]
  }
  return graph.nodes.map((node) => node.key).sort()
}

afterAll(() => {
  for (const dir of made) rmSync(dir, { recursive: true, force: true })
})

describe('A11 address stability and pinned budgets', () => {
  it.each(['editor', 'console'] as const)(
    'gives the same %s addresses and graph keys on two generations',
    (app) => {
      /** First and second dev output. */
      const [first, second] = [generateDev(APPS[app]), generateDev(APPS[app])]
      /** Addresses of the first generation. */
      const firstAddresses = addresses(first)
      expect(firstAddresses.length).toBeGreaterThan(0)
      expect(addresses(second)).toEqual(firstAddresses)
      expect(graphKeys(second)).toEqual(graphKeys(first))
    },
    120_000
  )

  it.each(['editor', 'console'] as const)(
    'keeps the %s exemption budget at or under its pinned value',
    (app) => {
      /** Exemption ledger at the project root. */
      const ledger = join(APPS[app], 'part.exemptions.json')
      /** Budget the ledger declares; no ledger means none. */
      const budget = existsSync(ledger)
        ? (JSON.parse(readFileSync(ledger, 'utf8')) as { readonly budget: number }).budget
        : 0
      expect(budget).toBeLessThanOrEqual(PINNED_BUDGET[app])
    }
  )
})
