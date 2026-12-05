/** Which text a bilingual text edit addresses, for the server command and for the write order. */
import { defineHelper } from '@migaia/part-host'
import type { II18nTextDetail } from '../effects/apply-i18n-text.ts'
import type { IDraftState } from '../stores/draft.ts'

/** `set-i18n-text` target of a node text edit. */
export type II18nEditTarget = Pick<II18nTextDetail, 'kind' | 'name' | 'event' | 'path'>

/**
 * `set-i18n-text` target of `detail`: the prop or aria name, a prop text nested in the prop value
 * with its path (a column header), or a step text with its event and path.
 */
export function editTarget(detail: II18nTextDetail): II18nEditTarget {
  if (detail.kind === 'step')
    return { kind: 'step', name: detail.name, event: detail.event, path: detail.path }
  if (detail.kind === 'prop' && detail.path !== undefined)
    return { kind: 'prop', name: detail.name, path: detail.path }
  return { kind: detail.kind, name: detail.name }
}

/**
 * Write-order key of the text `detail` edits: the page and node selected in `draft` when the commit
 * is queued, the target and the message key. Two commits with one key edit the same text.
 */
export function textCommitKey(draft: IDraftState, detail: II18nTextDetail): string {
  return JSON.stringify([draft.page?.id, draft.selected, editTarget(detail), detail.key])
}

export default defineHelper({})
