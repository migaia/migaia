/**
 * Data tab messages table projection: for the chosen messages unit, one row per key with its zh and
 * en texts (typed text shown in its cell), the filter, the key typed for a new row and why the last
 * add was refused.
 */
import { defineDerive, normalizeUiLocale } from '@migaia/part-host'
import { filterMessageRows, messageRows } from '../helpers/message-table.ts'
import { isProjectReadOnly } from '../helpers/project-access.ts'
import { studioMessages } from '../messages/studio.ts'
import type { IMessageDraft } from '../stores/ui.ts'
import type { IProjectSummary, IState } from '../types.ts'

/** Text typed into cell `lang` of row `key`, else `stored`. */
function cellText(draft: IMessageDraft, unitId: string, key: string, lang: string, stored: string) {
  return draft.unitId === unitId && draft.key === key && draft.lang === lang ? draft.text : stored
}

/** Messages table view model; `hasTable` is false unless a messages unit is open. */
export function computeMessagesView(stores: {
  readonly project: {
    readonly projectId: string
    readonly projects: readonly IProjectSummary[]
    readonly state: IState | undefined
  }
  readonly ui: {
    readonly locale: 'en' | 'zh'
    readonly unitConfigKind: string
    readonly unitConfigId: string
    readonly messageFilter: string
    readonly messageNewKey: string
    readonly messageError: string
    readonly messageDraft: IMessageDraft
  }
}) {
  /** Texts in the UI language. */
  const catalog = studioMessages[normalizeUiLocale(stores.ui.locale)]
  /** Messages units of the project. */
  const units = (stores.project.state?.units ?? []).filter((u) => u.kind === 'messages')
  /** Chosen messages unit, else the first. */
  const unit = units.find((u) => u.id === stores.ui.unitConfigId) ?? units[0]
  if (stores.ui.unitConfigKind !== 'messages' || unit === undefined) {
    return { hasTable: false, unitId: '', rows: [], hasRows: false }
  }
  /** Rows the filter keeps. */
  const rows = filterMessageRows(messageRows(unit), stores.ui.messageFilter)
  /** Typed cell text. */
  const draft = stores.ui.messageDraft
  return {
    hasTable: true,
    unitId: unit.id,
    rows: rows.map((row) => ({
      ...row,
      zh: cellText(draft, unit.id, row.key, 'zh', row.zh),
      en: cellText(draft, unit.id, row.key, 'en', row.en),
      storedZh: row.zh,
      storedEn: row.en,
      zhChanged: cellText(draft, unit.id, row.key, 'zh', row.zh) !== row.zh,
      enChanged: cellText(draft, unit.id, row.key, 'en', row.en) !== row.en,
      zhLabel: `${catalog.messagesZh} ${row.key}`,
      enLabel: `${catalog.messagesEn} ${row.key}`
    })),
    hasRows: rows.length > 0,
    filter: stores.ui.messageFilter,
    newKey: stores.ui.messageNewKey,
    errorText: stores.ui.messageError,
    hasError: stores.ui.messageError !== '',
    readOnly: isProjectReadOnly(stores.project),
    title: catalog.messagesTitle,
    filterLabel: catalog.messagesFilter,
    newKeyLabel: catalog.messagesNewKey,
    addLabel: catalog.messagesAdd,
    emptyText: catalog.messagesEmpty
  }
}

export default defineDerive({
  reads: [
    'project.projectId',
    'project.projects',
    'project.state',
    'ui.locale',
    'ui.unitConfigKind',
    'ui.unitConfigId',
    'ui.messageFilter',
    'ui.messageNewKey',
    'ui.messageError',
    'ui.messageDraft'
  ],
  compute: 'computeMessagesView'
})
