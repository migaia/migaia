import { describe, expect, it } from 'vitest'
import {
  applyPatch,
  diffBlueprint,
  diffDraftContent,
  type IBlueprint,
  type IPartNode
} from '../src/index.ts'

/** Deep-freezes a value so a mutating diff would throw. */
function freeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null) {
    Object.freeze(value)
    for (const child of Object.values(value)) freeze(child)
  }
  return value
}

/** Blueprint from a root node. */
const bp = (root: IPartNode): IBlueprint => ({ id: 'b', version: 1, root })

/** Before/after pairs covering the documented edit shapes. */
const pairs: [IBlueprint, IBlueprint][] = [
  [
    bp({ tag: 'a@1', facets: { props: { x: 1 } } }),
    bp({ tag: 'a@1', facets: { props: { x: 2 } } })
  ],
  [
    bp({ tag: 'a@1', facets: { props: { x: 1 } } }),
    bp({ tag: 'a@1', facets: { props: { y: 1 } } })
  ],
  [
    bp({ tag: 'a@1', children: [{ tag: 'b@1' }] }),
    bp({ tag: 'a@1', children: [{ tag: 'b@1' }, { tag: 'c@1' }, { tag: 'd@1' }] })
  ],
  [
    bp({ tag: 'a@1', children: [{ tag: 'b@1' }, { tag: 'c@1' }, { tag: 'd@1' }] }),
    bp({ tag: 'a@1', children: [{ tag: 'b@1' }] })
  ],
  [
    bp({ tag: 'a@1', children: [{ tag: 'b@1' }, { tag: 'c@1' }] }),
    bp({ tag: 'a@1', children: [{ tag: 'c@1' }, { tag: 'b@1' }] })
  ],
  [
    bp({ tag: 'a@1', facets: { props: { x: [1] } } }),
    bp({ tag: 'a@1', facets: { props: { x: { y: 1 } } } })
  ],
  [
    bp({
      tag: 'a@1',
      children: [{ tag: 'b@1', children: [{ tag: 'c@1', facets: { props: { deep: 'x' } } }] }]
    }),
    bp({
      tag: 'a@1',
      children: [{ tag: 'b@1', children: [{ tag: 'c@1', facets: { props: { deep: 'y' } } }] }]
    })
  ]
]

describe('diffBlueprint', () => {
  it('produces a patch that turns before into after with add/remove/replace only', () => {
    for (const [before, after] of pairs) {
      const ops = diffBlueprint(freeze(before), freeze(after))
      expect(applyPatch(before, ops)).toEqual(after)
      expect(ops.every((op) => op.op === 'add' || op.op === 'remove' || op.op === 'replace')).toBe(
        true
      )
    }
    expect(diffBlueprint(pairs[0]![0], pairs[0]![0])).toEqual([])
  })

  it('stays linear on large documents', () => {
    const make = (count: number, value: string) =>
      bp({
        tag: 'a@1',
        children: Array.from({ length: count }, (_, i) => ({
          tag: 'c@1',
          facets: { props: { v: i === 5 ? value : 'x' } }
        }))
      })
    const time = (count: number) => {
      const before = make(count, 'x')
      const after = make(count, 'y')
      const start = performance.now()
      expect(diffBlueprint(before, after)).toHaveLength(1)
      return performance.now() - start
    }
    time(1000)
    const small = time(10000)
    expect(small).toBeLessThan(200)
    const large = time(20000)
    expect(large).toBeLessThan(Math.max(small * 4, 50))
  })
})

describe('diffDraftContent', () => {
  it('lists changed blueprints, modules and locks', () => {
    const base = bp({ tag: 'a@1' })
    const before = {
      blueprints: { home: base },
      modules: { 'a.ts': 'x', 'b.ts': 'y' },
      locks: { 'm@1': 'h1' }
    }
    const after = {
      blueprints: { home: base, next: bp({ tag: 'n@1' }) },
      modules: { 'a.ts': 'z' },
      locks: { 'm@1': 'h2' }
    }
    const diff = diffDraftContent(before, after)
    expect(diff.blueprints).toEqual(['next'])
    expect(diff.modules).toEqual(['a.ts', 'b.ts'])
    expect(diff.locks).toEqual(['m@1'])
    expect(diff.patch.map((group) => group.key)).toEqual(['next', 'a.ts', 'b.ts'])
    expect(diff.patch[0]!.ops).toEqual([{ op: 'add', path: '', value: after.blueprints.next }])
    expect(diff.patch[1]!.ops).toEqual([{ op: 'replace', path: '', value: 'z' }])
    expect(diff.patch[2]!.ops).toEqual([{ op: 'remove', path: '' }])
    expect(diffDraftContent(before, before)).toEqual({
      patch: [],
      blueprints: [],
      modules: [],
      locks: []
    })
  })
})
