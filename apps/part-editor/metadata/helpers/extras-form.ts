/**
 * Form section of the inspector: the model, engine and leave prompt, and the field the form
 * switches on with the fields each branch shows, typed as `branch: field, field; branch:`.
 */
import { defineHelper } from '@migaia/part-host'
import { fieldText as text, type IExtrasFields } from './extras-fields.ts'
import type { ISectionSpec } from './extras-section-specs.ts'

/** Form section: applied through a button. */
export const FORM_SECTION: ISectionSpec = {
  key: 'form',
  testId: 'inspector-form',
  title: 'formTitle',
  hasApply: true,
  fields: [
    { field: 'formModel', control: 'text', label: 'formModel', hint: 'formModelPlaceholder' },
    { field: 'formEngine', control: 'select', label: 'formEngine' },
    { field: 'formLeavePrompt', control: 'switch', label: 'formLeavePrompt' },
    {
      field: 'formDiscriminator',
      control: 'text',
      label: 'formDiscriminator',
      hint: 'formDiscriminatorPlaceholder'
    },
    {
      field: 'formBranches',
      control: 'text',
      label: 'formBranches',
      hint: 'formBranchesPlaceholder'
    }
  ]
}

/**
 * Branches typed as `branch: field, field; branch:`: each branch with the fields only it shows.
 * Blank entries and blank names are skipped.
 */
function parseBranches(typed: string): Record<string, string[]> {
  /** Branches read so far. */
  const branches: Record<string, string[]> = {}
  for (const entry of typed.split(';')) {
    /** Position of the branch name end. */
    const colon = entry.indexOf(':')
    /** Branch name. */
    const name = (colon < 0 ? entry : entry.slice(0, colon)).trim()
    if (name === '') continue
    branches[name] = (colon < 0 ? '' : entry.slice(colon + 1))
      .split(',')
      .map((field) => field.trim())
      .filter((field) => field !== '')
  }
  return branches
}

/**
 * Discriminator and branches of `fields`; none for a blank discriminator, since the branches switch
 * on it.
 */
export function formSwitch(fields: IExtrasFields): Record<string, unknown> {
  /** Field the form switches on. */
  const discriminator = text(fields, 'formDiscriminator')
  if (discriminator === '') return {}
  /** Typed branches. */
  const branches = parseBranches(text(fields, 'formBranches'))
  return { discriminator, ...(Object.keys(branches).length > 0 ? { branches } : {}) }
}

export default defineHelper({})
