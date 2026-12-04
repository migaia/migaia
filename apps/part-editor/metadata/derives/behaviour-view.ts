/**
 * Inline behaviour code panel projection: the editor's accessible name, the refusal of the last
 * save or read in the UI language, and whether saving is possible.
 */
import { behaviourErrorText } from '@migaia/part-plugin-studio'
import { defineDerive, normalizeUiLocale } from '@migaia/part-host'
import { isProjectReadOnly } from '../helpers/project-access.ts'
import type { IBehaviourState } from '../stores/behaviour.ts'
import type { IProjectSummary, IState } from '../types.ts'

/** Behaviour panel view model. */
export function computeBehaviourView(stores: {
  readonly behaviour: IBehaviourState
  readonly project: {
    readonly projectId: string
    readonly projects: readonly IProjectSummary[]
    readonly state: IState | undefined
  }
  readonly ui: { readonly locale: 'en' | 'zh' }
}) {
  const { behaviour } = stores
  /** Refusal to show; null after revert and absent are both none. */
  const error = behaviour.error ?? undefined
  return {
    editorLabel: behaviour.label ?? behaviour.id ?? '',
    hasError: error !== undefined,
    errorText:
      error === undefined ? '' : behaviourErrorText(error, normalizeUiLocale(stores.ui.locale)),
    // A failed read leaves no source, and a read-only project cannot be written.
    saveDisabled: behaviour.source === undefined || isProjectReadOnly(stores.project)
  }
}

export default defineDerive({
  reads: ['behaviour', 'project.projectId', 'project.projects', 'project.state', 'ui.locale'],
  compute: 'computeBehaviourView'
})
