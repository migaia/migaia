/**
 * Resource operations offered by resource step arguments: a resource step calls one operation
 * (`<resource>.<operation>`), never a bare resource.
 */
import { defineHelper } from '@migaia/part-host'
import type { IUnit } from '../types.ts'
import { unitLabel, type IArgChoice } from './step-arg-choices.ts'

/** Operation names of a resource unit, in declaration order. */
export function resourceOperations(unit: IUnit): readonly string[] {
  /** Declared operations. */
  const operations = (unit.config as { readonly operations?: Readonly<Record<string, unknown>> })
    .operations
  return Object.keys(operations ?? {})
}

/**
 * One choice per operation of each resource (`<resource>.<operation>`): a resource step calls an
 * operation, never a bare resource.
 */
export function operationChoices(resources: readonly IUnit[], locale: 'en' | 'zh'): IArgChoice[] {
  /** Choices. */
  const out: IArgChoice[] = []
  for (const unit of resources)
    for (const op of resourceOperations(unit))
      out.push({ value: `${unit.id}.${op}`, label: `${unitLabel(unit, locale)} · ${op}` })
  return out
}

export default defineHelper({})
