/**
 * Changing the step of a create page starts the next step at its top: a long step leaves the page
 * scrolled down, and the reader would otherwise land in the middle of the next one.
 */
import { describe, expect, it } from 'vitest'
import { composedDocuments } from './composed-metadata.ts'

/** Every console page and shared fragment. */
const DOCUMENTS = composedDocuments(new URL('../metadata/', import.meta.url))

/** One step of an event, reduced to what this contract reads. */
type IFlowStep = {
  readonly when?: unknown
  readonly set?: { readonly select: string }
  readonly scrollTo?: unknown
}

/** Collects every step list below `node` that changes the current step of a create page. */
function collectStepChanges(node: unknown, out: IFlowStep[][]): void {
  if (node === null || typeof node !== 'object') return
  if (
    Array.isArray(node) &&
    node.some((item) => /^create(?:Proj|Ws)Step$/.test((item as IFlowStep)?.set?.select ?? ''))
  )
    out.push(node as IFlowStep[])
  for (const value of Object.values(node)) collectStepChanges(value, out)
}

describe('create page steps', () => {
  it('scroll to the top under the same condition as the step change', () => {
    /** Step lists that change the step. */
    const changes: IFlowStep[][] = []
    collectStepChanges(DOCUMENTS, changes)
    expect(changes.length).toBeGreaterThanOrEqual(12)
    for (const steps of changes) {
      /** Position of the step change. */
      const at = steps.findIndex((step) => step.set !== undefined)
      expect(steps[at + 1]).toEqual({
        ...(steps[at]?.when === undefined ? {} : { when: steps[at].when }),
        scrollTo: { top: 0 }
      })
    }
  })
})
