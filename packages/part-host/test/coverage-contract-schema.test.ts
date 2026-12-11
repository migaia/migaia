import { afterEach, describe, expect, it } from 'vitest'
import {
  buildUnitContractSchema,
  generatePageJsonSchema,
  propSpecToJsonSchema
} from '../src/contract-schema.ts'
import { buildGraph } from '../src/graph.ts'
import { scanProject, type IProject } from '../src/scan.ts'
import { cleanupFlowProjects, flowProject } from './helpers/flow-fixture.ts'

afterEach(cleanupFlowProjects)

/** Model module with one field of every model field type. */
const PROFILE_MODEL = `import { defineModel } from '@migaia/part-host'
export default defineModel({
  fields: {
    age: { type: 'number', min: 0, max: 130, required: true },
    count: { type: 'number' },
    active: { type: 'boolean' },
    tags: { type: 'array' },
    meta: { type: 'object' },
    role: { type: 'enum', options: ['admin', 'user'] },
    name: { type: 'string', min: 1, max: 40, pattern: '^[a-z]+$', required: true },
    note: { type: 'string' }
  }
})
`

/** Scans a project with a model, a part with event payloads, an effect, a resource and a store. */
async function schemaProject(): Promise<IProject> {
  /** Project root. */
  const root = flowProject({
    'models/profile.ts': PROFILE_MODEL,
    'parts/card/index.tsx': `import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'Card', props: { title: 'string', size: { type: 'enum', options: ['s', 'l'] } }, events: ['pick', 'save', 'close', 'change'], eventPayloads: { pick: { type: 'arrayOf', item: 'number' }, save: 'profile', change: 'string' } })\nexport function Card() { return null }\n`,
    'stores/prefs.ts': `import { defineStore } from '@migaia/part-host'\nexport default defineStore({ initial: 'initial' })\nexport const initial = { theme: 'light' }\n`,
    'effects/save.ts': `import { defineEffect } from '@migaia/part-host'\nexport default defineEffect({ run: 'run', reads: ['prefs'], writes: ['prefs'], input: 'profile', result: 'profile' })\nexport async function run() {}\n`,
    'effects/plain.ts': `import { defineEffect } from '@migaia/part-host'\nexport default defineEffect({ run: 'run', reads: [], writes: [] })\nexport async function run() {}\n`,
    'resources/people.ts': `import { defineResource } from '@migaia/part-host'\nexport default defineResource({ operations: { list: 'list', save: 'save' }, reads: ['list'], io: { save: { input: 'profile', output: 'profile', errors: ['LOCKED'] } } })\nexport async function list() { return [] }\nexport async function save() { return {} }\n`
  })
  return scanProject(root)
}

describe('propSpecToJsonSchema', () => {
  it('maps every prop spec form to JSON Schema', async () => {
    /** Project providing the `profile` model. */
    const project = await schemaProject()
    expect(propSpecToJsonSchema(project, 'number')).toEqual({ type: 'number' })
    expect(propSpecToJsonSchema(project, 'array')).toEqual({ type: 'array' })
    expect(propSpecToJsonSchema(project, 'columns')).toEqual({
      type: 'array',
      items: { type: 'object' }
    })
    expect(propSpecToJsonSchema(project, 'resource')).toEqual({ type: 'object' })
    expect(propSpecToJsonSchema(project, 'object')).toEqual({ type: 'object' })
    expect(propSpecToJsonSchema(project, 'any')).toEqual({})
    expect(propSpecToJsonSchema(project, { type: 'enum', options: ['a'] })).toEqual({
      type: 'string',
      enum: ['a']
    })
    expect(propSpecToJsonSchema(project, { type: 'string', options: ['x', 'y'] })).toEqual({
      type: 'string',
      enum: ['x', 'y']
    })
    expect(propSpecToJsonSchema(project, { type: 'boolean' })).toEqual({ type: 'boolean' })
    expect(propSpecToJsonSchema(project, { type: 'arrayOf', item: 'string' })).toEqual({
      type: 'array',
      items: { type: 'string' }
    })
    expect(
      propSpecToJsonSchema(project, { type: 'shape', fields: { a: 'number', b: 'any' } })
    ).toEqual({ type: 'object', properties: { a: { type: 'number' }, b: {} } })
    expect(propSpecToJsonSchema(project, { type: 'model', model: 'missing' })).toEqual({
      $comment: 'model:missing'
    })
    expect(propSpecToJsonSchema(project, { type: 'model', model: 'profile' })).toEqual({
      type: 'object',
      title: 'profile',
      properties: {
        age: { type: 'number', minimum: 0, maximum: 130 },
        count: { type: 'number' },
        active: { type: 'boolean' },
        tags: { type: 'array' },
        meta: { type: 'object' },
        role: { type: 'string', enum: ['admin', 'user'] },
        name: { type: 'string', minLength: 1, maxLength: 40, pattern: '^[a-z]+$' },
        note: { type: 'string' }
      },
      required: ['age', 'name']
    })
  })
})

