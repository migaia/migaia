/**
 * `set-unit-source` replaces a unit's whole source with an undo value, after the scanner's static
 * reader accepts it: a syntax error (with its line and column), a different `defineXXX` kind, or a
 * `run`/`compute` name without its export is refused and the file stays as it was.
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { executeEditCommand } from '../src/index.ts'

/** Temp project root of the current test. */
let root = ''

/** Source of `effects/ping.ts`. */
const PING = `import { defineEffect, type IEffectContext } from '@migaia/part-host'

/** Logs a ping. */
export function ping(ctx: IEffectContext): void {
  void ctx
}

export default defineEffect({ run: 'ping', reads: [], writes: [], resources: [] })
`

/** Source of `derives/total.ts`. */
const TOTAL = `import { defineDerive } from '@migaia/part-host'

/** Sums the cart. */
export function total(): number {
  return 0
}

export default defineDerive({ compute: 'total', reads: [] })
`

/** Writes a project-relative file. */
function put(rel: string, text: string): void {
  mkdirSync(dirname(join(root, rel)), { recursive: true })
  writeFileSync(join(root, rel), text)
}

/** Reads a project-relative file. */
function read(rel: string): string {
  return readFileSync(join(root, rel), 'utf8')
}

/** Runs `set-unit-source` and returns the thrown error, or `undefined` when it succeeded. */
function failure(kind: string, id: string, source: string): Error | undefined {
  try {
    executeEditCommand(root, 'set-unit-source', { kind, id, source })
    return undefined
  } catch (error) {
    return error as Error
  }
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'unit-source-'))
  put('part.project.json', JSON.stringify({ org: 'demo', project: 'src' }))
  put('effects/ping.ts', PING)
  put('derives/total.ts', TOTAL)
})

afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

describe('set-unit-source', () => {
  it('writes the new source and returns the old one', () => {
    const next = PING.replace('void ctx', 'void ctx.stores')
    const result = executeEditCommand(root, 'set-unit-source', {
      kind: 'effect',
      id: 'ping',
      source: next
    })
    expect(read('effects/ping.ts')).toBe(next)
    expect(result.previousValue).toBe(PING)
    expect(result.files).toEqual([join(root, 'effects/ping.ts')])
  })

  it('refuses a syntax error with its line and column and keeps the file', () => {
    const error = failure('effect', 'ping', PING.replace('void ctx\n', 'void (ctx\n'))
    expect((error as { code?: string } | undefined)?.code).toBe('PARSE_FAILED')
    expect(error?.message).toMatch(/line 6, column 1\b/)
    expect(read('effects/ping.ts')).toBe(PING)
  })

  it('refuses another unit kind and a missing run export, and keeps the file', () => {
    for (const source of [
      PING.replace(/defineEffect/g, 'defineStore'),
      PING.replace('export function ping(', 'export function pong('),
      PING.replace(
        "export default defineEffect({ run: 'ping', reads: [], writes: [], resources: [] })\n",
        ''
      )
    ]) {
      expect((failure('effect', 'ping', source) as { code?: string } | undefined)?.code).toBe(
        'EDIT_INVALID_COMMAND'
      )
      expect(read('effects/ping.ts')).toBe(PING)
    }
    expect(
      (
        failure('derive', 'total', TOTAL.replace('export function total(', 'function total(')) as {
          code?: string
        }
      )?.code
    ).toBe('EDIT_INVALID_COMMAND')
    expect(read('derives/total.ts')).toBe(TOTAL)
  })

  it('writes a store reducer and refuses a reducer name without its export', () => {
    /** Store with a reducer and its actions. */
    const cart = `import { defineStore } from '@migaia/part-host'

/** Empty cart. */
export const initial = { items: [] as string[] }

/** Adds an item. */
export function reduce(state: typeof initial, action: { type: string; id?: string }) {
  return action.type === 'add' ? { items: [...state.items, String(action.id)] } : state
}

export default defineStore({ initial: 'initial', reducer: 'reduce', actions: { add: ['id'] } })
`
    put(
      'stores/cart.ts',
      "import { defineStore } from '@migaia/part-host'\nexport const initial = { items: [] }\nexport default defineStore({ initial: 'initial' })\n"
    )
    executeEditCommand(root, 'set-unit-source', { kind: 'store', id: 'cart', source: cart })
    expect(read('stores/cart.ts')).toBe(cart)
    expect(
      (
        failure('store', 'cart', cart.replace('export function reduce(', 'function reduce(')) as {
          code?: string
        }
      )?.code
    ).toBe('EDIT_INVALID_COMMAND')
    expect(read('stores/cart.ts')).toBe(cart)
  })

  it('refuses unknown kinds and missing units', () => {
    expect((failure('widget', 'ping', PING) as { code?: string }).code).toBe('EDIT_INVALID_COMMAND')
    expect((failure('effect', 'nope', PING) as { code?: string }).code).toBe(
      'EDIT_TARGET_NOT_FOUND'
    )
  })
})
