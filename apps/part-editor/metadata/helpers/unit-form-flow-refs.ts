/**
 * Keeps a flow's step references in step with the row form: its `start` and every move's `to`
 * follow a renamed step, and the moves to a removed step go with it.
 */
import { defineHelper } from '@migaia/part-host'
import { unitFormEntries } from './unit-form-entries.ts'

/** `next` of a flow step with the moves to `from` sent to `to`, or dropped when `to` is undefined. */
function retargetNext(next: unknown, from: string, to: string | undefined): unknown {
  if (!Array.isArray(next)) return next
  /** Moves kept, in order. */
  const kept: unknown[] = []
  for (const move of next) {
    /** Step the move goes to. */
    const target = (move as { readonly to?: unknown } | null)?.to
    if (target !== from) kept.push(move)
    else if (to !== undefined) kept.push({ ...(move as object), to })
  }
  return kept
}

/**
 * Flow config with the references to step `from` (its `start` and every move's `to`) renamed to
 * `to`, or, when `to` is undefined, the moves to it dropped.
 */
function retargetFlow(
  config: Readonly<Record<string, unknown>>,
  from: string,
  to: string | undefined
): Readonly<Record<string, unknown>> {
  /** Steps with their moves retargeted. */
  const steps: Record<string, unknown> = {}
  for (const [key, step] of Object.entries(unitFormEntries('flow', config))) {
    steps[key] =
      step !== null && typeof step === 'object' && Object.hasOwn(step, 'next')
        ? { ...step, next: retargetNext(step.next, from, to) }
        : step
  }
  /** Config with the steps retargeted. */
  const next = { ...config, steps }
  return to !== undefined && config.start === from ? { ...next, start: to } : next
}

/**
 * Flow `config` after row form edit `op`: a rename moves the references to the renamed step, a
 * removal drops the moves to the removed step, any other edit leaves them alone.
 */
export function followStepRefs(
  config: Readonly<Record<string, unknown>>,
  op: { readonly op: string; readonly key?: string; readonly value?: unknown }
): Readonly<Record<string, unknown>> {
  if (op.key === undefined) return config
  if (op.op === 'remove') return retargetFlow(config, op.key, undefined)
  if (op.op === 'rename') return retargetFlow(config, op.key, String(op.value).trim())
  return config
}

/** True when `op` removes the step flow `config` starts at; a flow without it does not load. */
export function removesFlowStart(
  kind: string,
  config: Readonly<Record<string, unknown>>,
  op: { readonly op: string; readonly key?: string }
): boolean {
  return kind === 'flow' && op.op === 'remove' && config.start === op.key
}

export default defineHelper({})