describe('buildUnitContractSchema', () => {
  it('describes part props and event payloads', async () => {
    /** Scanned project. */
    const project = await schemaProject()
    /** Part contract. */
    const contract = buildUnitContractSchema(project, buildGraph(project), 'part:card')
    expect(contract.kind).toBe('part')
    expect(contract.io).toMatchObject({
      props: {
        type: 'object',
        properties: { title: { type: 'string' }, size: { type: 'string', enum: ['s', 'l'] } }
      },
      events: {
        pick: { type: 'array', items: { type: 'number' } },
        save: { type: 'object', title: 'profile' },
        close: {},
        // A primitive type name is a value type, not a model id.
        change: { type: 'string' }
      }
    })
  })

  it('describes effect inputs, results and touched units', async () => {
    /** Scanned project. */
    const project = await schemaProject()
    /** Project graph. */
    const graph = buildGraph(project)
    expect(buildUnitContractSchema(project, graph, 'effect:save').io).toMatchObject({
      input: { title: 'profile' },
      result: { title: 'profile' },
      reads: ['store:prefs'],
      writes: ['store:prefs'],
      resources: [],
      raises: []
    })
    expect(buildUnitContractSchema(project, graph, 'effect:plain').io).toMatchObject({
      input: {},
      result: {}
    })
  })

  it('describes resource operations, models, and other units by config', async () => {
    /** Scanned project. */
    const project = await schemaProject()
    /** Project graph. */
    const graph = buildGraph(project)
    expect(buildUnitContractSchema(project, graph, 'resource:people').io).toEqual({
      operations: {
        list: { opKind: 'read', input: {}, output: {}, errors: [] },
        save: {
          opKind: 'write',
          input: expect.objectContaining({ title: 'profile' }),
          output: expect.objectContaining({ title: 'profile' }),
          errors: ['LOCKED']
        }
      }
    })
    /** Model contract. */
    const model = buildUnitContractSchema(project, graph, 'model:profile')
    expect(model.kind).toBe('model')
    expect((model.io as { schema: { required: string[] } }).schema.required).toEqual([
      'age',
      'name'
    ])
    /** Store contract (no declared I/O). */
    const store = buildUnitContractSchema(project, graph, 'store:prefs')
    expect(store).toMatchObject({ kind: 'store', address: 'store:prefs' })
    expect(store).not.toHaveProperty('io')
    // A page address names no unit, so only the address facts come back.
    /** Page contract. */
    const page = buildUnitContractSchema(project, graph, 'page:home')
    expect(page).toMatchObject({ address: 'page:home', kind: 'page' })
    expect(page).not.toHaveProperty('$schema')
  })
})

describe('generatePageJsonSchema', () => {
  it('falls back to plain strings when the project declares no ids of a kind', async () => {
    /** Project with only the base box part. */
    const project = await scanProject(flowProject({}))
    /** Page schema. */
    const schema = generatePageJsonSchema(project) as {
      properties: Record<string, unknown>
      $defs: {
        Binding: { oneOf: { properties: Record<string, unknown> }[] }
        PageNode: { properties: Record<string, { properties?: Record<string, unknown> }> }
      }
    }
    expect(schema.properties.layout).toEqual({ type: 'string' })
    expect(schema.properties.onMount).toEqual({ type: 'string' })
    expect(schema.$defs.Binding.oneOf[0].properties.store).toEqual({ type: 'string' })
    expect(schema.$defs.Binding.oneOf[1].properties.derive).toEqual({ type: 'string' })
    expect(schema.$defs.Binding.oneOf[3].properties.context).toEqual({ type: 'string' })
    expect(schema.$defs.PageNode.properties.form.properties?.model).toEqual({ type: 'string' })
    expect(schema.$defs.PageNode.properties.part).toEqual({ type: 'string', enum: ['', 'box'] })
  })

  it('lists effect ids for onMount when effects exist', async () => {
    /** Project with effects and a model. */
    const project = await schemaProject()
    /** Page schema. */
    const schema = generatePageJsonSchema(project) as {
      properties: { onMount: { type: string; enum: string[] } }
    }
    expect(schema.properties.onMount.type).toBe('string')
    expect([...schema.properties.onMount.enum].sort()).toEqual(['plain', 'save'])
  })
})
