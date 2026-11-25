import { describe, expect, it } from 'vitest'
import {
  argRefs,
  ERROR_CHAIN_LIMIT,
  PlatformDerive,
  PlatformEffect,
  ReferenceKind,
  StateSource,
  referenceSource,
  summarizeCauses,
  valueRefKey
} from '../src/index.ts'
import { locatedReferences } from '../src/platform/references.ts'
import { parseBlueprint } from '../src/index.ts'
import { createTestCatalog } from './fixtures/catalog.ts'

describe('message value references and error cause chain', () => {
  it('recognizes $t references with any string and classifies them as context', () => {
    /** Valid message reference without args. */
    const simple = { $t: 'wb:identity.login.title' }
    /** Valid message reference with nested state reference in args. */
    const withArgs = { $t: 'wb:x', args: { n: { $state: 'page.n' } } }
    /** Malformed uppercase namespace: still a $t reference so it is not treated as a literal object. */
    const badCase = { $t: 'Wb:x' }
    /** Malformed empty key: still a $t reference. */
    const badKey = { $t: 'wb:' }
    /** Extra key other than args: not a value reference. */
    const extraKey = { $t: 'wb:x', path: 'a' }
    /** Non-string $t: not a value reference. */
    const nonString = { $t: 3 }

    expect(valueRefKey(simple)).toBe('$t')
    expect(valueRefKey(withArgs)).toBe('$t')
    expect(valueRefKey(badCase)).toBe('$t')
    expect(valueRefKey(badKey)).toBe('$t')
    expect(valueRefKey(extraKey)).toBeUndefined()
    expect(valueRefKey(nonString)).toBeUndefined()

    expect(referenceSource(simple)).toBe(StateSource.context)
    expect(referenceSource(withArgs)).toBe(StateSource.context)
    expect(referenceSource(badCase)).toBe(StateSource.context)
    expect(referenceSource(badKey)).toBe(StateSource.context)
  })

  it('collects $t and nested refs in its args via argRefs and locatedReferences', () => {
    /** Argument object containing a message reference with a nested state reference. */
    const args = { x: { $t: 'wb:x', args: { n: { $state: 'page.n' } } } }
    /** Collected references. */
    const found = argRefs(args, '')
    expect(found).toEqual([
      { ref: args.x, path: '/x' },
      { ref: { $state: 'page.n' }, path: '/x/args/n' }
    ])

    /** Blueprint with a node carrying the message reference in props. */
    const bp = parseBlueprint({
      id: 'bp',
      version: 1,
      root: {
        tag: 'box@1',
        id: 'root',
        facets: { props: { x: { $t: 'wb:x', args: { n: { $state: 'page.n' } } } } }
      }
    })
    /** Located references of the blueprint. */
    const refs = locatedReferences([bp], createTestCatalog([{ kind: 'part', id: 'box@1' }]))
    expect(refs).toContainEqual({
      id: 'wb:x',
      kind: ReferenceKind.message,
      blueprint: 'bp',
      address: 'root',
      path: '/facets/props/x'
    })
    expect(refs).toContainEqual({
      id: 'page',
      kind: ReferenceKind.state,
      blueprint: 'bp',
      address: 'root',
      path: '/facets/props/x/args/n',
      statePath: 'page.n'
    })
  })

  it('registers platform locale effect and i18n error derive ids', () => {
    expect(PlatformEffect.localeSet).toBe('part.locale.set@1')
    expect(PlatformDerive.i18nError).toBe('part.i18n.error@1')
  })

  it('summarizes error cause chains from outer to inner up to ERROR_CHAIN_LIMIT', () => {
    expect(ERROR_CHAIN_LIMIT).toBe(8)
    /** Deeply nested cause chain exceeding the limit. */
    let deep: Error = Object.assign(new Error('root'), {
      source: 'part.catalog',
      code: 'E0',
      messageArgs: { wait: 'minutes', minutes: 15, ignored: { nested: true } }
    })
    for (let i = 1; i <= 10; i += 1) {
      deep = Object.assign(new Error(`layer-${i}`, { cause: deep }), {
        source: 'part.workbench',
        code: `E${i}`
      })
    }
    /** Summarized chain. */
    const causes = summarizeCauses(deep)
    expect(causes).toHaveLength(8)
    expect(causes[0]).toEqual({ source: 'part.workbench', code: 'E10', message: 'layer-10' })
    expect(causes[7]).toEqual({ source: 'part.workbench', code: 'E3', message: 'layer-3' })

    /** Short chain preserving messageArgs with only string and number values. */
    const inner = Object.assign(new Error('locked'), {
      source: 'part.identity',
      code: 'LOGIN_LOCKED',
      messageArgs: { wait: 'minutes', minutes: 15, bad: [1] }
    })
    /** Outer wrapper error. */
    const outer = Object.assign(new Error('rejected', { cause: inner }), {
      source: 'part.workbench',
      code: 'WORKBENCH_COMMAND_REJECTED'
    })
    expect(summarizeCauses(outer)).toEqual([
      { source: 'part.workbench', code: 'WORKBENCH_COMMAND_REJECTED', message: 'rejected' },
      {
        source: 'part.identity',
        code: 'LOGIN_LOCKED',
        message: 'locked',
        messageArgs: { wait: 'minutes', minutes: 15 }
      }
    ])
  })
})
