/**
 * Data tab projection: lists stores (with persist/scope metadata),
 * resource operations (data sources), and derives from `/__part/state`.
 */
import { defineDerive } from '@migaia/part-host'
import type { IDeriveItem, ISourceItem, IState, IStoreCardItem } from '../types.ts'

/** Projects stores, resource operations, and derives. */
export function computeDataView(stores: { readonly project: { readonly state: IState | undefined } }) {
  const state = stores.project.state
  if (!state) return { stores: [] as IStoreCardItem[], sources: [] as ISourceItem[], derives: [] as IDeriveItem[] }

  const storeItems: IStoreCardItem[] = []
  const sourceItems: ISourceItem[] = []
  const deriveItems: IDeriveItem[] = []

  for (const u of state.units) {
    if (u.kind === 'store') {
      storeItems.push({
        id: u.id,
        path: u.path,
        testid: `store-${u.id}`,
        scope: u.config?.scope ?? 'app',
        persist: u.config?.persist,
        fields: state.storeShapes[u.id] ?? [],
        config: u.config
      })
    } else if (u.kind === 'resource') {
      for (const op of Object.keys(u.config?.operations ?? {})) {
        const key = `${u.id}.${op}`
        sourceItems.push({ id: key, resource: u.id, op, path: u.path, testid: `source-${key}` })
      }
    } else if (u.kind === 'derive') {
      deriveItems.push({ id: u.id, path: u.path, reads: u.config?.reads ?? [] })
    }
  }

  return { stores: storeItems, sources: sourceItems, derives: deriveItems }
}

export default defineDerive({
  reads: ['project.state'],
  compute: 'computeDataView'
})
