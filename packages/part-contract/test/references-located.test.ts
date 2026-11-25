import { describe, expect, it } from 'vitest'
import {
  collectDefinitions,
  collectStores,
  createAddressIndex,
  descriptorView,
  type IBlueprint,
  type ICatalogView,
  type IDescriptor
} from '../src/index.ts'
import { ASSET_HASH, legacyBlueprint, locatedDescriptors } from './fixtures/located.ts'

/** Catalog view of the fixture descriptors. */
const catalog = descriptorView(locatedDescriptors)

/** Fixture extended with an asset, a state value and a motion state binding. */
const full: IBlueprint = {
  ...legacyBlueprint,
  id: 'full',
  root: {
    ...legacyBlueprint.root,
    facets: {
      ...legacyBlueprint.root.facets,
      props: {
        ...legacyBlueprint.root.facets?.props,
        value: { $state: 'page.value' },
        src: `asset:${ASSET_HASH}`
      },
      style: { backgroundImage: `asset:${ASSET_HASH}` },
      motion: {
        enter: { preset: 'pop@1' },
        state: { bind: { $derive: 'is-open@1' }, values: { open: { preset: 'fade@1' } } }
      }
    }
  }
}

/** Compact form of a located reference. */
function compact(
  list: readonly { kind: string; id: string; address: string; path: string }[]
): string[] {
  return list.map((ref) => `${ref.address} ${ref.kind} ${ref.id} ${ref.path}`)
}

describe('collectDefinitions located mode', () => {
  it('reports every reference kind with address and path in depth-first order', () => {
    const list = collectDefinitions([full], catalog, { located: true })
    expect(compact(list)).toEqual([
      'root tag box@1 ',
      'root resource orders@1 /facets/props/rows',
      'root derive label@1 /facets/props/label',
      `root asset ${ASSET_HASH} /facets/props/src`,
      `root asset ${ASSET_HASH} /facets/style/backgroundImage`,
      'root motionPreset pop@1 /facets/motion/enter/preset',
      'root derive is-open@1 /facets/motion/state/bind',
      'root motionPreset fade@1 /facets/motion/state/values/open/preset',
      'root handler eff@1 /facets/events/click/handler',
      'root handler eff@1 /facets/events/click.outside/handler',
      'root modifier outside@1 /facets/events/click.outside',
      'root modifier stop@1 /facets/events/click.outside/modifiers/0',
      'root handler eff@1 /facets/events/visible/handler',
      'root eventSource visible@1 /facets/events/visible',
      'root/a tag chip@1 ',
      'root/a/deep tag chip@1 ',
      'root/b tag list@1 ',
      'root/b resource rows@1 /template/items',
      'root/b/row tag chip@1 ',
      'root/slot.side/side tag chip@1 '
    ])
    expect(list.every((ref) => ref.blueprint === 'full')).toBe(true)
    const index = createAddressIndex(full)
    for (const ref of list) expect(index.get(ref.address)).toBeDefined()
  })

  it('treats fragment usages as tag references and never reads $fragment or fragment bodies', () => {
    const usage: IBlueprint = { id: 'u', version: 1, root: { tag: 'card-frag@1' } }
    expect(compact(collectDefinitions([usage], catalog, { located: true }))).toEqual([
      'card-frag tag card-frag@1 '
    ])
    const marked: IBlueprint = { id: 'm', version: 1, root: { tag: 'card@1', $fragment: 'x@1' } }
    expect(collectDefinitions([marked], catalog, { located: true }).map((ref) => ref.id)).toEqual([
      'card@1'
    ])
    const body: IBlueprint = {
      id: 'card-frag@1',
      version: 1,
      root: { tag: 'box@1', children: [{ tag: 'button@1' }, { $slot: 'body' } as never] }
    }
    expect(collectDefinitions([body], catalog, { located: true }).map((ref) => ref.id)).toEqual([
      'box@1',
      'button@1'
    ])
  })

  it('keeps the string mode result unchanged', () => {
    expect(collectDefinitions([legacyBlueprint], catalog)).toEqual([
      'box@1',
      'orders@1',
      'label@1',
      'pop@1',
      'eff@1',
      'outside@1',
      'stop@1',
      'visible@1',
      'chip@1',
      'list@1',
      'rows@1'
    ])
  })

  it('expands online fragments only when the view holds them', () => {
    const online: IDescriptor = {
      kind: 'fragment',
      id: 't-acme.hero@1',
      fragment: { node: { tag: 'button@1' } }
    }
    const blueprint: IBlueprint = { id: 'o', version: 1, root: { tag: 't-acme.hero@1' } }
    expect(collectDefinitions([blueprint], descriptorView([online]))).toContain('button@1')
    expect(collectDefinitions([blueprint], descriptorView([]))).not.toContain('button@1')
  })

  it('walks ten thousand nodes linearly with one catalog lookup per node', () => {
    const children = Array.from({ length: 9999 }, () => ({ tag: 'chip@1' }))
    const big: IBlueprint = { id: 'big', version: 1, root: { tag: 'box@1', children } }
    let gets = 0
    const counting: ICatalogView = {
      ...catalog,
      get: (id) => ((gets += 1), catalog.get(id)),
      all: () => catalog.all()
    }
    const start = performance.now()
    expect(collectDefinitions([big], counting, { located: true })).toHaveLength(10000)
    expect(performance.now() - start).toBeLessThan(1000)
    expect(gets).toBe(10000)
  })
})

describe('motion state bindings', () => {
  it('includes derive and state bindings of motion.state in both modes', () => {
    const derive: IBlueprint = {
      id: 'd',
      version: 1,
      root: { tag: 'box@1', facets: { motion: { state: { bind: { $derive: 'is-open@1' } } } } }
    }
    expect(collectDefinitions([derive], catalog)).toContain('is-open@1')
    expect(
      collectDefinitions([derive], catalog, { located: true }).find((ref) => ref.kind === 'derive')
        ?.path
    ).toBe('/facets/motion/state/bind')
    const state: IBlueprint = {
      id: 's',
      version: 1,
      root: { tag: 'box@1', facets: { motion: { state: { bind: { $state: 'menu.open' } } } } }
    }
    expect(collectStores([state])).toEqual(['menu'])
    expect(collectStores([state], { located: true })).toEqual([
      {
        id: 'menu',
        kind: 'state',
        blueprint: 's',
        address: 'box',
        path: '/facets/motion/state/bind',
        statePath: 'menu.open'
      }
    ])
  })
})
