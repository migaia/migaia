/**
 * Studio event-chain editing helpers (`form/events.ts`): Builds typed event chains with modifiers,
 * conditional steps, and immutable step drag-reordering.
 */
import type { IEventChain, IModifier, IStep } from '@migaia/part-host'
import { createStudioError, PartStudioErrorCode } from '../error-code.ts'
import { studioErrorText } from '../text.ts'

/** Resolved source code location opened when clicking "Open Source" on an effect step. */
export type IEffectSourceLocation = {
  readonly effectId: string
  readonly exportName: string
  readonly file: string
  /** 1-based line number of the exported effect declaration. */
  readonly line: number
}

/** Creates an immutable `IEventChain` from modifiers and ordered steps. */
export function createEventChain(
  steps: readonly IStep[],
  modifiers?: readonly IModifier[]
): IEventChain {
  return {
    ...(modifiers !== undefined && modifiers.length > 0 ? { modifiers: [...modifiers] } : {}),
    steps: [...steps]
  }
}

/**
 * Reorders one step in `chain.steps` from `fromIndex` to `toIndex`, returning a new `IEventChain`.
 * Throws `STUDIO_STRUCTURE_INVALID` when either index is out of range.
 */
export function reorderChainSteps(
  chain: IEventChain,
  fromIndex: number,
  toIndex: number
): IEventChain {
  /** Number of steps currently in the chain. */
  const len = chain.steps.length
  if (fromIndex < 0 || fromIndex >= len || toIndex < 0 || toIndex >= len) {
    throw createStudioError(
      PartStudioErrorCode.structureInvalid,
      studioErrorText.structureInvalid(
        `step reorder index out of bounds (${fromIndex} -> ${toIndex} for length ${len})`
      ),
      undefined,
      { fromIndex, toIndex, length: len }
    )
  }
  if (fromIndex === toIndex) return chain
  /** Mutable copy used to relocate the dragged step in O(N). */
  const nextSteps = [...chain.steps]
  /** Step removed from `fromIndex`. */
  const [moved] = nextSteps.splice(fromIndex, 1)
  nextSteps.splice(toIndex, 0, moved)
  return { ...chain, steps: nextSteps }
}

/**
 * Scans `sourceText` for the 1-based declaration line of `exportName` (supporting `export async
 * function`, `export function`, and `export const`). Returns 1 when not explicitly matched.
 */
export function findExportLineInSource(sourceText: string, exportName: string): number {
  /** Source lines split once for a single O(N) scan. */
  const lines = sourceText.split('\n')
  /** Escaped identifier safe for matching exact declaration lines. */
  const escaped = exportName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  /** Pattern matching exported function or const declarations for `exportName`. */
  const pattern = new RegExp(
    `^\\s*export\\s+(?:async\\s+function|function|const|let)\\s+${escaped}\\b`
  )
  for (let i = 0; i < lines.length; i += 1) {
    if (pattern.test(lines[i])) return i + 1
  }
  return 1
}
