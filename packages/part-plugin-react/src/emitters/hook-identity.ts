/**
 * Dev identity of a node component (`@migaia/part-plugin-react`): the name a dev build declares a
 * node component under carries the order of the hooks it calls. React Fast Refresh keys a component
 * by its declared name, so an edit that changes a node's hooks makes a new component that mounts
 * anew, and an edit that keeps them keeps the name and the node's local state.
 */

/** Hook calls in emitted code: `useX(` with an upper-case letter after `use`. */
const HOOK_CALL = /\buse[A-Z]\w*\s*\(/g

/** FNV-1a 32-bit offset basis and prime; fixed by the algorithm. */
const FNV = { offset: 0x811c9dc5, prime: 0x01000193 } as const

/** FNV-1a hash of `text` in base 36: short, stable across runs and platforms. */
function fnv1a(text: string): string {
  /** Hash so far, kept as an unsigned 32-bit integer. */
  let hash = FNV.offset
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, FNV.prime) >>> 0
  }
  return hash.toString(36)
}

/** Signature of the hooks `code` calls, in call order; equal for code calling the same hooks. */
export function hookSignature(code: string): string {
  /** Hook names in call order. */
  const calls: string[] = []
  for (const match of code.matchAll(HOOK_CALL)) calls.push(match[0].replace(/\s*\($/, ''))
  return fnv1a(calls.join(','))
}
