/**
 * Data tab projection: lists project stores (with persist/scope metadata), resource operations
 * (data sources), and derives.
 */
import { defineDerive, normalizeUiLocale, resolvePartDisplayInfo } from '@migaia/part-host'
import { nameListsText, type INameLists } from '../helpers/name-lists.ts'
import type { IStoreActionsDraft } from '../stores/ui.ts'
import type { IDeriveItem, ISourceItem, IState, IStoreCardItem } from '../types.ts'

/** Projects stores, resource operations, and derives from the active scanned project state. */
export function computeDataView(stores: {
  readonly project: { readonly state: IState | undefined }
  readonly ui?: { readonly locale?: 'en' | 'zh'; readonly storeActionsDraft?: IStoreActionsDraft }
}) {
  const state = stores.project.state
  const locale = normalizeUiLocale(stores.ui?.locale)
  const storeItems: IStoreCardItem[] = []
  const sourceItems: ISourceItem[] = []
  const deriveItems: IDeriveItem[] = []

  if (!state) {
    return { stores: storeItems, sources: sourceItems, derives: deriveItems }
  }

  for (const u of state.units) {
    if (u.kind === 'store') {
      const display = resolvePartDisplayInfo({ id: u.id, config: u.config }, locale)
      /** Stored actions as text. */
      const actionsStored = nameListsText(u.config?.actions as INameLists | undefined)
      /** Actions typed into this card over the stored text. */
      const draft = stores.ui?.storeActionsDraft
      storeItems.push({
        id: u.id,
        ...(display.hasTitle ? { title: display.label } : {}),
        path: u.path,
        testid: `store-${u.id}`,
        scope: u.config?.scope ?? 'app',
        persist: u.config?.persist,
        persistOn: u.config?.persist !== undefined,
        fields: state.storeShapes[u.id] ?? [],
        config: u.config,
        reducer: typeof u.config?.reducer === 'string' ? u.config.reducer : '',
        actionsStored,
        actionsText:
          draft !== undefined && draft.id === u.id && draft.base === actionsStored
            ? draft.text
            : actionsStored
      })
    } else if (u.kind === 'resource') {
      const display = resolvePartDisplayInfo({ id: u.id, config: u.config }, locale)
      /** Declared reads for O(1) kind lookups. */
      const reads = new Set<string>(u.config?.reads ?? [])
      /** Stream settings by operation. */
      const streams = (u.config?.streams ?? {}) as Readonly<Record<string, unknown>>
      for (const op of Object.keys(u.config?.operations ?? {})) {
        const key = `${u.id}.${op}`
        sourceItems.push({
          id: key,
          ...(display.hasTitle ? { title: display.label } : {}),
          resource: u.id,
          op,
          opKind: Object.hasOwn(streams, op) ? 'stream' : reads.has(op) ? 'read' : 'write',
          path: u.path,
          testid: `source-${key}`
        })
      }
    } else if (u.kind === 'derive') {
      const display = resolvePartDisplayInfo({ id: u.id, config: u.config }, locale)
      deriveItems.push({
        id: u.id,
        ...(display.hasTitle ? { title: display.label } : {}),
        path: u.path,
        reads: u.config?.reads ?? []
      })
    }
  }

  return { stores: storeItems, sources: sourceItems, derives: deriveItems }
}

export default defineDerive({
  reads: ['project.state', 'ui.locale', 'ui.storeActionsDraft'],
  compute: 'computeDataView'
})
