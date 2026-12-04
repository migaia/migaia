/**
 * The production build compiles Tailwind from the shadcn `ui`, `parts` and `tianshu` folders. The
 * stack's layout scale must live where that scan reaches, or classes only the scale uses, such as
 * `justify-evenly`, have no rule in the built CSS.
 */
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { collectTailwindCandidates } from '../src/compile-tailwind.ts'

/** Shadcn plugin sources. */
const SHADCN_SRC = resolve(import.meta.dirname, '../../part-plugin-shadcn/src')

describe('shadcn scale candidates', () => {
  it('finds the stack scale classes in the folders the build scans', () => {
    /** Candidates from the scanned shadcn folders. */
    const candidates = new Set(
      collectTailwindCandidates([
        join(SHADCN_SRC, 'ui'),
        join(SHADCN_SRC, 'parts'),
        join(SHADCN_SRC, 'tianshu')
      ])
    )
    expect(
      ['justify-evenly', 'justify-around', 'items-baseline', 'gap-8'].filter(
        (name) => !candidates.has(name)
      )
    ).toEqual([])
  })
})
