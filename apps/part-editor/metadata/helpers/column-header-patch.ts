/**
 * Column header text and edits: the header a column row shows (typed, or saved in the UI
 * language), and the patch a typed header becomes. A literal header is written as typed; a header
 * bound to a message updates the message text in the UI language, keeps the other language and the
 * key, and addresses the header inside the `columns` prop.
 */
import { defineHelper } from '@migaia/part-host'
import { resolveI18nField } from '@migaia/part-plugin-studio'
import type { IColumnCellDraft } from '../stores/ui.ts'
import type { INode, INodePatch, IUnit } from '../types.ts'

/** Column header as the column view hands it to the header input. */
export type IColumnHeaderBase = {
  /** Message key of a message header; empty for a literal header. */
  readonly key: string
  readonly zh: string
  readonly en: string
  /** UI language the typed text belongs to. */
  readonly locale: 'en' | 'zh'
}

/**
 * Header `text` typed for column `index`, with the header the column view handed to the input: a
 * literal header (empty `key`) is written as typed; a message header updates the message in the UI
 * `locale` and keeps the other locale text.
 */
export type IColumnHeaderEdit = {
  readonly op: 'column-header'
  readonly index: number
  readonly header: IColumnHeaderBase
  readonly text: string
}

/** What the header fields of a column row read besides the header. */
export type IColumnHeaderContext = {
  readonly node: INode
  readonly headerDraft: IColumnCellDraft
  readonly units: readonly IUnit[] | undefined
  readonly locale: 'en' | 'zh'
}

/**
 * Header text of column `index` in the UI locale, or the header being typed into it, and the header
 * edit base the header input sends with the text: the message key (empty for a literal header) and
 * both locale texts. A message without a text in the locale shows its key. `headerChanged` is true
 * while the typed text differs from the saved one.
 */
export function columnHeaderFields(header: unknown, index: number, context: IColumnHeaderContext) {
  /** Header resolved against the project messages. */
  const field = resolveI18nField(context.units, header)
  /** Key of a message header, empty for a literal one. */
  const key = field.isMessageRef ? field.refKey : ''
  /** Saved text in the UI locale. */
  const text = (context.locale === 'zh' ? field.zh : field.en) ?? key
  /** Draft of the typed header. */
  const draft = context.headerDraft
  /** Text the input shows. */
  const shown = draft.nodeId === context.node.id && draft.index === index ? draft.text : text
  return {
    headerText: shown,
    headerPatch: { key, zh: field.zh ?? text, en: field.en ?? text, locale: context.locale },
    headerChanged: shown !== text
  }
}

/** Node patch writing the header typed in `edit`. */
export function columnHeaderPatch({ index, header, text }: IColumnHeaderEdit): INodePatch {
  if (header.key === '') return { op: 'column-update', index, patch: { header: text } }
  return {
    op: 'i18n-text',
    kind: 'prop',
    name: 'columns',
    path: [index, 'header'],
    key: header.key,
    zh: header.locale === 'zh' ? text : header.zh,
    en: header.locale === 'en' ? text : header.en
  }
}

export default defineHelper({})
