import { describe, expect, it } from 'vitest'
import {
  ASSET_REF_PATTERN,
  collectDefinitions,
  descriptorView,
  formatAssetRef,
  parseAssetRef,
  rewriteAssetRefs,
  rewriteAssetRefsInOps,
  validateDescriptor,
  type IBlueprint
} from '../src/index.ts'

/** A valid content hash. */
const H = `sha256-${'D'.repeat(43)}`
/** Address builder for rewritten references. */
const urlOf = (hash: string) => `https://cdn/${hash}`

describe('asset references', () => {
  it('formats and parses references symmetrically', () => {
    expect(parseAssetRef(formatAssetRef(H))).toBe(H)
    for (const text of ['asset:abc', 'asset:', `xasset:${H}`, ` asset:${H}`, `asset:${H} `]) {
      expect(parseAssetRef(text)).toBeUndefined()
      expect(new RegExp(ASSET_REF_PATTERN, 'u').test(text)).toBe(false)
    }
    expect(new RegExp(ASSET_REF_PATTERN, 'u').test(formatAssetRef(H))).toBe(true)
  })

  it('allows accept only on asset controls', () => {
    const check = (control: unknown) => () =>
      validateDescriptor({ kind: 'part', id: 'img@1', editor: { controls: { src: control } } })
    expect(check({ control: 'asset', accept: ['image/*'] })).not.toThrow()
    expect(check({ control: 'text', accept: ['image/*'] })).toThrow()
    expect(
      check({ control: 'asset', accept: Array.from({ length: 17 }, () => 'image/*') })
    ).toThrow()
  })

  it('locates whole-value references only', () => {
    const blueprint: IBlueprint = {
      id: 'a',
      version: 1,
      root: { tag: 'img@1', facets: { props: { src: `asset:${H}`, title: `见 asset:${H}` } } }
    }
    const catalog = descriptorView([])
    expect(
      collectDefinitions([blueprint], catalog, { located: true }).filter(
        (ref) => ref.kind === 'asset'
      )
    ).toEqual([{ id: H, kind: 'asset', blueprint: 'a', address: 'img', path: '/facets/props/src' }])
    expect(collectDefinitions([blueprint], catalog)).not.toContain(H)
  })

  it('rewrites references, sharing untouched subtrees and leaving the input alone', () => {
    const untouched = { tag: 'box@1', facets: { props: { x: 1 } } }
    const blueprint: IBlueprint = {
      id: 'a',
      version: 1,
      root: {
        tag: 'box@1',
        facets: { style: { backgroundImage: `asset:${H}` } },
        children: [{ tag: 'img@1', facets: { attrs: { src: `asset:${H}` } } }, untouched]
      }
    }
    const copy = JSON.parse(JSON.stringify(blueprint))
    const out = rewriteAssetRefs(blueprint, urlOf)
    expect(out.root.facets?.style?.backgroundImage).toBe(urlOf(H))
    expect(out.root.children?.[0]?.facets?.attrs?.src).toBe(urlOf(H))
    expect(out.root.children?.[1]).toBe(untouched)
    expect(blueprint).toEqual(copy)
    const big: IBlueprint = {
      id: 'big',
      version: 1,
      root: {
        tag: 'box@1',
        children: Array.from({ length: 10000 }, () => ({
          tag: 'img@1',
          facets: { props: { src: `asset:${H}` } }
        }))
      }
    }
    const start = performance.now()
    rewriteAssetRefs(big, urlOf)
    expect(performance.now() - start).toBeLessThan(200)
  })

  it('rewrites values inside patch operations', () => {
    const ops = [
      { op: 'replace' as const, path: '/root/facets/props/src', value: `asset:${H}` },
      {
        op: 'add' as const,
        path: '/root/children/0',
        value: { tag: 'img@1', facets: { props: { src: `asset:${H}` } } }
      },
      { op: 'replace' as const, path: '/root/facets/props', value: { src: `asset:${H}` } },
      { op: 'remove' as const, path: '/root/facets/props/src' },
      { op: 'replace' as const, path: '/root/facets/events/click', value: `asset:${H}` }
    ]
    const copy = JSON.parse(JSON.stringify(ops))
    const out = rewriteAssetRefsInOps(ops, urlOf)
    expect(out[0]).toMatchObject({ value: urlOf(H) })
    expect(out[1]).toMatchObject({ value: { facets: { props: { src: urlOf(H) } } } })
    expect(out[2]).toMatchObject({ value: { src: urlOf(H) } })
    expect(out[3]).toBe(ops[3])
    expect(out[4]).toBe(ops[4])
    expect(ops).toEqual(copy)
  })
})
