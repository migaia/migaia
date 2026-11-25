import { describe, expect, it } from 'vitest'
import { groupRemoteDefinitions, parseSnapshot, type IDescriptor } from '../src/index.ts'

/** Wraps a kind as a definition record. */
function definition(kind: string, id = `${kind}@1`): { readonly descriptor: IDescriptor } {
  return { descriptor: { kind, id } }
}

describe('groupRemoteDefinitions', () => {
  it('places each kind under its plugin spec key', () => {
    const input = [
      'enhancer',
      'derive',
      'effect',
      'resource',
      'fragment',
      'model',
      'http-api',
      'motion-preset',
      'modifier',
      'event-source',
      'part',
      'rule'
    ].map((kind) => definition(kind))
    const groups = groupRemoteDefinitions(input)
    const ids = (list: readonly { descriptor: IDescriptor }[]) =>
      list.map((item) => item.descriptor.kind)
    expect(ids(groups.enhancers)).toEqual(['enhancer'])
    expect(ids(groups.derives)).toEqual(['derive'])
    expect(ids(groups.effects)).toEqual(['effect'])
    expect(ids(groups.resources)).toEqual(['resource'])
    expect(ids(groups.fragments)).toEqual(['fragment'])
    expect(ids(groups.models)).toEqual(['model'])
    expect(ids(groups.httpApis)).toEqual(['http-api'])
    expect(ids(groups.extensions)).toEqual(['motion-preset', 'event-source'])
    expect(ids(groups.unsupported)).toEqual(['modifier', 'part', 'rule'])
  })

  it('keeps input order and runs in one pass', () => {
    const groups = groupRemoteDefinitions([
      definition('effect', 'b@1'),
      definition('effect', 'a@1')
    ])
    expect(groups.effects.map((item) => item.descriptor.id)).toEqual(['b@1', 'a@1'])
    const many = Array.from({ length: 10000 }, (_, index) =>
      definition(index % 2 === 0 ? 'effect' : 'derive', `d${index}@1`)
    )
    const start = performance.now()
    expect(groupRemoteDefinitions(many).effects).toHaveLength(5000)
    expect(performance.now() - start).toBeLessThan(200)
  })

  it('lets snapshots export resources', () => {
    const snapshot = (kind: string) =>
      new TextEncoder().encode(
        JSON.stringify({
          lock: {
            format: 1,
            project: 'p',
            tag: 't',
            blueprints: [],
            definitions: [],
            modules: [
              { name: 'a.ts', id: 'i', url: 'u', integrity: 's', exports: [{ id: 'r@1', kind }] }
            ]
          },
          blueprints: [],
          descriptors: []
        })
      )
    expect(() => parseSnapshot(snapshot('resource'))).not.toThrow()
    expect(() => parseSnapshot(snapshot('rule'))).toThrow(
      'must be enhancer, effect, derive or resource'
    )
  })
})
