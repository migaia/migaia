import { describe, expect, it } from 'vitest'
import {
  isScopedMaterialId,
  remoteDataDefinitionsOf,
  toCatalogSchema,
  toRuntimeDataDefinition,
  type IDescriptor,
  type IPartSnapshot,
  type IRemoteDataDefinition
} from '../src/index.ts'

/** A valid content hash. */
const HASH = `sha256-${'C'.repeat(43)}`
/** Fragment with string args. */
const hero: IDescriptor = {
  kind: 'fragment',
  id: 't-acme.hero@1',
  args: { type: 'object', properties: { title: { type: 'string' } }, required: ['title'] },
  fragment: { node: { tag: 'box@1' } }
}
/** Model with an object schema. */
const order: IDescriptor = {
  kind: 'model',
  id: 't-acme.order@1',
  model: { schema: { type: 'object', properties: { id: { type: 'string' } } }, key: ['id'] }
}
/** Motion preset. */
const pop = {
  kind: 'motion-preset',
  id: 't-acme.pop@1',
  keyframes: [{ opacity: 0 }]
} as IDescriptor

/** Data definition of a descriptor. */
const data = (
  descriptor: IDescriptor,
  overrides: Partial<IRemoteDataDefinition> = {}
): IRemoteDataDefinition => ({
  kind: descriptor.kind as IRemoteDataDefinition['kind'],
  id: descriptor.id,
  revision: HASH,
  descriptor,
  ...overrides
})

/** Cause reason of a thrown DESCRIPTOR_INVALID. */
function reasonOf(value: IRemoteDataDefinition): { reason: string; cause: unknown } {
  try {
    toRuntimeDataDefinition(value)
  } catch (error) {
    expect((error as { code?: string }).code).toBe('DESCRIPTOR_INVALID')
    return (error as { cause: { reason: string; cause: unknown } }).cause
  }
  throw new Error('expected a throw')
}

describe('remote data definitions', () => {
  it('assembles definitions from a snapshot in lock order', () => {
    const snapshot = {
      lock: {
        format: 1,
        project: 'p',
        tag: 't',
        blueprints: [],
        definitions: [],
        modules: [],
        data: [hero, order, pop].map((d) => ({ id: d.id, kind: d.kind, revision: HASH }))
      },
      blueprints: [],
      descriptors: [pop, order, hero]
    } as unknown as IPartSnapshot
    const list = remoteDataDefinitionsOf(snapshot)
    expect(list.map((item) => item.id)).toEqual([hero.id, order.id, pop.id])
    expect(list[0]!.descriptor).toBe(hero)
  })

  it('converts fragments, models and presets', async () => {
    const fragment = toRuntimeDataDefinition(data(hero))
    expect(await fragment.argsSchema!['~standard'].validate({ title: 'x' })).toEqual({
      value: { title: 'x' }
    })
    expect((await fragment.argsSchema!['~standard'].validate({ title: 1 })).issues).toBeDefined()
    const model = toRuntimeDataDefinition(data(order))
    expect(toCatalogSchema(model.schema!)).toBe(order.model!.schema)
    expect(toRuntimeDataDefinition(data(pop))).toEqual({ descriptor: pop })
  })

  it('reports each rejection reason', () => {
    expect(reasonOf(data(hero, { kind: 'model' })).reason).toBe('kind')
    expect(reasonOf(data(hero, { id: 't-acme.other@1' })).reason).toBe('id')
    expect(reasonOf(data(hero, { revision: 'x' })).reason).toBe('revision')
    const local = { ...hero, id: 'hero@1' }
    expect(reasonOf(data(local)).reason).toBe('scope')
    const external = {
      ...order,
      model: { schema: { type: 'object', properties: { a: { $ref: 'https://x' } } }, key: ['a'] }
    } as IDescriptor
    expect(reasonOf(data(external)).reason).toBe('externalRef')
    const broken = { kind: 'motion-preset', id: 't-acme.pop@1' } as IDescriptor
    const cause = reasonOf(data(broken))
    expect(cause.reason).toBe('descriptor')
    expect((cause.cause as { code?: string }).code).toBe('DESCRIPTOR_INVALID')
  })

  it('checks scoped material ids', () => {
    for (const id of ['t-acme.hero@1', 'w-sales.x@2', 'p-shop.y@1'])
      expect(isScopedMaterialId(id)).toBe(true)
    for (const id of [
      'hero@1',
      'x-acme.hero@1',
      'b-sales.x@2',
      't-.hero@1',
      't-1acme.hero@1',
      't-acme.Hero@1'
    ])
      expect(isScopedMaterialId(id)).toBe(false)
  })
})
