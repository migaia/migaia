import { describe, expect, it } from 'vitest'
import {
  assertNoTransform,
  JsonStandardSchema,
  toCatalogSchema,
  validateArgs
} from '../src/index.ts'
import {
  Commands,
  RequirementKind,
  type ICommandDefinition,
  type ICommandName
} from '../src/commands/index.ts'
import { commandExamples, H, K } from './fixtures/command-examples.ts'

/** Every command definition with its name. */
const all = Object.entries(Commands) as [ICommandName, ICommandDefinition][]
/** True when the command's input schema accepts the value. */
const ok = (name: ICommandName, value: unknown) =>
  (Commands[name].input['~standard'].validate(value) as { issues?: unknown }).issues === undefined
/** Input JSON Schema of a command. */
const schemaOf = (name: ICommandName) =>
  toCatalogSchema(Commands[name].input) as Record<string, unknown>
/** Branches of an input schema: its oneOf alternatives, or itself. */
const branches = (schema: Record<string, unknown>) =>
  (Array.isArray(schema.oneOf) ? schema.oneOf : [schema]) as Record<string, unknown>[]

/** Commands whose input carries expectedVersion. */
const VERSIONED = [
  'blueprint.create',
  'blueprint.patch',
  'draft.save',
  'draft.resolve',
  'draft.pin',
  'draft.checkpoint',
  'draft.restore',
  'material.saveDraft',
  'material.revise',
  'material.activate',
  'material.deprecate',
  'material.restore',
  'asset.replace',
  'auth.updateProfile',
  'org.updateProject',
  'asset.describe'
]

describe('JsonStandardSchema', () => {
  it('validates with checkJsonValue and serializes to the same schema', async () => {
    const literal = { type: 'object', properties: { a: { type: 'string' } } }
    const schema = new JsonStandardSchema(literal)
    const value = { a: 'x' }
    expect((schema['~standard'].validate(value) as { value: unknown }).value).toBe(value)
    expect(
      (schema['~standard'].validate({ a: { b: 1 } }) as unknown as { issues: { path: string[] }[] })
        .issues[0]!.path
    ).toEqual(['a'])
    expect(toCatalogSchema(schema)).toBe(literal)
    expect(() => assertNoTransform(schema)).not.toThrow()
    await expect(validateArgs(schema, { a: 1 })).rejects.toMatchObject({ code: 'ARGS_INVALID' })
  })
})

describe('command input shapes', () => {
  it('uses closed object inputs with the common fields', () => {
    for (const [name, definition] of all) {
      const schema = schemaOf(name)
      expect(schema.type).toBe('object')
      for (const branch of branches(schema)) {
        expect(branch.type).toBe('object')
        expect(branch.additionalProperties).toBe(false)
        const required = (branch.required ?? []) as string[]
        const properties = Object.keys(branch.properties as object)
        if (definition.kind === 'write' && definition.idempotency === 'key')
          expect(required).toContain('idempotencyKey')
        else expect(properties).not.toContain('idempotencyKey')
        if (definition.level === 'project') expect(required).toContain('project')
        if (VERSIONED.includes(name)) expect(required).toContain('expectedVersion')
        else expect(properties).not.toContain('expectedVersion')
      }
      expect(Object.values(RequirementKind)).toContain(definition.requires.kind)
    }
  })

  it('rejects server-written origin fields on every command', () => {
    for (const [name] of all) {
      expect(ok(name, commandExamples[name])).toBe(true)
      for (const field of ['provenance', 'author', 'authorKind', 'createdAt'])
        expect(ok(name, { ...commandExamples[name], [field]: 'x' })).toBe(false)
    }
  })

  it('keeps draft.save to artifacts and filters audit by source', () => {
    const base = { project: 'p1', idempotencyKey: K, expectedVersion: 1 }
    expect(ok('draft.save', { ...base, artifacts: [], provenance: { authorKind: 'agent' } })).toBe(
      false
    )
    expect(
      ok('draft.save', {
        ...base,
        project: 'p1',
        provenance: { authorKind: 'agent' },
        artifacts: []
      })
    ).toBe(false)
    expect(
      ok('draft.save', {
        ...base,
        artifacts: [
          {
            kind: 'blueprint',
            id: 'home',
            base: H,
            patch: [{ op: 'add', path: '/x', value: { authorKind: 'human' } }]
          }
        ]
      })
    ).toBe(true)
    expect(ok('audit.list', { source: 'agent' })).toBe(true)
    expect(ok('audit.list', { authorKind: 'agent' })).toBe(false)
  })
})
