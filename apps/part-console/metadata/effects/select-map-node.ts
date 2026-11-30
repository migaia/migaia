/** Selects a node id in the 3D metadata graph inspector and syncs `?node=` in URL query. */
import { defineEffect } from '@migaia/part-host'
import { writeField, type IMutableStore } from '../helpers/action-utils.ts'

type ICtx = {
  readonly detail?: { readonly value?: string }
  readonly stores: { readonly ui: IMutableStore }
  readonly resources?: Readonly<Record<string, unknown>>
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/** Selects a node id and persists `?node=<id>` in the URL query string for shareable links. */
export async function runSelectMapNode(ctx: ICtx): Promise<void> {
  const nodeId = String(ctx.detail?.value ?? '')
  writeField(ctx.stores.ui, 'selectedNodeId', nodeId)
  if (
    typeof globalThis.location === 'object' &&
    typeof globalThis.history?.replaceState === 'function'
  ) {
    const url = new URL(globalThis.location.href)
    if (nodeId !== '') url.searchParams.set('node', nodeId)
    else url.searchParams.delete('node')
    globalThis.history.replaceState(
      globalThis.history.state,
      '',
      `${url.pathname}${url.search}${url.hash}`
    )
  }
}

export default defineEffect({ run: 'runSelectMapNode', writes: ['ui'] })
