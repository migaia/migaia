import { describe, expect, it } from 'vitest'
import { ASSET_REF_PATTERN, formatAssetRef, parseAssetRef, rewriteAssetRefs } from '../src/index.ts'

/** Valid SHA-256 content hash used in asset reference tests. */
const HASH = 'sha256-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'

describe('Asset references and rewriting', () => {
  it('formats, parses, and validates asset:<hash> references', () => {
    /** Formatted asset reference string. */
    const ref = formatAssetRef(HASH)
    expect(ref).toBe(`asset:${HASH}`)
    expect(new RegExp(ASSET_REF_PATTERN, 'u').test(ref)).toBe(true)
    expect(parseAssetRef(ref)).toBe(HASH)
    expect(parseAssetRef('not-an-asset')).toBeUndefined()
  })

  it('rewrites both asset:<hash> strings and { $asset } objects in O(n) without mutating input', () => {
    /** Sample metadata page fragment containing both string and object asset refs. */
    const doc = {
      id: 'hero',
      props: {
        src: formatAssetRef(HASH),
        poster: { $asset: HASH },
        title: 'Keep plain text'
      }
    }
    /** Rewritten metadata document with resolved URLs. */
    const rewritten = rewriteAssetRefs(doc, (hash) => `https://cdn.example.test/a/${hash}`)
    expect(rewritten).toEqual({
      id: 'hero',
      props: {
        src: `https://cdn.example.test/a/${HASH}`,
        poster: `https://cdn.example.test/a/${HASH}`,
        title: 'Keep plain text'
      }
    })
    expect(doc.props.src).toBe(`asset:${HASH}`)
  })
})
