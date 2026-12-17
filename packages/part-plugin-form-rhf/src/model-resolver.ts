/**
 * Model-backed resolver for `react-hook-form` (`@migaia/part-plugin-form-rhf`). Runs the same local
 * validation as the built-in `FormRuntime` (`collectLocalFormErrors`: declarative field rules,
 * field `validator` exports, the form-level `validate` export, messages in the page language) and
 * adds the model's Standard Schema errors when it declares one. Fields that are not mounted, or
 * belong to an inactive discriminator branch, get no local rules, as in the built-in engine.
 */
import {
  collectLocalFormErrors,
  type IFieldRuleText,
  type IFieldValidator,
  type IFormValidator,
  type IModelConfig,
  type IStandardSchemaV1
} from '@migaia/part-runtime'
import type { FieldErrors, FieldValues, ResolverOptions } from 'react-hook-form'
import { collectInactiveBranchFields } from './helpers.ts'
import { createStandardSchemaResolver } from './standard-resolver.ts'

/** Everything the model resolver reads, captured once per controller render. */
export type IRhfModelRules = {
  readonly model: IModelConfig
  readonly fieldValidators?: Readonly<Record<string, IFieldValidator>>
  readonly formValidator?: IFormValidator
  readonly discriminator?: string
  readonly branchFields?: Readonly<Record<string, readonly string[]>>
  /** Standard Schema of the model; it then owns the declarative field rules. */
  readonly schema?: IStandardSchemaV1
  /** Rule message language of the page; English with labels as written when absent. */
  readonly ruleText?: IFieldRuleText
}

/**
 * Model fields that get no local rules: fields RHF is not validating now (not mounted, or outside
 * the names a `trigger` asked for) and fields of an inactive discriminator branch.
 */
function skippedFields(
  rules: IRhfModelRules,
  values: Readonly<Record<string, unknown>>,
  validated: Readonly<Record<string, unknown>>
): Set<string> {
  /** Fields left out of local validation. */
  const skipped = new Set<string>()
  for (const name of Object.keys(rules.model.fields))
    if (!Object.hasOwn(validated, name)) skipped.add(name)
  if (rules.discriminator !== undefined && rules.branchFields !== undefined) {
    /** Branch selected by the discriminator value. */
    const active = String(values[rules.discriminator] ?? '')
    for (const name of collectInactiveBranchFields(rules.branchFields, active)) skipped.add(name)
  }
  return skipped
}

/**
 * Validates `values` with the model's local rules and its schema. Local errors win over schema
 * errors on the same field, matching the built-in engine.
 */
export async function resolveModelRules(
  rules: IRhfModelRules,
  values: FieldValues,
  context: unknown,
  options: ResolverOptions<FieldValues>
): Promise<{ values: FieldValues; errors: FieldErrors<FieldValues> }> {
  /** Local rule errors keyed by field. */
  const local = collectLocalFormErrors(
    rules.model,
    values,
    skippedFields(rules, values, options.fields),
    rules.fieldValidators ?? {},
    rules.formValidator,
    rules.schema,
    rules.ruleText
  )
  /** Schema outcome, or a pass-through when the model has no schema. */
  const schema =
    rules.schema === undefined
      ? { values, errors: {} }
      : await createStandardSchemaResolver<FieldValues>(rules.schema)(values, context, options)
  /** Merged RHF error tree. */
  const errors: Record<string, unknown> = { ...schema.errors }
  for (const [name, message] of Object.entries(local))
    errors[name] = { type: 'validation', message }
  if (Object.keys(errors).length === 0) return { values: schema.values, errors: {} }
  return { values: {}, errors: errors as FieldErrors<FieldValues> }
}
