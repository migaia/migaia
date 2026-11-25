import { describe, expect, it } from 'vitest'
import { collectDefinitions, collectStores, descriptorView, type IPartNode } from '../src/index.ts'
import { issuesOf, metadataDescriptors, rulesOf } from './fixtures/metadata.ts'

/** Box root subscribing `click` with the given args and handler. */
const click = (args: unknown, handler = 'eff@1'): IPartNode => ({
  tag: 'box@1',
  facets: { events: { click: { handler, args } as never } }
})

describe('subscription args', () => {
  it('allows $item only inside templates', () => {
    const args = { id: { $item: 'id' }, n: 1 }
    expect(
      rulesOf({ tag: 'list@1', template: { itemKey: 'id', items: [], node: click(args) } })
    ).toEqual([])
    expect(rulesOf(click(args))).toEqual(['events.args-binding'])
  })

  it('evaluates nested references and locates them', () => {
    const args = { a: { b: [{ $derive: 'a@1' }, { $state: 'page.x' }] } }
    expect(rulesOf(click(args))).toEqual([])
    const blueprint = { id: 'a', version: 1, root: click(args) }
    const catalog = descriptorView(metadataDescriptors)
    expect(
      collectDefinitions([blueprint], catalog, { located: true }).find(
        (ref) => ref.kind === 'derive'
      )?.path
    ).toBe('/facets/events/click/args/a/b/0')
    expect(collectStores([blueprint], { located: true })[0]!.path).toBe(
      '/facets/events/click/args/a/b/1'
    )
  })

  it('checks $merge and unknown $ keys', () => {
    expect(
      rulesOf(
        click({
          $merge: [{ $state: 'page.form.values' }, { project: { $state: 'router.params.project' } }]
        })
      )
    ).toEqual([])
    for (const args of [
      { $merge: [] },
      { $merge: Array.from({ length: 9 }, () => ({})) },
      { $merge: 1 },
      { x: { $foo: 1 } }
    ])
      expect(rulesOf(click(args))).toEqual(['events.args-binding'])
  })

  it('warns when literal args break the effect schema, without required checks under $merge', () => {
    expect(issuesOf(click({ id: 1 }, 'save@1'))).toEqual(['events.args-schema click.args.id'])
    expect(rulesOf(click({ n: 1 }, 'save@1'))).toEqual(['events.args-schema'])
    expect(rulesOf(click({ $merge: [{ n: 1 }] }, 'save@1'))).toEqual([])
    expect(rulesOf(click({ id: { $state: 'page.id' } }, 'save@1'))).toEqual([])
  })

  it('restricts chain references on the subscription itself', () => {
    expect(rulesOf(click({ x: { $origin: 'id' } }))).toEqual(['events.args-binding'])
    expect(rulesOf(click({ x: { $error: 'code' } }))).toEqual(['events.args-binding'])
    expect(rulesOf(click({ x: { $route: 'params.project' } }))).toEqual([])
  })

  it('checks ten thousand nodes linearly', () => {
    const children = Array.from({ length: 10000 }, () => click({ a: { $state: 'page.a' } }))
    const start = performance.now()
    expect(rulesOf({ tag: 'list@1', children })).toEqual([])
    expect(performance.now() - start).toBeLessThan(3000)
  })
})
