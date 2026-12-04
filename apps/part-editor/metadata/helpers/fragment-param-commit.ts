/** Commit rule of a fragment parameter whose field was left, from its drafts and saved values. */
import { defineHelper } from '@migaia/part-host'
import {
  FRAGMENT_TEXT_PARAM,
  paramValueOf,
  type IFragmentParamRow
} from '@migaia/part-plugin-studio'
import { draftOr, fragmentDraftKey, type IFragmentParamDrafts } from './fragment-param-fields.ts'

/**
 * Value a field commits: the parameter and its instance value, or its zh and en texts for a text
 * parameter; neither removes the instance value.
 */
export type IFragmentParamSet = {
  readonly name: string
  readonly value?: unknown
  readonly text?: { readonly zh: string; readonly en: string }
}

/**
 * Value to commit for parameter `saved` on node `nodeId`, or undefined when its drafts match the
 * saved values: a text parameter commits its zh and en pair, or a removal when both are blank; any
 * other parameter commits its field parsed by the parameter type.
 */
export function fragmentParamCommit(
  nodeId: string,
  saved: IFragmentParamRow,
  drafts: IFragmentParamDrafts
): IFragmentParamSet | undefined {
  if (saved.type === FRAGMENT_TEXT_PARAM) {
    /** Chinese text after the edit. */
    const zh = draftOr(drafts, nodeId, saved.name, 'zh', saved.zh)
    /** English text after the edit. */
    const en = draftOr(drafts, nodeId, saved.name, 'en', saved.en)
    if (zh === saved.zh && en === saved.en) return undefined
    return zh.trim() === '' && en.trim() === ''
      ? { name: saved.name }
      : { name: saved.name, text: { zh, en } }
  }
  /** Field text after the edit. */
  const text = draftOr(drafts, nodeId, saved.name, 'value', saved.value)
  return text === saved.value
    ? undefined
    : { name: saved.name, value: paramValueOf(saved.type, text) }
}

/**
 * `drafts` without the fields of parameter `name` on node `nodeId` that still hold the text
 * `committed` had for them; text typed into a field while the commit wrote stays a draft.
 */
export function withoutParamDrafts(
  drafts: IFragmentParamDrafts,
  committed: IFragmentParamDrafts,
  nodeId: string,
  name: string
): IFragmentParamDrafts {
  /** Drafts kept. */
  const next = { ...drafts }
  // Bounded by the three fields of one parameter.
  for (const field of ['zh', 'en', 'value'] as const) {
    /** Draft key of this field. */
    const key = fragmentDraftKey(nodeId, name, field)
    if (next[key] === committed[key]) delete next[key]
  }
  return next
}

export default defineHelper({})
