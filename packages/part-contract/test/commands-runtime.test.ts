import { describe, expect, it } from 'vitest'
import {
  checkJsonValue,
  toCatalogSchema,
  type IRemoteDataDefinition,
  type IRemoteModuleRef
} from '../src/index.ts'
import { Commands, type ICommandOutput } from '../src/commands/index.ts'

/** A valid module reference and data definition. */
const module = {
  name: 'a.ts',
  id: 'i',
  url: 'u',
  integrity: 'sha384-x',
  exports: [{ id: 'e@1', kind: 'effect' }]
}
const data = {
  kind: 'fragment',
  id: 't-acme.hero@1',
  revision: `sha256-${'A'.repeat(43)}`,
  descriptor: { kind: 'fragment', id: 't-acme.hero@1' }
}

describe('draft.runtime', () => {
  it('reads the draft runtime content', () => {
    const definition = Commands['draft.runtime']
    expect(definition).toMatchObject({
      level: 'project',
      kind: 'read',
      agent: true,
      requires: { kind: 'project', access: 'read' }
    })
    expect(
      (definition.input['~standard'].validate({ project: 'p1' }) as { issues?: unknown }).issues
    ).toBeUndefined()
    expect(
      (definition.input['~standard'].validate({ project: 'p1', x: 1 }) as { issues?: unknown })
        .issues
    ).toBeDefined()
    const output = toCatalogSchema(definition.output)
    expect(checkJsonValue(output, { modules: [module], data: [data] })).toBeUndefined()
    expect(checkJsonValue(output, { modules: [], data: [] })).toBeUndefined()
    expect(
      checkJsonValue(output, { modules: [{ ...module, integrity: undefined }], data: [] })
    ).toBeDefined()
    expect(
      checkJsonValue(output, { modules: [], data: [{ ...data, descriptor: undefined }] })
    ).toBeDefined()
    const typed: ICommandOutput<'draft.runtime'> = { modules: [], data: [] }
    const one: IRemoteDataDefinition | undefined = typed.data[0]
    const ref: IRemoteModuleRef | undefined = typed.modules[0]
    expect([one, ref]).toEqual([undefined, undefined])
  })
})
