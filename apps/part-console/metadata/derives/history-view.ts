/** Reactive view of the project history page: timeline rows, list states, and restore dialog text. */
import { defineDerive, normalizeUiLocale } from '@migaia/part-host'
import { formatRelativeTime } from '../helpers/format.ts'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import { tConsole, type IConsoleMessageKey } from '../messages/console.ts'

/** Message key of each timeline entry kind; the contract fixes these seven kinds. */
const KIND_KEYS: Readonly<Record<string, IConsoleMessageKey>> = {
  checkpoint: 'history.kindCheckpoint',
  publish: 'history.kindPublish',
  promote: 'history.kindPromote',
  rollback: 'history.kindRollback',
  restore: 'history.kindRestore',
  activate: 'history.kindActivate',
  deprecate: 'history.kindDeprecate'
}

/**
 * Message key of each checkpoint origin other than a named save; the contract fixes these origins.
 * A named checkpoint keeps the plain checkpoint kind.
 */
const ORIGIN_KEYS: Readonly<Record<string, IConsoleMessageKey>> = {
  save: 'history.originSave',
  backup: 'history.originBackup',
  restore: 'history.kindRestore',
  merge: 'history.originMerge',
  revise: 'history.originRevise'
}

/** One timeline row of the table. */
export type IHistoryRow = {
  /** Version reference that restore takes. */
  readonly ref: string
  readonly kind: string
  /** Label of a named version, else the environment of a release, else empty. */
  readonly name: string
  readonly title: string
  readonly createdAt: string
}

/**
 * Text of the description column: the typed description, else a title that says more than the name
 * (a named version's title repeats its name).
 */
function noteText(
  note: { readonly title?: unknown; readonly description?: unknown },
  name: string
): string {
  if (typeof note.description === 'string' && note.description !== '') return note.description
  return typeof note.title === 'string' && note.title !== name ? note.title : ''
}

/** Maps one timeline entry to its row; entries without a reference are skipped. */
function historyRow(entry: Record<string, unknown>, locale: string): IHistoryRow | undefined {
  if (typeof entry.ref !== 'string' || entry.ref === '') return undefined
  /** Version note of the entry. */
  const note = (entry.note ?? {}) as { readonly title?: unknown; readonly description?: unknown }
  /** Name shown in the name column. */
  const name = typeof entry.label === 'string' ? entry.label : String(entry.env ?? '')
  /** Message key of the entry kind. */
  const kindKey =
    (entry.kind === 'checkpoint' ? ORIGIN_KEYS[String(entry.origin)] : undefined) ??
    KIND_KEYS[String(entry.kind)]
  return {
    ref: entry.ref,
    kind: kindKey === undefined ? String(entry.kind ?? '') : tConsole(locale, kindKey),
    name,
    title: noteText(note, name),
    createdAt: formatRelativeTime(entry.createdAt as string | undefined, locale).relative
  }
}

/** Computes the timeline rows, loading/empty flags, and the restore dialog message. */
export function computeHistoryView(stores: {
  readonly session: Record<string, unknown>
  readonly ui: Record<string, unknown>
  readonly catalog: Record<string, unknown>
}) {
  /** UI locale. */
  const locale = normalizeUiLocale(stores.session.locale, CONSOLE_DEFAULT_LOCALE)
  /** Listed timeline entries, newest first as the service returns them. */
  const entries = Array.isArray(stores.catalog.history)
    ? (stores.catalog.history as readonly Record<string, unknown>[])
    : []
  /** Table rows. */
  const rows: IHistoryRow[] = []
  for (const entry of entries) {
    /** Row of this entry. */
    const row = historyRow(entry, locale)
    if (row !== undefined) rows.push(row)
  }
  /** True while the first list answer is pending. */
  const loading = stores.catalog.historyStatus === 'loading' && rows.length === 0
  return {
    rows,
    hasHistory: rows.length > 0,
    isEmpty: !loading && rows.length === 0,
    loading,
    restoreMessage: tConsole(locale, 'history.restoreConfirmDesc').replace(
      '{name}',
      String(stores.ui.historyRestoreName || stores.ui.historyRestoreRef || '')
    )
  }
}

export default defineDerive({
  reads: ['session', 'ui', 'catalog'],
  compute: 'computeHistoryView'
})
