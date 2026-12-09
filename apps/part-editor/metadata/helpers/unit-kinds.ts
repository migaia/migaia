/** Unit kinds the Data tab unit creator can create through `POST /__part/unit`. */
import { defineHelper } from '@migaia/part-host'

/** Every `defineXXX` metadata unit kind the dev server's unit endpoint accepts, in menu order. */
export const UNIT_KINDS = [
  'model',
  'store',
  'derive',
  'context',
  'resource',
  'effect',
  'hook',
  'helper',
  'theme',
  'layout',
  'errors',
  'messages',
  'flow',
  'part'
] as const

/** Unit kinds the Data tab unit config editor edits, in picker order. */
export const EDITABLE_UNIT_KINDS = [
  'store',
  'derive',
  'resource',
  'effect',
  'errors',
  'context',
  'model',
  'hook',
  'layout',
  'flow',
  'messages'
] as const

/** UI fields that open unit `kind`:`id` in the unit config editor; none for a kind it does not edit. */
export function unitConfigTarget(kind: string, id: string) {
  return (EDITABLE_UNIT_KINDS as readonly string[]).includes(kind)
    ? { unitConfigKind: kind, unitConfigId: id }
    : {}
}

/** Placeholder id used in the source template until the user types one. */
export function draftTemplateId(kind: string, id: string): string {
  return id.trim() || `new-${kind}`
}

export default defineHelper({})
