/**
 * Unit settings write the config of a `defineXXX` call. Keys whose value names an export of the
 * module (`initial` and `reducer` of a store, `run` of an effect, `compute` of a derive) must name
 * one the module exports; another name would only fail when the generated app runs, so the edit is
 * refused and the file is left as it was.
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { executeEditCommand, HostErrorCode } from '../src/index.ts'

/** Temporary project roots removed after each test. */
const roots: string[] = []

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

/** Source of store `cart` with its initial value and reducer exported. */
const CART = `import { defineStore } from '@migaia/part-host'
export const initial = { count: 0 }
export function reduce(state: typeof initial) { return state }
export default defineStore({ initial: 'initial' })
`

/** Project root holding store `cart`; returns the store file path too. */
function project(): { root: string; file: string } {
  /** Project root. */
  const root = mkdtempSync(join(tmpdir(), 'unit-config-names-'))
  roots.push(root)
  mkdirSync(join(root, 'stores'), { recursive: true })
  writeFileSync(join(root, 'part.project.json'), JSON.stringify({ org: 'acme', project: 'shop' }))
  writeFileSync(join(root, 'stores/cart.ts'), CART)
  return { root, file: join(root, 'stores/cart.ts') }
}

/** Code of the error `fn` throws. */
function codeOf(fn: () => unknown): unknown {
  try {
    fn()
  } catch (error) {
    return (error as { readonly code?: unknown }).code
  }
  return undefined
}

describe('unit settings export names', () => {
  it('refuse a reducer or initial value the module does not export', () => {
    const { root, file } = project()
    for (const config of [
      { reducer: 'reduce cart' },
      { reducer: 'missing' },
      { initial: 'nope' }
    ]) {
      expect(
        codeOf(() =>
          executeEditCommand(root, 'set-unit-config', {
            kind: 'store',
            id: 'cart',
            merge: true,
            config
          })
        )
      ).toBe(HostErrorCode.EDIT_INVALID_COMMAND)
    }
    expect(readFileSync(file, 'utf8')).toBe(CART)
  })

  it('accept names the module exports', () => {
    const { root, file } = project()
    executeEditCommand(root, 'set-unit-config', {
      kind: 'store',
      id: 'cart',
      merge: true,
      config: { reducer: 'reduce' }
    })
    expect(readFileSync(file, 'utf8')).toContain("reducer: 'reduce'")
  })
})
