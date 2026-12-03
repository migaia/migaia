/**
 * Selects a node by id, optionally scrolls it into view in the preview iframe, and loads its
 * metadata + generated React code via `dev-server`.
 */
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import type { IDraftState } from '../stores/draft.ts'
import type { IProjectState } from '../stores/project.ts'
import type { IStudioTab, IUiState } from '../stores/ui.ts'

/**
 * Right-rail tabs a panel opens instead of the tab bar (behaviour code, fragment editor). Selecting
 * a node leaves them for the inspector, which shows the selection.
 */
const PANEL_TABS: ReadonlySet<IStudioTab> = new Set<IStudioTab>(['behaviour', 'fragment'])

/** Scrolls the selected `[data-node]` element into view inside the preview iframe. */
function scrollPreviewNode(nodeId: string): void {
  /** Preview iframe document stored by `useCanvasOverlay`. */
  const doc = (window as unknown as { __canvas?: { document?: Document } }).__canvas?.document
  if (!doc) return
  /** CSS-escaped id for attribute selector lookup. */
  const escaped =
    typeof CSS !== 'undefined' && typeof CSS.escape === 'function' ? CSS.escape(nodeId) : nodeId
  /** Dev marker element inside the iframe. */
  const host = doc.querySelector(`[data-node="${escaped}"]`) as HTMLElement | null
  if (!host) return
  /** Default view for computed display lookup. */
  const view = doc.defaultView
  const isContents = view
    ? view.getComputedStyle(host).display === 'contents'
    : host.style.display === 'contents'
  const target = isContents ? ((host.firstElementChild as HTMLElement | null) ?? host) : host
  target.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' })
}

export default defineEffect({
  run: 'selectNode',
  writes: ['draft', 'project', 'ui'],
  resources: ['dev-server'],
  input: 'studio-action',
  result: 'studio-result'
})

/** Selects a node (or clears selection when empty) and fetches its generated code snippet. */
export async function selectNode(ctx: IProjectEffectContext<'select-node'>): Promise<void> {
  const detail = ctx.detail as
    | string
    | { readonly id?: string; readonly scroll?: boolean }
    | undefined
  /** Normalized node id (empty string clears selection). */
  const id = typeof detail === 'string' ? detail : detail?.id
  /** Whether to scroll the preview iframe to reveal the selected node. */
  const shouldScroll = typeof detail === 'object' && detail !== null && detail.scroll === true

  /** Snapshot before updating selection to compute multi-select ids without nested callbacks. */
  const before = ctx.stores.draft.get() as IDraftState
  /** Updated multi-selection ids when multi-select mode is active. */
  let nextSelectedIds = before.selectedIds
  if (before.multiSelectMode && id) {
    nextSelectedIds = before.selectedIds.includes(id)
      ? before.selectedIds.filter((x) => x !== id)
      : [...before.selectedIds, id]
  }
  ctx.stores.draft.update((d) => ({
    ...d,
    selected: id || undefined,
    selectedIds: nextSelectedIds
  }))
  ctx.stores.ui.update((u) => ({
    ...u,
    previewState: '',
    ...(id && PANEL_TABS.has((u as unknown as IUiState).tab) ? { tab: 'inspect' } : {})
  }))
  if (id && shouldScroll) scrollPreviewNode(id)

  const draft = ctx.stores.draft.get() as IDraftState
  const project = ctx.stores.project.get() as IProjectState
  if (!id || !draft.page) {
    ctx.stores.project.update((s) => ({ ...s, codeData: { metadata: undefined, code: '' } }))
    return
  }
  const codeData = (await ctx.resources['dev-server'].getNodeCode({
    project: project.projectId,
    pageId: draft.page.id,
    nodeId: id
  })) as { readonly metadata?: unknown; readonly code: string }
  ctx.stores.project.update((s) => ({ ...s, codeData }))
}
