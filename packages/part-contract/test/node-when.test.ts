import { describe, expect, it } from 'vitest'
import {
  collectDefinitions,
  collectStores,
  conditionRefs,
  descriptorView,
  isCondition,
  isValueRef,
  valueRefPath,
  type IPartNode
} from '../src/index.ts'
import { metadataDescriptors, rulesOf } from './fixtures/metadata.ts'

/** Box root with a `when` condition. */
const withWhen = (when: unknown): IPartNode => ({ tag: 'box@1', when }) as IPartNode
/** Template host whose row node carries `when`. */
const inTemplate = (when: unknown): IPartNode => ({
  tag: 'list@1',
  template: { itemKey: 'id', items: [], node: { tag: 'box@1', when } as IPartNode }
})
/** Nested `$not` chain of the given depth. */
const nested = (depth: number): unknown =>
  depth === 0 ? { $state: 'page.x' } : { $not: nested(depth - 1) }
/** Seventeen-leaf condition. */
const seventeen = {
  $or: [
    { $and: Array.from({ length: 8 }, () => ({ $state: 'page.a' })) },
    { $and: Array.from({ length: 8 }, () => ({ $state: 'page.b' })) },
    { $state: 'page.c' }
  ]
}

describe('node when', () => {
  it('accepts value references and conditions', () => {
    expect(rulesOf(withWhen({ $state: 'page.ok' }))).toEqual([])
    expect(rulesOf(withWhen({ $derive: 'can-edit@1' }))).toEqual([])
    expect(
      rulesOf(withWhen({ $resource: 'cmd.org.listProjects@1', path: 'data.can.write' }))
    ).toEqual([])
    expect(rulesOf(withWhen({ $route: 'params.project' }))).toEqual([])
    expect(rulesOf(withWhen({ $eq: [{ $state: 'page.mode' }, 'edit'] }))).toEqual([])
    expect(
      rulesOf(
        withWhen({
          $in: [{ $resource: 'cmd.org.listProjects@1', path: 'status' }, ['ready', 'refreshing']]
        })
      )
    ).toEqual([])
    expect(rulesOf(inTemplate({ $not: { $eq: [{ $item: 'id' }, null] } }))).toEqual([])
    expect(
      rulesOf(withWhen({ $not: { $resource: 'cmd.org.listProjects@1', path: 'data.can.write' } }))
    ).toEqual([])
    expect(
      rulesOf(
        inTemplate({ $and: [{ $state: 'page.ok' }, { $or: [{ $derive: 'a@1' }, { $item: 'x' }] }] })
      )
    ).toEqual([])
    expect(
      rulesOf({ tag: 'box@1', facets: { attrs: { hidden: { $not: { $state: 'page.ok' } } } } })
    ).toEqual([])
  })

  it('reports malformed conditions and unknown ids', () => {
    const bad = [
      true,
      { $event: 'x' },
      { $item: 'id' },
      { $origin: 'x' },
      { $previous: 'x' },
      { $error: 'code' },
      { $eq: ['edit', { $state: 'x' }] },
      { $eq: [{ $state: 'x' }, { $state: 'y' }] },
      { $eq: [{ $state: 'x' }, { a: 1 }] },
      { $in: [{ $state: 'x' }, []] },
      { $in: [{ $state: 'x' }, Array.from({ length: 17 }, (_, i) => i)] },
      { $and: [{ $state: 'page.a' }] },
      { $and: Array.from({ length: 9 }, () => ({ $state: 'page.a' })) },
      nested(5),
      seventeen,
      { $not: 1 },
      {
        $and: [{ $state: 'page.a' }, { $state: 'page.b' }],
        $or: [{ $state: 'page.a' }, { $state: 'page.b' }]
      }
    ]
    for (const when of bad) expect(rulesOf(withWhen(when))).toEqual(['node.when-binding'])
    expect(rulesOf(withWhen(nested(4)))).toEqual([])
    expect(rulesOf(withWhen({ $derive: 'ghost@1' }))).toEqual(['node.when-unknown'])
    expect(
      rulesOf({ tag: 'box@1', facets: { attrs: { hidden: { $and: [{ $state: 'page.a' }] } } } })
    ).toEqual(['node.when-binding'])
    // Position-only problems (a leaf kind not allowed on nodes) are well-formed conditions; the rest are not.
    for (const when of bad.slice(6))
      if (isCondition(when)) throw new Error(`isCondition accepted ${JSON.stringify(when)}`)
    expect(bad.slice(0, 6).filter((when) => isCondition(when))).toHaveLength(5)
  })

  it('classifies value references and lists condition leaves', () => {
    const refs = [
      [{ $state: 'page.a' }, 'page.a'],
      [{ $derive: 'a@1' }, ''],
      [{ $derive: 'a@1', path: 'b.c' }, 'b.c'],
      [{ $item: 'id' }, 'id'],
      [{ $event: 'files.0' }, 'files.0'],
      [{ $resource: 'r@1', path: 'data.x' }, 'data.x'],
      [{ $route: 'params.p' }, 'params.p'],
      [{ $origin: 'id' }, 'id'],
      [{ $previous: 'choice' }, 'choice'],
      [{ $error: 'code' }, 'code']
    ] as const
    for (const [ref, path] of refs) {
      expect(isValueRef(ref)).toBe(true)
      expect(valueRefPath(ref)).toBe(path)
    }
    expect(isValueRef({})).toBe(false)
    expect(
      conditionRefs({
        $and: [{ $state: 'page.a' }, { $or: [{ $derive: 'a@1' }, { $eq: [{ $route: 'p' }, 'x'] }] }]
      })
    ).toEqual([{ $state: 'page.a' }, { $derive: 'a@1' }, { $route: 'p' }])
    expect(conditionRefs({ $in: [{ $state: 'page.m' }, ['a']] })).toEqual([{ $state: 'page.m' }])
  })

  it('locates condition leaves', () => {
    const catalog = descriptorView(metadataDescriptors)
    const blueprint = {
      id: 'w',
      version: 1,
      root: {
        tag: 'box@1',
        when: { $and: [{ $state: 'page.ok' }, { $or: [{ $derive: 'a@1' }, { $state: 'page.b' }] }] }
      } as IPartNode
    }
    expect(
      collectDefinitions([blueprint], catalog, { located: true }).map(
        (ref) => `${ref.kind} ${ref.path}`
      )
    ).toEqual(['tag ', 'derive /when/$and/1/$or/0'])
    expect(collectStores([blueprint], { located: true }).map((ref) => ref.path)).toEqual([
      '/when/$and/0',
      '/when/$and/1/$or/1'
    ])
    const not = {
      id: 'n',
      version: 1,
      root: { tag: 'box@1', when: { $not: { $derive: 'a@1' } } } as IPartNode
    }
    expect(collectDefinitions([not], catalog, { located: true }).map((ref) => ref.path)).toEqual([
      '',
      '/when/$not'
    ])
    expect(
      collectDefinitions(
        [{ id: 'p', version: 1, root: { tag: 'box@1', when: { $derive: 'a@1' } } as IPartNode }],
        catalog,
        { located: true }
      )[1]!.path
    ).toBe('/when')
  })
})
