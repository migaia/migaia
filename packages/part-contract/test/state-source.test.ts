/* oxlint-disable unicorn/no-thenable -- `then` is the chain field of a subscription by contract. */
import { describe, expect, it } from 'vitest'
import {
  createRuleEngine,
  DEFAULT_STATE_SOURCES,
  expandFragments,
  isStoreSource,
  isWritableSource,
  parseAddress,
  parseBlueprint,
  REFERENCE_SOURCES,
  referenceSource,
  STATE_SOURCE_ORDER,
  StateSource,
  stateSourceOf,
  valueRefKey,
  type ICatalogView,
  type IDescriptor,
  type IIssue,
  type IPartNode,
  type IStoreDescriptor
} from '../src/index.ts'
import { builtinRules } from '../src/doctor/index.ts'
import { createTestCatalog, ruleDescriptors } from './fixtures/catalog.ts'
import { metadataDescriptors, rulesOf } from './fixtures/metadata.ts'

/** Stores of a host: the built-ins plus a context store `cart` and a signals store `local`. */
const stores: readonly IStoreDescriptor[] = [
  { namespace: 'page', source: 'context' },
  { namespace: 'section', source: 'context' },
  { namespace: 'part', source: 'signals' },
  { namespace: 'cart', source: 'context' },
  { namespace: 'local', source: 'signals' },
  // A forged registration (bypassing defineStateStore) declaring a read-only class.
  { namespace: 'forged', source: 'props' as never }
]

/** Metadata catalog view that also reports the host's stores. */
const view: ICatalogView = { ...createTestCatalog(metadataDescriptors), stores: () => stores }

/** Rule ids of a root box `root` subscribing `click` with the given subscription. */
function sourceRules(subscription: Record<string, unknown>): string[] {
  /** Engine over the store-aware view. */
  const engine = createRuleEngine({ rules: builtinRules, catalog: view })
  return engine
    .run(
      'resolved',
      parseBlueprint({
        id: 'bp',
        version: 1,
        root: { tag: 'box@1', id: 'root', facets: { events: { click: subscription } } }
      })
    )
    .map((issue: IIssue) => issue.rule)
    .filter((rule) => rule === 'state.source-write')
}

/** A `part.set-state@1` subscription writing one path. */
const write = (path: unknown): Record<string, unknown> => ({
  handler: 'part.set-state@1',
  args: { path, value: 1 }
})

describe('state source classes', () => {
  it('fixes the four classes, the built-in namespaces and the reference keys', () => {
    expect(StateSource).toEqual({
      context: 'context',
      signals: 'signals',
      props: 'props',
      resource: 'resource'
    })
    expect(STATE_SOURCE_ORDER).toEqual(['context', 'signals', 'props', 'resource'])
    expect(DEFAULT_STATE_SOURCES).toEqual({ page: 'context', section: 'context', part: 'signals' })
    expect(REFERENCE_SOURCES).toEqual({
      $prop: 'props',
      $item: 'props',
      $resource: 'resource',
      $route: 'context',
      $hook: 'signals',
      $t: 'context'
    })
  })

  it('classifies references by key, and $state by its namespace', () => {
    expect(referenceSource({ $prop: 'title' })).toBe('props')
    expect(referenceSource({ $item: 'id' })).toBe('props')
    expect(referenceSource({ $resource: 'cmd.org.listProjects@1', path: 'data' })).toBe('resource')
    expect(referenceSource({ $route: 'params.id' })).toBe('context')
    expect(referenceSource({ $state: 'page.x' })).toBe('context')
    expect(referenceSource({ $state: 'section.x' })).toBe('context')
    expect(referenceSource({ $state: 'part.a.b' })).toBe('signals')
    expect(referenceSource({ $state: ['cart', 'items'] }, stores)).toBe('context')
    expect(referenceSource({ $state: 'local.x' }, stores)).toBe('signals')
    expect(referenceSource({ $state: 'unknown.x' }, stores)).toBeUndefined()
    expect(referenceSource({ $derive: 'a@1' })).toBeUndefined()
    expect(referenceSource({ $event: 'value' })).toBeUndefined()
    expect(stateSourceOf('cart', stores)).toBe('context')
  })

  it('keeps props and resource read-only; only context and signals may be declared', () => {
    expect(isWritableSource('context')).toBe(true)
    expect(isWritableSource('signals')).toBe(true)
    expect(isWritableSource('props')).toBe(false)
    expect(isWritableSource('resource')).toBe(false)
    expect(isStoreSource('context')).toBe(true)
    expect(isStoreSource('signals')).toBe(true)
    expect(isStoreSource('props')).toBe(false)
    expect(isStoreSource('resource')).toBe(false)
  })
})

