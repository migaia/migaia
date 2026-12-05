/**
 * Commit of one layout designer field: the text typed into it becomes the action the editor
 * applies, a names change, a removal to confirm first, or nothing when the value is unchanged or
 * not a number. Region fields act on the selected region through the grid engine.
 */
import { defineHelper } from '@migaia/part-host'
import {
  snapGap,
  type ILayoutDesignerAction,
  type ILayoutDesignerRegion,
  type ILayoutGapStep
} from '@migaia/part-plugin-studio'
import type { IDesignerRemoval } from '../stores/designer.ts'
import { DesignerField } from './designer-fields.ts'
import { regionAction, wholeOf } from './designer-region-edit.ts'
import { confirmPlan, countPlan, deletePlan } from './designer-removal.ts'

/** What the designer shows, as a commit reads it. */
export type IDesignerCommitInput = {
  readonly columns: number
  readonly gapPx: number
  readonly gapSteps: readonly ILayoutGapStep[]
  readonly regions: readonly ILayoutDesignerRegion[]
  /** Selected region id; empty when none. */
  readonly selected: string
  readonly names: { readonly zh: string; readonly en: string }
  /** Removal waiting for confirmation. */
  readonly removal?: IDesignerRemoval | null
}

/** Outcome of a commit. */
export type IDesignerCommit =
  | { readonly kind: 'none' }
  | { readonly kind: 'write'; readonly action: ILayoutDesignerAction }
  | { readonly kind: 'names'; readonly zh: string; readonly en: string }
  | { readonly kind: 'confirm'; readonly removal: IDesignerRemoval }

/** No change to apply. */
export const NO_COMMIT: IDesignerCommit = { kind: 'none' }

/** Writes `action` when it is one, else nothing. */
function write(action: ILayoutDesignerAction | undefined): IDesignerCommit {
  return action === undefined ? NO_COMMIT : { kind: 'write', action }
}

/** Plans the commit of `text` typed into field `key` (or of the `delete`/`confirm` buttons). */
export function planDesignerCommit(
  input: IDesignerCommitInput,
  key: string,
  text: string
): IDesignerCommit {
  if (key === DesignerField.nameZh) return { kind: 'names', zh: text, en: input.names.en }
  if (key === DesignerField.nameEn) return { kind: 'names', zh: input.names.zh, en: text }
  if (key === DesignerField.count) return countPlan(input, wholeOf(text))
  if (key === 'confirm') return confirmPlan(input)
  /** Typed whole number. */
  const n = wholeOf(text)
  if (key === DesignerField.columns)
    return write(
      n !== undefined && n >= 1 && n !== input.columns ? { type: 'grid', columns: n } : undefined
    )
  if (key === DesignerField.gap) {
    /** Nearest theme spacing step. */
    const step = n === undefined ? undefined : snapGap(n, input.gapSteps)
    return write(
      step !== undefined && step.px !== input.gapPx ? { type: 'grid', gap: step.token } : undefined
    )
  }
  /** Selected region. */
  const region = input.regions.find((r) => r.id === input.selected)
  if (region === undefined) return NO_COMMIT
  return key === 'delete'
    ? deletePlan(input, region)
    : write(regionAction(region, input, key, text))
}

export default defineHelper({})
