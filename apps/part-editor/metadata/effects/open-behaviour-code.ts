/**
 * Opens a unit in the inline behaviour code panel: reads its source, path, context type and source
 * link from the dev server and shows the panel's right-rail tab. A failed read opens the panel with
 * its coded refusal and no source, so nothing can be saved.
 */
import { defineEffect, resolvePartDisplayInfo } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import type { IUnitSourceResult } from '../resources/dev-server.ts'
import type { IBehaviourState } from '../stores/behaviour.ts'
import type { IProjectState } from '../stores/project.ts'
import type { IUiState } from '../stores/ui.ts'

/** Request to edit a unit's source inline, from an effect step's or a store card's code button. */
type IEditCodeDetail = {
  readonly kind: 'effect' | 'store'
  readonly id: string
}

export default defineEffect({
  run: 'openBehaviourCode',
  writes: ['behaviour', 'ui'],
  reads: ['project'],
  resources: ['dev-server'],
  input: 'studio-action',
  result: 'studio-result'
})

/** Localized title of unit `kind`/`id` in the project state, or the id. */
function unitTitle(project: IProjectState, kind: string, id: string, locale: 'en' | 'zh'): string {
  for (const unit of project.state?.units ?? [])
    if (unit.kind === kind && unit.id === id)
      return resolvePartDisplayInfo({ id, config: unit.config }, locale).label
  return id
}

/** Effect entry point for the `editCode` event of a step form. */
export async function openBehaviourCode(
  ctx: IProjectEffectContext<'open-behaviour-code'>
): Promise<void> {
  const detail = ctx.detail as IEditCodeDetail | undefined
  if (!detail?.kind || !detail.id) return
  const project = ctx.stores.project.get() as IProjectState
  /** Unit read from the dev server. */
  const read = (await ctx.resources['dev-server'].getUnitSource({
    project: project.projectId,
    kind: detail.kind,
    id: detail.id
  })) as IUnitSourceResult
  /** UI locale, for the unit title. */
  const locale = (ctx.stores.ui.get() as unknown as IUiState).locale === 'zh' ? 'zh' : 'en'
  /** Panel state of the unit: its source when the read succeeded, its coded refusal otherwise. */
  const next: IBehaviourState = {
    open: true,
    kind: detail.kind,
    id: detail.id,
    ...(project.state === undefined
      ? {}
      : { label: unitTitle(project, detail.kind, detail.id, locale) }),
    ...(read.ok
      ? {
          path: read.path,
          source: read.source,
          types: read.types,
          sourceUrl: read.sourceUrl,
          draft: read.source
        }
      : {
          error: {
            ...(read.code === undefined ? {} : { code: read.code }),
            message: read.error ?? ''
          }
        })
  }
  ctx.stores.behaviour.update(() => next as never)
  ctx.stores.ui.update((u) => ({ ...u, tab: 'behaviour' }))
}
