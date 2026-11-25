import { describe, expect, it } from 'vitest'
import { checkJsonValue, commandDescriptors, toCatalogSchema } from '../src/index.ts'
import { commandCatalog, commandRoutes, Commands } from '../src/commands/index.ts'

describe('commands.list', () => {
  it('declares the callable command list on every exit', () => {
    const definition = Commands['commands.list']
    expect(definition).toMatchObject({
      kind: 'read',
      level: 'service',
      everyLevel: true,
      requires: { kind: 'authenticated' },
      agent: true,
      idempotency: 'key'
    })
    expect(commandRoutes(definition)).toEqual([
      'POST /cmd/commands.list',
      'POST /t/:tenant/cmd/commands.list',
      'POST /t/:tenant/w/:workspace/cmd/commands.list'
    ])
    const validate = (value: unknown) =>
      (definition.input['~standard'].validate(value) as { issues?: unknown }).issues === undefined
    expect(validate({})).toBe(true)
    expect(validate({ scope: { workspace: 'shop' } })).toBe(true)
    for (const bad of [{ limit: 1 }, { cursor: 'x' }, { other: 1 }])
      expect(validate(bad)).toBe(false)
    const output = toCatalogSchema(definition.output)
    expect(checkJsonValue(output, { commands: [commandCatalog()[0]] })).toBeUndefined()
    expect(checkJsonValue(output, { commands: ['auth.me'] })).toBeDefined()
    expect(checkJsonValue(output, {})).toBeDefined()
    const generated = commandDescriptors(commandCatalog(), { transport: 't' }).resources.find(
      (d) => d.id === 'cmd.commands.list@1'
    )
    expect((generated?.meta?.['part.command'] as { tags: string[] } | undefined)?.tags).toEqual([
      'commands.list'
    ])
  })
})
