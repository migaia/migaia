import { describe, expect, it } from 'vitest'
import { checkDelivery, parseSnapshot, type IPartSnapshot } from '../src/index.ts'

/** A valid content hash. */
const HASH = `sha256-${'A'.repeat(43)}`

/** Snapshot with one fragment data definition, overridable per test. */
function snapshot(
  data: unknown,
  descriptors: unknown[] = [
    { kind: 'fragment', id: 'hero@1', fragment: { node: { tag: 'box@1' } } }
  ]
): Record<string, unknown> {
  return {
    lock: {
      format: 1,
      project: 'p',
      tag: 't',
      blueprints: [],
      definitions: ['hero@1'],
      modules: [],
      ...(data === undefined ? {} : { data })
    },
    blueprints: [],
    descriptors
  }
}

/** Encodes a value as snapshot bytes. */
function bytes(value: unknown): Uint8Array {
  return new TextEncoder().encode(JSON.stringify(value))
}

/** Pointer on the cause of a parseSnapshot failure. */
function pointerOf(value: unknown): string {
  try {
    parseSnapshot(bytes(value))
  } catch (error) {
    expect((error as { code?: string }).code).toBe('SNAPSHOT_INVALID')
    return (error as { cause: { pointer: string } }).cause.pointer
  }
  throw new Error('expected SNAPSHOT_INVALID')
}

describe('lock.data', () => {
  it('parses snapshots with and without data', () => {
    expect(
      parseSnapshot(bytes(snapshot([{ id: 'hero@1', kind: 'fragment', revision: HASH }]))).lock.data
    ).toHaveLength(1)
    expect(parseSnapshot(bytes(snapshot(undefined))).lock.data).toBeUndefined()
  })

  it('reports each problem at its pointer', () => {
    expect(pointerOf(snapshot([{ id: 'hero@1', kind: 'effect', revision: HASH }]))).toBe(
      '/lock/data/0/kind'
    )
    expect(pointerOf(snapshot([{ id: 'hero@1', kind: 'fragment', revision: 'x' }]))).toBe(
      '/lock/data/0/revision'
    )
    expect(
      pointerOf(
        snapshot([
          { id: 'hero@1', kind: 'fragment', revision: HASH },
          { id: 'hero@1', kind: 'fragment', revision: HASH }
        ])
      )
    ).toBe('/lock/data/1/id')
    expect(pointerOf(snapshot([{ id: 'hero@1', kind: 'fragment', revision: HASH }], []))).toBe(
      '/lock/data/0/id'
    )
    expect(
      pointerOf(
        snapshot(
          [{ id: 'hero@1', kind: 'fragment', revision: HASH }],
          [{ kind: 'model', id: 'hero@1' }]
        )
      )
    ).toBe('/lock/data/0/id')
  })
})

describe('checkDelivery with data definitions', () => {
  it('counts lock.data ids as shipped with the snapshot', () => {
    const value = parseSnapshot(
      bytes(snapshot([{ id: 'hero@1', kind: 'fragment', revision: HASH }]))
    ) as IPartSnapshot
    const manifest = { format: 1 as const, build: 'b', definitions: [], renderers: [] }
    expect(checkDelivery(value, manifest)).toEqual({ ok: true })
    const plain = { ...value, lock: { ...value.lock, data: undefined } }
    expect(checkDelivery(plain, manifest)).toEqual({
      ok: false,
      missing: ['hero@1'],
      missingStores: []
    })
  })
})
