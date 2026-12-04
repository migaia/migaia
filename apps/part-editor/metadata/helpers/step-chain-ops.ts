/**
 * Chain writes of single steps: an argument of the step at a path set (the step kept typed, and
 * nothing written when it already holds the value), and a step taken out of its list.
 */
import { defineHelper } from '@migaia/part-host'
import { readStepArg, stepTypeOf, writeStepArg, type IStepRecord } from '@migaia/part-plugin-studio'
import type { IChain } from '../types.ts'
import { valueAt, withValueAt, type IStepPath } from './step-path.ts'
import { keepStepType } from './step-values.ts'

/** Ids chosen in list argument `name` of `step`. */
export function chosenIds(step: IStepRecord, name: string): string[] {
  /** Stored list. */
  const raw = readStepArg(step, name)
  return Array.isArray(raw) ? raw.filter((id): id is string => typeof id === 'string') : []
}

/** Step at `path` with argument `name` set to `value`, or null when it already holds it. */
export function stepWithArg(
  chain: IChain,
  path: IStepPath,
  name: string,
  value: unknown
): IChain | null {
  /** Step edited. */
  const step = valueAt(chain, path)
  if (step === null || typeof step !== 'object') return null
  if (JSON.stringify(value) === JSON.stringify(readStepArg(step as IStepRecord, name))) return null
  /** Step with the argument written, still typed. */
  const next = keepStepType(
    stepTypeOf(step as IStepRecord),
    writeStepArg(step as IStepRecord, name, value)
  )
  return withValueAt(chain, path, next) as IChain
}

/** Chain with item `index` of the list at `listPath` removed. */
export function withoutStep(chain: IChain, listPath: IStepPath, index: number): IChain | null {
  /** List holding the step. */
  const list = valueAt(chain, listPath)
  if (!Array.isArray(list)) return null
  return withValueAt(
    chain,
    listPath,
    list.filter((_, at) => at !== index)
  ) as IChain
}

export default defineHelper({})
