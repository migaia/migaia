/** Synchronizes graph map selection with `ui.queryKind`/`ui.queryId` and `draft.selected`. */
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'

/** Splits a canonical `<kind>:<id>` graph key into kind and id. */
function splitKey(key: string): { readonly kind: string; readonly id: string } | null {
  const idx = key.indexOf(':')
  if (idx <= 0) return null
  return { kind: key.slice(0, idx), id: key.slice(idx + 1) }
}

export default defineEffect({
  run: 'graphSelect',
  writes: ['draft', 'ui'],
  input: 'studio-action',
  result: 'studio-void'
})

/** Selects a graph node by key (`{ id }` or string) and syncs canvas selection for `node:*`. */
export async function graphSelect(ctx: IProjectEffectContext<'graph-select'>): Promise<void> {
  const raw = ctx.detail as { readonly id?: unknown } | string | undefined
  const selectedKey =
    typeof raw === 'string'
      ? raw
      : typeof raw === 'object' && raw !== null && typeof raw.id === 'string'
        ? raw.id
        : ''
  if (selectedKey === '') return
  const parts = splitKey(selectedKey)
  if (parts === null) return
  ctx.stores.ui.update((u) => ({
    ...u,
    queryKind: parts.kind,
    queryId: parts.id
  }))
  if (parts.kind === 'node') {
    const slash = parts.id.indexOf('/')
    const nodeId = slash >= 0 ? parts.id.slice(slash + 1) : parts.id
    ctx.stores.draft.update((d) => ({ ...d, selected: nodeId }))
  }
}
