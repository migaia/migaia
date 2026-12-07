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

/** Placeholder id used in the source template until the user types one. */
export function draftTemplateId(kind: string, id: string): string {
  return id.trim() || `new-${kind}`
}

export default defineHelper({})
