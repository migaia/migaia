import { describe, expect, it } from 'vitest'
import { diffJsonDocument, diffProjectTrees, TreeDiffStatus } from '../src/platform/delivery.ts'

/** Builds a synthetic JSON metadata document with `count` child nodes, changing index 5 to `value`. */
function makeMetadataDoc(count: number, value: string): Record<string, unknown> {
  /** Synthetic child node array. */
  const children: Record<string, unknown>[] = []
  for (let i = 0; i < count; i += 1) {
    children.push({ id: `n-${i}`, part: 'shadcn:card', props: { v: i === 5 ? value : 'x' } })
  }
  return { id: 'home', route: '/', root: { id: 'root', part: 'box', children } }
}

/** Builds a synthetic project file hash map with `count` entries, changing entry 5 to `tag`. */
function makeTreeMap(count: number, tag: string): Record<string, string> {
  /** Synthetic `path -> hash` record. */
  const out: Record<string, string> = {}
  for (let i = 0; i < count; i += 1) {
    out[`pages/page-${i}.json`] = i === 5 ? `sha256-${tag}` : `sha256-base-${i}`
  }
  return out
}

/**
 * Intentionally quadratic tree diff reference used to prove the deterministic linear-growth oracle
 * rejects O(n^2) implementations (red->green proof).
 */
function quadraticTreeDiffWork(
  before: Readonly<Record<string, string>>,
  after: Readonly<Record<string, string>>
): number {
  /** Keys from `before` and `after`. */
  const beforeKeys = Object.keys(before)
  const afterKeys = Object.keys(after)
  /** Quadratic pairwise comparison counter. */
  let comparisons = 0
  for (const bk of beforeKeys) {
    for (const ak of afterKeys) {
      comparisons += 1
      if (bk === ak) break
    }
  }
  return comparisons
}

/** Asserts that `work(2N) / work(N)` stays within linear O(n) growth bounds (<= 2.2x). */
function isLinearGrowth(workN: number, work2N: number): boolean {
  return work2N / workN <= 2.2
}

describe('diffJsonDocument & diffProjectTrees deterministic linear complexity', () => {
  it('computes exact JSON patches and scales strictly linearly in deterministic work count', () => {
    /** Work count at N = 500 nodes. */
    const small = diffJsonDocument(makeMetadataDoc(500, 'a'), makeMetadataDoc(500, 'b'))
    /** Work count at 2N = 1000 nodes. */
    const large = diffJsonDocument(makeMetadataDoc(1000, 'a'), makeMetadataDoc(1000, 'b'))

    expect(small.ops).toEqual([{ op: 'replace', path: '/root/children/5/props/v', value: 'b' }])
    expect(large.ops).toEqual([{ op: 'replace', path: '/root/children/5/props/v', value: 'b' }])
    expect(small.workCount).toBeGreaterThan(0)
    // Deterministic work ratio at 2x input size must be <= 2.2 (no wall-clock flakes).
    expect(isLinearGrowth(small.workCount, large.workCount)).toBe(true)
    expect(large.workCount / small.workCount).toBeLessThanOrEqual(2.05)
  })

  it('diffs project file trees accurately in O(n) work and rejects quadratic growth', () => {
    /** Before/after tree hash maps with add, remove, and modify cases. */
    const before = {
      'pages/home.json': 'sha256-aaa',
      'pages/old.json': 'sha256-bbb',
      'stores/cart.ts': 'sha256-ccc'
    }
    const after = {
      'pages/home.json': 'sha256-aaa',
      'pages/new.json': 'sha256-ddd',
      'stores/cart.ts': 'sha256-eee'
    }
    /** Computed tree diff. */
    const diff = diffProjectTrees(before, after)
    expect(diff.added).toEqual(['pages/new.json'])
    expect(diff.removed).toEqual(['pages/old.json'])
    expect(diff.modified).toEqual(['stores/cart.ts'])
    expect(diff.entries).toEqual([
      { path: 'pages/old.json', status: TreeDiffStatus.removed, beforeHash: 'sha256-bbb' },
      {
        path: 'stores/cart.ts',
        status: TreeDiffStatus.modified,
        beforeHash: 'sha256-ccc',
        afterHash: 'sha256-eee'
      },
      { path: 'pages/new.json', status: TreeDiffStatus.added, afterHash: 'sha256-ddd' }
    ])
    expect(diff.workCount).toBe(6)

    /** Observed callback counter proving `onStep` matches `workCount`. */
    let observedSteps = 0
    /** Small tree diff (N = 400). */
    const smallTree = diffProjectTrees(makeTreeMap(400, 'v1'), makeTreeMap(400, 'v2'), {
      onStep: () => {
        observedSteps += 1
      }
    })
    /** Large tree diff (2N = 800). */
    const largeTree = diffProjectTrees(makeTreeMap(800, 'v1'), makeTreeMap(800, 'v2'))
    expect(observedSteps).toBe(smallTree.workCount)
    expect(isLinearGrowth(smallTree.workCount, largeTree.workCount)).toBe(true)

    // Red->green proof: the same oracle rejects a quadratic implementation (~4x growth at 2N).
    /** Quadratic work at N = 400. */
    const quadSmall = quadraticTreeDiffWork(makeTreeMap(400, 'v1'), makeTreeMap(400, 'v2'))
    /** Quadratic work at 2N = 800. */
    const quadLarge = quadraticTreeDiffWork(makeTreeMap(800, 'v1'), makeTreeMap(800, 'v2'))
    expect(isLinearGrowth(quadSmall, quadLarge)).toBe(false)
    expect(quadLarge / quadSmall).toBeGreaterThan(3.5)
  })
})
