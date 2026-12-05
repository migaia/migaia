/**
 * Button label of a button or row action column as page text in both languages: the zh and en texts
 * a column row shows (a message label resolved, a literal label as written in both), the texts
 * being typed, and the patch leaving a label field becomes. The patch writes both texts to the
 * message at `[index, 'label']` inside the `columns` prop; the host reuses the message the label is
 * already bound to and allocates one for a literal label.
 */
import { defineHelper } from '@migaia/part-host'
import { resolveI18nField } from '@migaia/part-plugin-studio'
import type { IColumnLabelDraft } from '../stores/ui.ts'
import type { INode, INodePatch, IUnit } from '../types.ts'

/** Both label texts typed for column `index`, written when a label field is left. */
export type IColumnLabelEdit = {
  readonly op: 'column-label'
  readonly index: number
  readonly zh: string
  readonly en: string
}

/** What the label fields of a column row read besides the label. */
export type IColumnLabelContext = {
  readonly node: INode
  readonly labelDraft: IColumnLabelDraft
  readonly units: readonly IUnit[] | undefined
}

/**
 * Label texts of column `index`: the typed texts while the draft belongs to the column and the
 * stored texts are still the ones typing started from, else the stored texts. `labelBase` is what a
 * field change records as the start of typing; `labelChanged` is true while the shown texts differ
 * from the stored ones.
 */
export function columnLabelFields(label: unknown, index: number, context: IColumnLabelContext) {
  /** Label resolved against the project messages. */
  const field = resolveI18nField(context.units, label)
  /** Stored texts; a message without a text in a locale shows its key. */
  const stored = {
    zh: field.zh ?? (field.isMessageRef ? field.refKey : ''),
    en: field.en ?? (field.isMessageRef ? field.refKey : '')
  }
  /** Draft of the typed label. */
  const draft = context.labelDraft
  /** True while the draft is the typing on this column's stored label. */
  const typing =
    draft.nodeId === context.node.id &&
    draft.index === index &&
    draft.base.zh === stored.zh &&
    draft.base.en === stored.en
  /** Texts the fields show. */
  const shown = typing ? { zh: draft.zh, en: draft.en } : stored
  return {
    labelZh: shown.zh,
    labelEn: shown.en,
    labelBase: typing ? draft.base : stored,
    labelChanged: shown.zh !== stored.zh || shown.en !== stored.en
  }
}

/** Node patch writing the label texts typed in `edit`. */
export function columnLabelPatch({ index, zh, en }: IColumnLabelEdit): INodePatch {
  return { op: 'i18n-text', kind: 'prop', name: 'columns', path: [index, 'label'], zh, en }
}

export default defineHelper({})
