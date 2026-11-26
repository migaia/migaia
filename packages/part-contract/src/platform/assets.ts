/**
 * Asset references: `asset:<hash>` strings and `{ $asset: '<hash>' }` binding objects, plus pure
 * O(n) rewriting to dev or published tenant URLs.
 */
import { isRecord } from '../record.ts'

/** Prefix of a string asset reference value. */
const ASSET_PREFIX = 'asset:'

/**
 * JSON Schema `pattern` of an asset reference: `asset:` and a content hash (`sha256-` plus 43
 * base64url characters). The whole value must match; references inside longer text do not count.
 */
export const ASSET_REF_PATTERN = '^asset:sha256-[A-Za-z0-9_-]{43}$'

/** Compiled asset reference grammar. */
const ASSET_REF = new RegExp(ASSET_REF_PATTERN, 'u')

/** Hash named by an asset reference string, or `undefined` when the text is not one. */
export function parseAssetRef(text: string): string | undefined {
  return ASSET_REF.test(text) ? text.slice(ASSET_PREFIX.length) : undefined
}

/** Asset reference string of a content hash; the inverse of `parseAssetRef` for valid hashes. */
export function formatAssetRef(hash: string): string {
  return `${ASSET_PREFIX}${hash}`
}

/**
 * Recursively rewrites `asset:<hash>` strings and `{ $asset: '<hash>' }` objects inside any JSON
 * value using `resolveUrl`, returning a new value only where replacements occur (O(n)).
 */
export function rewriteAssetRefs<T>(value: T, resolveUrl: (hash: string) => string): T {
  if (typeof value === 'string') {
    const hash = parseAssetRef(value)
    return (hash === undefined ? value : resolveUrl(hash)) as T
  }
  if (Array.isArray(value)) {
    let changed = false
    const next = value.map((item) => {
      const updated = rewriteAssetRefs(item, resolveUrl)
      if (updated !== item) changed = true
      return updated
    })
    return (changed ? next : value) as T
  }
  if (isRecord(value)) {
    const keys = Object.keys(value)
    if (keys.length === 1 && keys[0] === '$asset' && typeof value.$asset === 'string') {
      const raw = value.$asset
      const hash = parseAssetRef(raw) ?? raw
      return resolveUrl(hash) as T
    }
    let changed = false
    const next: Record<string, unknown> = {}
    for (const [key, entry] of Object.entries(value)) {
      const updated = rewriteAssetRefs(entry, resolveUrl)
      if (updated !== entry) changed = true
      next[key] = updated
    }
    return (changed ? next : value) as T
  }
  return value
}
