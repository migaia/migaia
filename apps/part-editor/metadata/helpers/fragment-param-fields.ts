/**
 * Fields and commits of the Content section fragment parameters. Typed text waits as a draft in the
 * UI store, keyed by node, parameter and field, until the field is left.
 */
import { defineHelper } from '@migaia/part-host'
import {
  FRAGMENT_TEXT_PARAM,
  paramValueOf,
  type IFragmentParamRow
} from '@migaia/part-plugin-studio'

/** Field of a parameter that holds a draft: the zh or en text, or the single value field. */
export type IFragmentParamField = 'zh' | 'en' | 'value'

/** Drafts of typed parameter fields, by `fragmentDraftKey`. */
export type IFragmentParamDrafts = Readonly<Record<string, string>>

/** One parameter as its fields show it, with its saved values for the commit. */
export type IFragmentParamFieldRow = {
  readonly name: string
  readonly type: string
  readonly isText: boolean
  readonly zh: string
  readonly en: string
  readonly value: string
  readonly savedZh: string
  readonly savedEn: string
  readonly savedValue: string
  readonly zhLabel: string
  readonly enLabel: string
  readonly zhTestId: string
  readonly enTestId: string
  readonly valueTestId: string
}

/** Draft key of `field` of parameter `name` on node `nodeId`. */
export function fragmentDraftKey(nodeId: string, name: string, field: IFragmentParamField): string {
  return `${nodeId}/${name}/${field}`
}

/** Text of `field`: its draft on `nodeId`, or else `saved`. */
export function draftOr(
  drafts: IFragmentParamDrafts,
  nodeId: string,
  name: string,
  field: IFragmentParamField,
  saved: string
): string {
  return drafts[fragmentDraftKey(nodeId, name, field)] ?? saved
}

/** Field rows of the parameters of node `nodeId`, showing drafts over the saved values. */
export function fragmentParamFields(
  nodeId: string,
  rows: readonly IFragmentParamRow[],
  drafts: IFragmentParamDrafts,
  labels: { readonly zh: string; readonly en: string }
): IFragmentParamFieldRow[] {
  return rows.map((row) => ({
    name: row.name,
    type: row.type,
    isText: row.type === FRAGMENT_TEXT_PARAM,
    zh: draftOr(drafts, nodeId, row.name, 'zh', row.zh),
    en: draftOr(drafts, nodeId, row.name, 'en', row.en),
    value: draftOr(drafts, nodeId, row.name, 'value', row.value),
    savedZh: row.zh,
    savedEn: row.en,
    savedValue: row.value,
    zhLabel: `${row.name} · ${labels.zh}`,
    enLabel: `${row.name} · ${labels.en}`,
    zhTestId: `fragment-param-${row.name}-zh`,
    enTestId: `fragment-param-${row.name}-en`,
    valueTestId: `fragment-param-${row.name}`
  }))
}

export default defineHelper({})
