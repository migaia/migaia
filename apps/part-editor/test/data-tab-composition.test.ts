/**
 * The Data tab store cards are composed in `pages/editor.json` from shadcn parts: each card shows
 * the store title or id, an open button, one badge per state field, a scope select and a persist
 * switch. The select and the switch name only the change; `save-store` reads the store's current
 * config and writes the next one, computed by `nextStoreConfig`.
 *
 * The asset picker keeps the typed prop name and asset hash in the ui store; the asset view gives
 * one bind row with the trimmed prop name and the `{ $asset }` binding, and its button binds it on
 * that prop through `patch-node`, disabled while either value is empty.
 */
import { describe, expect, it } from 'vitest'
import { computeAssetView } from '../metadata/derives/asset-view.ts'
import { computeDataView } from '../metadata/derives/data-view.ts'
import { nextStoreConfig } from '../metadata/helpers/store-config.ts'
import { initial as uiInitial } from '../metadata/stores/ui.ts'
import type { IState } from '../metadata/types.ts'
import { readComposed } from '../../part-console/test/composed-metadata.ts'

/** Loose metadata node shape read from page JSON. */
type IPageNode = {
  readonly id?: string
  readonly part?: string
  readonly props?: Readonly<Record<string, unknown>>
  readonly bind?: Readonly<Record<string, unknown>>
  readonly when?: unknown
  readonly template?: { readonly rows?: unknown }
  readonly on?: Readonly<Record<string, unknown>>
  readonly children?: readonly IPageNode[]
}

/** Returns the node with `id` below `node`, or undefined. */
function findNode(node: unknown, id: string): IPageNode | undefined {
  if (Array.isArray(node)) {
    for (const entry of node) {
      /** Match inside this array entry. */
      const hit = findNode(entry, id)
      if (hit !== undefined) return hit
    }
    return undefined
  }
  if (node === null || typeof node !== 'object') return undefined
  if ((node as IPageNode).id === id) return node as IPageNode
  for (const value of Object.values(node)) {
    /** Match inside this field. */
    const hit = findNode(value, id)
    if (hit !== undefined) return hit
  }
  return undefined
}

/** The editor page node tree. */
const EDITOR_PAGE: unknown = JSON.parse(
  readComposed(new URL('../metadata/pages/editor.json', import.meta.url))
)

/** Project with one persisted page store and one plain app store. */
const STATE = {
  units: [
    {
      kind: 'store',
      id: 'filters',
      path: 'stores/filters.ts',
      config: { kind: 'store', scope: 'page', persist: { storage: 'local', version: 1 } }
    },
    { kind: 'store', id: 'cart', path: 'stores/cart.ts', config: { kind: 'store' } }
  ],
  storeShapes: { filters: ['status', 'query'] }
} as unknown as IState

describe('store card view', () => {
  it('gives each store its scope, persist flag and fields', () => {
    /** Store rows. */
    const rows = computeDataView({ project: { state: STATE } }).stores
    expect(rows.map((row) => [row.id, row.scope, row.persistOn, row.fields])).toEqual([
      ['filters', 'page', true, ['status', 'query']],
      ['cart', 'app', false, []]
    ])
  })
})

describe('store config change', () => {
  it('sets the scope and keeps the rest of the config without its kind tag', () => {
    expect(nextStoreConfig(STATE, 'filters', { scope: 'app' })).toEqual({
      scope: 'app',
      persist: { storage: 'local', version: 1 }
    })
  })

  it('turns persistence on with local storage, and off by dropping it', () => {
    expect(nextStoreConfig(STATE, 'cart', { persist: true })).toEqual({
      persist: { storage: 'local', version: 1 }
    })
    expect(nextStoreConfig(STATE, 'filters', { persist: false })).toEqual({ scope: 'page' })
  })

  it('names no config for a store the project does not have', () => {
    expect(nextStoreConfig(STATE, 'missing', { scope: 'app' })).toBeUndefined()
  })
})

describe('store card composition', () => {
  it('composes the card from the store row with open, scope and persist controls', () => {
    /** Store card node. */
    const card = findNode(EDITOR_PAGE, 'store-card')
    expect(card).toMatchObject({ part: 'shadcn:stack', props: { testId: { $item: 'testid' } } })
    expect(findNode(card, 'store-card-open')?.on).toEqual({
      press: { steps: [{ effect: 'open-source', args: { $item: 'path' } }] }
    })
    expect(findNode(card, 'store-card-fields')?.template?.rows).toEqual({ $item: 'fields' })
    expect(findNode(card, 'store-card-scope')).toMatchObject({
      part: 'shadcn:select',
      props: { value: { $item: 'scope' } },
      on: {
        change: {
          steps: [{ effect: 'save-store', args: { id: { $item: 'id' }, scope: { $event: true } } }]
        }
      }
    })
    expect(findNode(card, 'store-card-persist')).toMatchObject({
      part: 'shadcn:switch',
      props: { checked: { $item: 'persistOn' } },
      on: {
        change: {
          steps: [
            { effect: 'save-store', args: { id: { $item: 'id' }, persist: { $event: true } } }
          ]
        }
      }
    })
  })
})

describe('asset picker', () => {
  it('starts on the src prop and gives one bind row with the trimmed values', () => {
    expect(uiInitial.assetPropName).toBe('src')
    expect(
      computeAssetView({ ui: { assetPropName: ' image ', assetHash: ' sha256-a ' } }).bindRows
    ).toEqual([{ name: 'image', binding: { $asset: 'sha256-a' }, bindDisabled: false }])
    expect(
      computeAssetView({ ui: { assetPropName: 'src', assetHash: '  ' } }).bindRows[0]?.bindDisabled
    ).toBe(true)
  })

  it('composes the inputs over the ui store and the bind button over the bind row', () => {
    /** Asset picker node. */
    const picker = findNode(EDITOR_PAGE, 'asset-picker')
    expect(picker).toMatchObject({ part: 'shadcn:stack', props: { testId: 'asset-picker' } })
    expect(findNode(picker, 'asset-hash-input')).toMatchObject({
      props: { testId: 'asset-hash-input' },
      bind: { value: { store: 'ui', select: 'assetHash' } },
      on: {
        change: { steps: [{ set: { store: 'ui', select: 'assetHash' }, value: { $event: true } }] }
      }
    })
    expect(findNode(picker, 'asset-bind-rows')?.template?.rows).toEqual({
      derive: 'asset-view',
      select: 'bindRows'
    })
    expect(findNode(picker, 'asset-bind')).toMatchObject({
      props: { testId: 'asset-bind-btn', disabled: { $item: 'bindDisabled' } },
      on: {
        press: {
          steps: [
            {
              effect: 'patch-node',
              args: {
                op: 'bind',
                name: { $item: 'name' },
                binding: { $item: 'binding' },
                immediate: true
              }
            }
          ]
        }
      }
    })
  })
})

describe('source rows', () => {
  it('tell reads, writes and streams apart', () => {
    /** Project state with one resource of each operation kind. */
    const state = {
      units: [
        {
          kind: 'resource',
          id: 'orders',
          path: 'resources/orders.ts',
          config: {
            kind: 'resource',
            operations: { list: 'a', advance: 'b', events: 'c' },
            reads: ['list'],
            streams: { events: { fold: 'replace' } }
          }
        }
      ],
      storeShapes: {}
    } as unknown as IState
    expect(
      computeDataView({ project: { state } }).sources.map((row) => [row.op, row.opKind])
    ).toEqual([
      ['list', 'read'],
      ['advance', 'write'],
      ['events', 'stream']
    ])
  })
})
