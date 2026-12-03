/**
 * Step text for an unsaved layout: the layout file does not exist yet, so a step text has no
 * catalog to go to. A step text is a string or a message reference, so the text is kept as a plain
 * string in the editor's language (the other language when that one is blank).
 */
import { defineHelper } from '@migaia/part-host'
import { writeStepArg, type IStepRecord } from '@migaia/part-plugin-studio'
import { applyNodePatch } from './draft-ops.ts'
import { chainOf, locate } from './tree.ts'
import type { IChain, IPage } from '../types.ts'

/** A step text: the event, the path from the chain to the step, the argument and the pair. */
export type IStepTextEdit = {
  readonly event?: string
  readonly path?: readonly (string | number)[]
  readonly name: string
  readonly zh: string
  readonly en: string
}

/**
 * Copy of `holder` with argument `name` of the step at `path` (from `index` on) set to `value`.
 * Arrays stay arrays.
 */
function withStepArg(
  holder: unknown,
  path: readonly (string | number)[],
  index: number,
  name: string,
  value: unknown
): unknown {
  if (index === path.length) return writeStepArg((holder ?? {}) as IStepRecord, name, value)
  /** Shallow copy of the current level. */
  const copy = (
    Array.isArray(holder) ? [...holder] : { ...(holder as Record<string, unknown>) }
  ) as Record<string | number, unknown>
  /** Key of the next level. */
  const key = path[index] as string | number
  copy[key] = withStepArg(copy[key], path, index + 1, name, value)
  return copy
}

/** Text of `detail` in `locale`, falling back to the other language; blank removes the argument. */
function plainText(detail: IStepTextEdit, locale: 'en' | 'zh'): string | undefined {
  /** Trimmed Chinese text. */
  const zh = detail.zh.trim()
  /** Trimmed English text. */
  const en = detail.en.trim()
  /** Text in the preferred language, then in the other. */
  const text = locale === 'zh' ? zh || en : en || zh
  return text.length === 0 ? undefined : text
}

/** Page with the step text written as a plain string into the chain of node `nodeId`. */
export function pageWithStepText(
  page: IPage,
  nodeId: string,
  detail: IStepTextEdit,
  locale: 'en' | 'zh'
): IPage | undefined {
  /** Stored chain of the step's event. */
  const wiring = locate(page.root, nodeId)?.node.on?.[detail.event ?? '']
  if (wiring === undefined) return undefined
  /** Chain with the text written. */
  const chain = withStepArg(
    chainOf(wiring),
    detail.path ?? [],
    0,
    detail.name,
    plainText(detail, locale)
  ) as IChain
  return applyNodePatch(page, nodeId, { op: 'event-chain', event: detail.event ?? '', chain })
}

export default defineHelper({})
