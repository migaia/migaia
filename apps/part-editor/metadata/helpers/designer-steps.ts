/**
 * Commit plans of the layout designer as flat row fields, so the event chain of a field or button
 * runs the planned step directly (`designer-write`, `designer-save`, or storing the removal to
 * confirm) instead of waiting on an effect result: a dialog button unmounts as soon as it closes
 * the dialog, which would stop a chain that waits.
 */
import { defineHelper } from '@migaia/part-host'
import {
  NO_COMMIT,
  planDesignerCommit,
  type IDesignerCommit,
  type IDesignerCommitInput
} from './designer-commit.ts'

/** Step fields of `plan`: its kind and the value each kind's step needs. */
export function commitStep(plan: IDesignerCommit) {
  return {
    commitKind: plan.kind,
    commitAction: plan.kind === 'write' ? plan.action : null,
    commitZh: plan.kind === 'names' ? plan.zh : '',
    commitEn: plan.kind === 'names' ? plan.en : '',
    commitRemoval: plan.kind === 'confirm' ? plan.removal : null
  }
}

/** Field rows with the step their typed text commits; a row with no typed text commits nothing. */
export function withCommits<T extends { readonly key: string }>(
  rows: readonly T[],
  input: IDesignerCommitInput,
  typed: Readonly<Record<string, string>>
) {
  return rows.map((row) => {
    /** Text typed into the row's field. */
    const text = typed[row.key]
    return {
      ...row,
      ...commitStep(text === undefined ? NO_COMMIT : planDesignerCommit(input, row.key, text))
    }
  })
}

export default defineHelper({})
