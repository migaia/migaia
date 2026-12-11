/**
 * Delivery and catalog helpers: safe project paths and module names, content hashing, JSON document
 * diffs that shrink, grow and drop keys, descriptor id splitting, the HTTP exits of a command,
 * asset reference rewriting inside arrays and `$asset` objects, and the descriptor error text.
 */
import { describe, expect, it } from 'vitest'
import {
  diffJsonDocument,
  formatAssetRef,
  hashBytes,
  isContentHash,
  isModuleName,
  isSafeProjectPath,
  rewriteAssetRefs,
  splitDescriptorId
} from '../src/index.ts'
import { commandRoutes, Commands } from '../src/commands/index.ts'
import { PartContractErrorText } from '../src/error-text.ts'

/** A valid content hash used as an asset reference. */
const HASH = `sha256-${'A'.repeat(43)}`

/** Resolves an asset hash to a test URL. */
function assetUrl(hash: string): string {
  return `https://cdn.test/${hash}`
}

describe('project paths and module names', () => {
  it('accepts relative slash-separated safe segments and refuses traversal or odd segments', () => {
    expect(isSafeProjectPath('pages/home.json')).toBe(true)
    expect(isSafeProjectPath('src/_util.v2-x.ts')).toBe(true)
    for (const path of [
      '',
      '/abs.ts',
      'a\\b.ts',
      'a//b.ts',
      'a/./b.ts',
      'a/../b.ts',
      '.hidden',
      '-flag',
      'sp ace.ts'
    ]) {
      expect(isSafeProjectPath(path), path).toBe(false)
    }
  })

  it('accepts only safe .ts and .tsx module paths', () => {
    expect(isModuleName('parts/card.tsx')).toBe(true)
    expect(isModuleName('lib/x.ts')).toBe(true)
    expect(isModuleName('lib/x.js')).toBe(false)
    expect(isModuleName('../x.ts')).toBe(false)
  })
})

describe('content hashing', () => {
  it('hashes bytes to a sha256 base64url content hash', async () => {
    /** Hash of the empty input. */
    const empty = await hashBytes(new Uint8Array())
    expect(empty).toBe('sha256-47DEQpj8HBSa-_TImW-5JCeuQeRkm5NMpJWZG3hSuFU')
    expect(isContentHash(empty)).toBe(true)
    /** Hash of a slice view, which must hash only the viewed bytes. */
    const view = await hashBytes(new TextEncoder().encode('xabcx').subarray(1, 4))
    expect(view).toBe(await hashBytes(new TextEncoder().encode('abc')))
    expect(view).toBe('sha256-ungWv48Bz-pBQUDeXa4iI7ADYaOWF3qctBD_YfIAFa0')
    expect(isContentHash('sha256-short')).toBe(false)
  })
})

describe('JSON document diff', () => {
  it('removes trailing array items from the end and adds new ones in order', () => {
    expect(diffJsonDocument([1, 2, 3, 4], [1, 9]).ops).toEqual([
      { op: 'replace', path: '/1', value: 9 },
      { op: 'remove', path: '/3' },
      { op: 'remove', path: '/2' }
    ])
    expect(diffJsonDocument({ list: [1] }, { list: [1, 2, 3] }).ops).toEqual([
      { op: 'add', path: '/list/1', value: 2 },
      { op: 'add', path: '/list/2', value: 3 }
    ])
  })

  it('removes and adds object keys with escaped pointer segments, counting each step', () => {
    /** Steps reported through `onStep`. */
    let steps = 0
    /** Diff of the two objects. */
    const diff = diffJsonDocument(
      { 'a/b': 1, keep: true, 'c~d': 2 },
      { keep: true, 'new/key': 3 },
      {
        onStep: () => {
          steps += 1
        }
      }
    )
    expect(diff.ops).toEqual([
      { op: 'remove', path: '/a~1b' },
      { op: 'remove', path: '/c~0d' },
      { op: 'add', path: '/new~1key', value: 3 }
    ])
    expect(diff.workCount).toBeGreaterThanOrEqual(diff.ops.length)
    expect(steps).toBe(diff.workCount)
  })
})

describe('descriptor ids and command exits', () => {
  it('splits a descriptor id at its last @', () => {
    expect(splitDescriptorId('ui:card@2')).toEqual({ name: 'ui:card', major: 2 })
    expect(splitDescriptorId('scope/a@b@10')).toEqual({ name: 'scope/a@b', major: 10 })
  })

  it('lists three exits for every-level commands, one for routed commands and none for CLI-only ones', () => {
    expect(commandRoutes(Commands['commands.list'])).toEqual([
      'POST /cmd/commands.list',
      'POST /t/:tenant/cmd/commands.list',
      'POST /t/:tenant/w/:workspace/cmd/commands.list'
    ])
    expect(commandRoutes(Commands['rules.list'])).toHaveLength(1)
    expect(commandRoutes(Commands['org.bootstrap'])).toEqual([])
  })

  it('formats the descriptor error text with its detail', () => {
    expect(PartContractErrorText.descriptorInvalid('missing id')).toBe(
      'invalid descriptor: missing id'
    )
  })
})

describe('asset reference rewriting', () => {
  it('rewrites references inside arrays and $asset objects, keeping untouched values identical', () => {
    /** Array without references. */
    const plain = ['a', 1, { b: 'c' }]
    expect(rewriteAssetRefs(plain, assetUrl)).toBe(plain)
    expect(rewriteAssetRefs(['x', formatAssetRef(HASH)], assetUrl)).toEqual([
      'x',
      `https://cdn.test/${HASH}`
    ])
    expect(rewriteAssetRefs({ $asset: HASH }, assetUrl)).toBe(`https://cdn.test/${HASH}`)
    expect(rewriteAssetRefs({ $asset: formatAssetRef(HASH) }, assetUrl)).toBe(
      `https://cdn.test/${HASH}`
    )
    /** Object whose `$asset` is not a string, so it is walked as a record. */
    const notRef = { $asset: 7 }
    expect(rewriteAssetRefs(notRef, assetUrl)).toBe(notRef)
    /** Object with `$asset` beside another key. */
    const mixed = { $asset: HASH, extra: true }
    expect(rewriteAssetRefs(mixed, assetUrl)).toBe(mixed)
    expect(rewriteAssetRefs(null, assetUrl)).toBeNull()
  })
})
