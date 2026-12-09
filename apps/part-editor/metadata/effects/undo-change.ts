/**
 * Takes back one change of the hosted project (`detail.rev`), typically an agent's. The catalog
 * commits a revision giving back what it changed; the next remote check reloads the page and the
 * change list. A refusal shows as an error instead of a silent success.
 */
import { defineEffect, normalizeUiLocale } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import { withToast } from '../helpers/editor-toast.ts'
import { studioMessages } from '../messages/studio.ts'
import type { IProjectState } from '../stores/project.ts'
import type { IUiState } from '../stores/ui.ts'

export default defineEffect({
  run: 'undoChange',
  reads: ['project'],
  writes: ['ui'],
  resources: ['dev-server'],
  input: 'studio-action',
  result: 'studio-void'
})

/** Asks the catalog to undo `detail.rev`; on success the change list is read again. */
export async function undoChange(ctx: IProjectEffectContext<'undo-change'>): Promise<void> {
  const raw = ctx.detail as { readonly rev?: unknown } | undefined
  if (typeof raw?.rev !== 'number') return
  const project = ctx.stores.project.get() as IProjectState
  const res = (await ctx.resources['dev-server'].undoChange({
    project: project.projectId,
    rev: raw.rev
  })) as { readonly ok: boolean; readonly error?: string }
  if (!res.ok) {
    ctx.stores.ui.update((u) => ({ ...u, writeStatus: { phase: 'error', error: res.error } }))
    return
  }
  ctx.stores.ui.update((u) =>
    withToast(
      { ...u, changesRev: undefined },
      'ok',
      studioMessages[normalizeUiLocale((u as IUiState).locale)].toastChangeUndone
    )
  )
}