describe('state.source-write', () => {
  it('accepts context writes and signals writes under the part own address', () => {
    expect(sourceRules(write('page.x'))).toEqual([])
    expect(sourceRules(write('cart.items'))).toEqual([])
    expect(sourceRules(write(['cart', { $event: 'value' }]))).toEqual([])
    expect(sourceRules(write('part.root.open'))).toEqual([])
    expect(sourceRules(write('local.root'))).toEqual([])
    expect(sourceRules({ handler: 'eff@1', into: 'page.run' })).toEqual([])
  })

  it('rejects signals writes owned by another part, through args, into and chain steps', () => {
    expect(sourceRules(write('part.other.open'))).toEqual(['state.source-write'])
    expect(sourceRules(write(['local', 'other']))).toEqual(['state.source-write'])
    expect(sourceRules({ handler: 'eff@1', into: 'part.rooted' })).toEqual(['state.source-write'])
    expect(sourceRules({ handler: 'eff@1', then: [write('part.other.x')] })).toEqual([
      'state.source-write'
    ])
    expect(sourceRules({ handler: 'eff@1', catch: write('local.x') })).toEqual([
      'state.source-write'
    ])
  })

  it('rejects writes to a namespace declared with a read-only class', () => {
    expect(sourceRules(write('forged.x'))).toEqual(['state.source-write'])
  })
})

describe('old reference keys', () => {
  it('rejects $row, $param and @row: after the rename', () => {
    expect(valueRefKey({ $row: 'id' })).toBeUndefined()
    expect(valueRefKey({ $item: 'id' })).toBe('$item')
    /** Template whose row node reads a field with the given reference. */
    const template = (ref: unknown): IPartNode => ({
      tag: 'list@1',
      template: { itemKey: 'id', items: [], node: { tag: 'box@1', when: ref } as IPartNode }
    })
    expect(rulesOf(template({ $item: 'id' }))).toEqual([])
    expect(rulesOf(template({ $row: 'id' }))).toContain('node.when-binding')
    expect(() => parseAddress('bp/list/box@row:1')).toThrow(
      expect.objectContaining({ code: 'ADDRESS_INVALID' })
    )
    expect(parseAddress('bp/list/box@item:1').itemKey).toBe('1')
    /** Fragment still written with the old placeholder. */
    const old: IDescriptor = {
      kind: 'fragment',
      id: 'old@1',
      fragment: { node: { tag: 'chip@1', facets: { props: { text: { $param: 'title' } } } } }
    }
    /** Expansion of one usage passing `title`. */
    const expansion = expandFragments(
      parseBlueprint({
        id: 'bp',
        version: 1,
        root: { tag: 'old@1', id: 'use', facets: { props: { title: 'A' } } }
      }),
      createTestCatalog([...ruleDescriptors, old])
    )
    /** The expanded chip's text: the old placeholder is not substituted. */
    const text = [...expansion.index.entries()].find((entry) => entry.node.tag === 'chip@1')?.node
      .facets?.props?.text
    expect(text).toEqual({ $param: 'title' })
  })
})
