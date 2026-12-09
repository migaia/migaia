/**
 * Applies a layout or visibility field edit of the inspector layout editor to the selected node:
 * writes Tailwind utilities to `node.className` at `desktop` (base) or `node.responsive[bp]` at
 * `tablet` / `mobile`, persisted through `POST /__part/edit` (`set-layer`) as 1 undoable step.
 */
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import {
  appendHistoryStep,
  applyBaseLayoutClassName,
  applyResponsiveLayoutPatch,
  extractThemeSpacingTokens,
  updateNodeById
} from '../helpers/e4-ops.ts'
import { layoutFieldPatch, type ILayoutFieldEdit } from '../helpers/layout-field-patch.ts'
import { savePendingPage } from '../helpers/pending-page.ts'
import { locate } from '../helpers/tree.ts'
import type { IDraftState } from '../stores/draft.ts'
import type { IProjectState } from '../stores/project.ts'
import type { IUiState } from '../stores/ui.ts'
import type { INode, IPage, IState } from '../types.ts'

export default defineEffect({
  run: 'applyLayout',
  writes: ['draft', 'project', 'ui'],
  resources: ['dev-server'],
  input: 'studio-action',
  result: 'studio-result'
})

/**
 * Persists layout field edit `detail` (`{ field, value }`) at the base or the active breakpoint
 * through `POST /__part/edit` (`set-layer`).
 */
export async function applyLayout(ctx: IProjectEffectContext<'apply-layout'>): Promise<void> {
  /** Layout patch of the field edit. */
  const patch = layoutFieldPatch(ctx.detail as ILayoutFieldEdit | undefined)
  if (!patch) return
  const draft = ctx.stores.draft.get() as IDraftState
  const project = ctx.stores.project.get() as IProjectState
  const ui = ctx.stores.ui.get() as IUiState
  if (!draft.page || !draft.selected) return

  const hit = locate(draft.page.root, draft.selected)
  if (!hit) return
  const node = hit.node
  const deviceWidth = ui.deviceWidth ?? 'desktop'
  const spacingTokens = extractThemeSpacingTokens(project.state?.units)

  let layerName: 'className' | 'responsive'
  let layerValue: unknown
  let nextRoot: INode

  if (deviceWidth === 'desktop') {
    const nextClass = applyBaseLayoutClassName(node.className, patch, spacingTokens)
    layerName = 'className'
    layerValue = nextClass.length > 0 ? nextClass : null
    nextRoot = updateNodeById(draft.page.root, draft.selected, (n) => {
      const copy: INode = { ...n }
      if (nextClass.length > 0) copy.className = nextClass
      else delete copy.className
      return copy
    })
  } else {
    const nextResponsive = applyResponsiveLayoutPatch(node.responsive, deviceWidth, patch)
    layerName = 'responsive'
    layerValue = nextResponsive
    nextRoot = updateNodeById(draft.page.root, draft.selected, (n) => ({
      ...n,
      responsive: nextResponsive
    }))
  }

  const prev = draft.page
  const selectedId = draft.selected
  const nextPage: IPage = { ...draft.page, root: nextRoot }
  ctx.stores.draft.update((d) => ({
    ...d,
    ...appendHistoryStep(d as unknown as IDraftState, prev, null),
    page: nextPage
  }))
  ctx.stores.ui.update((u) => {
    const cur = u as unknown as IUiState
    return {
      ...u,
      pendingWrites: (cur.pendingWrites ?? 0) + 1,
      pendingWriteAt: performance.now(),
      writeStatus: {
        phase: 'writing',
        lastWriteMs: cur.writeStatus.lastWriteMs,
        paintMs: undefined
      }
    }
  })

  await savePendingPage(ctx.resources['dev-server'], project.projectId, prev)
  const res = (await ctx.resources['dev-server'].runEditCommand({
    project: project.projectId,
    command: 'set-layer',
    payload: { page: draft.page.id, nodeId: selectedId, layer: layerName, value: layerValue }
  })) as { readonly ok: boolean; readonly error?: string }

  ctx.stores.ui.update((u) => {
    const cur = u as unknown as IUiState
    const remaining = Math.max(0, (cur.pendingWrites ?? 1) - 1)
    return {
      ...u,
      pendingWrites: remaining,
      writeStatus: {
        phase: !res.ok ? 'error' : remaining > 0 ? 'writing' : 'saved',
        error: res.error,
        lastWriteMs: cur.writeStatus.lastWriteMs,
        paintMs: cur.writeStatus.paintMs
      }
    }
  })
  if (!res.ok) return

  const nextState = (await ctx.resources['dev-server'].getState({
    project: project.projectId
  })) as IState
  const codeData = (await ctx.resources['dev-server'].getNodeCode({
    project: project.projectId,
    pageId: nextPage.id,
    nodeId: selectedId
  })) as { readonly metadata?: unknown; readonly code: string }
  ctx.stores.project.update((s) => ({ ...s, state: nextState, codeData }))
}
