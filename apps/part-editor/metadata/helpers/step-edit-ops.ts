/**
 * Step edits the inspector event chains send in metadata form: an argument write, a unit added to
 * or dropped from a list argument, a step added, removed or dropped onto another row, and a
 * modifier added, retimed or removed; and how `patch-node` tells one from a node patch.
 */
import { defineHelper, type IStepType } from '@migaia/part-host'
import type { IStepPath } from './step-path.ts'

/** Edit of one event chain; `path` leads to a step, or to a list for `step-add` and `step-drop`. */
export type IStepEdit =
  | {
      readonly op: 'step-arg'
      readonly event: string
      readonly path: IStepPath
      readonly name: string
      readonly kind: string
      readonly raw: unknown
      readonly draft?: boolean
    }
  | {
      readonly op: 'step-arg-add' | 'step-arg-drop'
      readonly event: string
      readonly path: IStepPath
      readonly name: string
      readonly id: string
    }
  | { readonly op: 'step-remove'; readonly event: string; readonly path: IStepPath }
  | {
      readonly op: 'step-add'
      readonly event: string
      readonly path: IStepPath
      readonly type: IStepType
    }
  | {
      readonly op: 'step-drop'
      readonly event: string
      readonly path: IStepPath
      readonly data: string
      readonly to: number
    }
  | {
      readonly op: 'modifier-add'
      readonly event: string
      readonly use: 'debounce' | 'throttle' | 'once'
    }
  | {
      readonly op: 'modifier-ms'
      readonly event: string
      readonly index: number
      readonly text: string
    }
  | { readonly op: 'modifier-remove'; readonly event: string; readonly index: number }

/** Ops of step edits. */
const STEP_EDIT_OPS: ReadonlySet<string> = new Set([
  'step-arg',
  'step-arg-add',
  'step-arg-drop',
  'step-remove',
  'step-add',
  'step-drop',
  'modifier-add',
  'modifier-ms',
  'modifier-remove'
] satisfies IStepEdit['op'][])

/** True when `patch` is a step edit. */
export function isStepEdit(patch: { readonly op: string }): patch is IStepEdit {
  return STEP_EDIT_OPS.has(patch.op)
}

export default defineHelper({})
