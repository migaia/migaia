import { describe, expect, it } from 'vitest'
import { checkJsonValue, toCatalogSchema } from '../src/index.ts'
import { Commands, type IRuleSetting } from '../src/commands/index.ts'

describe('rules.list', () => {
  it('lists rule settings of the workspace', () => {
    const definition = Commands['rules.list']
    expect(definition).toMatchObject({
      level: 'workspace',
      kind: 'read',
      agent: true,
      idempotency: 'key',
      requires: { kind: 'workspace', access: 'read' }
    })
    expect(
      (definition.input['~standard'].validate({}) as { issues?: unknown }).issues
    ).toBeUndefined()
    expect(
      (definition.input['~standard'].validate({ limit: 1 }) as { issues?: unknown }).issues
    ).toBeDefined()
    const output = toCatalogSchema(definition.output)
    const rules: IRuleSetting[] = [
      { id: 'event.declared', category: 'behavior', defaultSeverity: 'error', adjustable: false },
      {
        id: 'x',
        category: 'structure',
        defaultSeverity: 'warning',
        adjustable: true,
        severity: 'off'
      }
    ]
    expect(checkJsonValue(output, { rules })).toBeUndefined()
    expect(
      checkJsonValue(output, { rules: [{ ...rules[0], defaultSeverity: 'off' }] })
    ).toBeDefined()
    expect(checkJsonValue(output, { rules: [{ ...rules[1], severity: 'default' }] })).toBeDefined()
    expect(
      checkJsonValue(output, { rules: [{ id: 'x', category: 'c', defaultSeverity: 'error' }] })
    ).toBeDefined()
  })
})
