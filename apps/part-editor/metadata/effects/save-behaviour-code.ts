/**
 * Saves the source edited in the inline behaviour code panel through `set-unit-source`. A refused
 * source keeps the host's coded error for the panel and nothing is written; a saved source becomes
 * the panel's new saved text, and the dev server hot-updates the preview.
 */
import { defineEffect, normalizeUiLocale } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import { withToast } from '../helpers/editor-toast.ts'
import { studioMessages } from '../messages/studio.ts'
import type { IEditCommandHttpResult } from '../resources/dev-server.ts'
import type { IBehaviourState } from '../stores/behaviour.ts'
import type { IProjectState } from '../stores/project.ts'
import type { IUiState } from '../stores/ui.ts'

export default defineEffect({
  run: 'saveBehaviourCode',
  writes: ['behaviour', 'ui'],
  reads: ['project'],
  resources: ['dev-server'],
  input: 'studio-action',
  result: 'studio-result'
})

/** Effect entry point for the behaviour panel save button; `detail.source` is the edited text. */
export async function saveBehaviourCode(
  ctx: IProjectEffectContext<'save-behaviour-code'>
): Promise<void> {
  const detail = ctx.detail as { readonly source?: string } | undefined
  const behaviour = ctx.stores.behaviour.get() as IBehaviourState
  if (typeof detail?.source !== 'string' || !behaviour.kind || !behaviour.id) return
  /** Source being saved. */
  const source = detail.source
  const project = ctx.stores.project.get() as IProjectState
  /** Result of the write. */
  const res = (await ctx.resources['dev-server'].runEditCommand({
    project: project.projectId,
    command: 'set-unit-source',
    payload: { kind: behaviour.kind, id: behaviour.id, source }
  })) as IEditCommandHttpResult
  /** Panel state once the write answers. */
  const now = ctx.stores.behaviour.get() as IBehaviourState
  // The user may have opened another unit meanwhile; its panel must not take this result.
  if (now.kind !== behaviour.kind || now.id !== behaviour.id) return
  if (!res.ok) {
    /** Refusal kept for the panel. */
    const error = {
      ...(res.code === undefined ? {} : { code: res.code }),
      message: res.error ?? ''
    }
    ctx.stores.behaviour.update((b) => ({ ...b, error }) as never)
    return
  }
  ctx.stores.behaviour.update((b) => ({ ...b, source, error: undefined }) as never)
  ctx.stores.ui.update((u) =>
    withToast(
      u,
      'ok',
      `${studioMessages[normalizeUiLocale((u as IUiState).locale)].toastCodeSaved} ${behaviour.id}`
    )
  )
}
