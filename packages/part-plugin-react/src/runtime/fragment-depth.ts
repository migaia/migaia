/**
 * Recursive fragment depth (`framework/react/fragment-depth.ts`, core R11/R15). Each
 * `Fragment_<id>` level provides its depth so nested self-references, which render inside template
 * rows that do not forward props, still know how deep they are and stop at `maxDepth`.
 */
import { createContext } from 'react'

/** Depth of the innermost rendered recursive fragment level (0 outside any recursive fragment). */
export const FragmentDepthContext = createContext(0)
