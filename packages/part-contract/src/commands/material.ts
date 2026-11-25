/** Material commands; scope checks follow each material's scope. */
import { MaterialCategory } from '../editor-hints.ts'
import { defineCommand } from './schema.ts'
import {
  DESCRIPTOR,
  DESCRIPTOR_ID,
  HASH,
  HISTORY_ENTRY,
  HISTORY_FILTER,
  ID,
  int,
  MATERIAL_GRAPH,
  MATERIAL_REVISION,
  MATERIAL_SUMMARY,
  MATERIAL_USAGE,
  MODULE_INPUT,
  NOTE,
  obj,
  oneOfValues,
  OPENAPI_IMPORT,
  SCOPE_REF,
  str,
  TEXT,
  values
} from './shapes.ts'

/** Material read requirement. */
const READ = { kind: 'material', access: 'read' } as const
/** Material write requirement. */
const WRITE = { kind: 'material', access: 'write' } as const
/** Material admin requirement. */
const ADMIN = { kind: 'material', access: 'admin' } as const
/** Read commands a revision change invalidates. */
const REVISION_READS = [
  'material.list',
  'material.get',
  'material.history',
  'material.graph'
] as const
/** `{ revision }` output. */
const REVISION_OUT = obj({ revision: MATERIAL_REVISION }, ['revision'])
/** `{ material }` output. */
const MATERIAL_OUT = obj({ material: MATERIAL_SUMMARY }, ['material'])

/** Material commands in table order. */
export const materialCommands = {
  'material.list': defineCommand({
    name: 'material.list',
    kind: 'read',
    level: 'workspace',
    title: 'Materials',
    description:
      'Lists materials visible from the workspace or a project, filtered by category, kind, status or text.',
    input: obj({
      project: ID,
      category: oneOfValues(MaterialCategory),
      kind: str(100),
      status: values(['active', 'deprecated']),
      query: str(120)
    }),
    output: MATERIAL_SUMMARY,
    requires: READ,
    agent: true,
    paged: true
  }),
  'material.get': defineCommand({
    name: 'material.get',
    kind: 'read',
    level: 'workspace',
    title: 'Material',
    description: 'Returns a material, one revision (default the active one) and the working copy.',
    input: obj({ id: DESCRIPTOR_ID, revision: HASH, project: ID }, ['id']),
    output: obj(
      {
        material: MATERIAL_SUMMARY,
        revision: MATERIAL_REVISION,
        workingCopy: obj(
          {
            descriptor: DESCRIPTOR,
            module: obj({ name: TEXT, source: TEXT }, ['name', 'source']),
            version: int(0)
          },
          ['descriptor', 'version']
        )
      },
      ['material', 'revision']
    ),
    requires: READ,
    agent: true
  }),
  'material.history': defineCommand({
    name: 'material.history',
    kind: 'read',
    level: 'workspace',
    title: 'Material history',
    description: 'Lists the revision timeline of a material.',
    input: obj({ id: DESCRIPTOR_ID, filter: HISTORY_FILTER }, ['id']),
    output: HISTORY_ENTRY,
    requires: READ,
    agent: true,
    paged: true
  }),
  'material.usages': defineCommand({
    name: 'material.usages',
    kind: 'read',
    level: 'workspace',
    title: 'Material usages',
    description: 'Lists where a material is referenced.',
    input: obj({ id: DESCRIPTOR_ID, project: ID }, ['id']),
    output: MATERIAL_USAGE,
    requires: READ,
    agent: true,
    paged: true
  }),
  'material.graph': defineCommand({
    name: 'material.graph',
    kind: 'read',
    level: 'workspace',
    title: 'Material graph',
    description: 'Returns the dependency graph around a material, bounded by depth and node count.',
    input: obj({ root: DESCRIPTOR_ID, depth: int(1, 8), project: ID, maxNodes: int(1, 2000) }),
    output: obj({ graph: MATERIAL_GRAPH }, ['graph']),
    requires: READ,
    agent: true
  }),
  'material.create': defineCommand({
    name: 'material.create',
    kind: 'write',
    level: 'workspace',
    title: 'Create material',
    description:
      'Creates a material from a descriptor (with optional module) or from an inline OpenAPI document.',
    input: {
      oneOf: [
        obj({ scope: SCOPE_REF, note: NOTE, descriptor: DESCRIPTOR, module: MODULE_INPUT }, [
          'scope',
          'note',
          'descriptor'
        ]),
        obj({ scope: SCOPE_REF, note: NOTE, openapi: OPENAPI_IMPORT }, ['scope', 'note', 'openapi'])
      ]
    },
    output: obj({ material: MATERIAL_SUMMARY, revision: MATERIAL_REVISION }, [
      'material',
      'revision'
    ]),
    requires: WRITE,
    agent: true,
    invalidates: ['material.list', 'material.graph']
  }),
  'material.saveDraft': defineCommand({
    name: 'material.saveDraft',
    kind: 'write',
    level: 'workspace',
    title: 'Save material working copy',
    description: 'Saves the working copy of a material without creating a revision.',
    input: obj({ id: DESCRIPTOR_ID, descriptor: DESCRIPTOR, module: MODULE_INPUT }, [
      'id',
      'descriptor'
    ]),
    output: obj({ version: int(0) }, ['version']),
    requires: WRITE,
    agent: true,
    versioned: true,
    invalidates: ['material.get']
  }),
  'material.revise': defineCommand({
    name: 'material.revise',
    kind: 'write',
    level: 'workspace',
    title: 'Revise material',
    description:
      'Creates a revision from the given content or the working copy; agents create draft revisions.',
    input: obj({ id: DESCRIPTOR_ID, descriptor: DESCRIPTOR, module: MODULE_INPUT, note: NOTE }, [
      'id',
      'note'
    ]),
    output: REVISION_OUT,
    requires: WRITE,
    agent: true,
    versioned: true,
    invalidates: REVISION_READS
  }),
  'material.activate': defineCommand({
    name: 'material.activate',
    kind: 'write',
    level: 'workspace',
    title: 'Activate revision',
    description: 'Makes a revision the active one.',
    input: obj({ id: DESCRIPTOR_ID, revision: HASH, note: NOTE }, ['id', 'revision', 'note']),
    output: MATERIAL_OUT,
    requires: ADMIN,
    agent: false,
    versioned: true,
    invalidates: REVISION_READS
  }),
  'material.deprecate': defineCommand({
    name: 'material.deprecate',
    kind: 'write',
    level: 'workspace',
    title: 'Deprecate material',
    description: 'Marks the material deprecated, optionally naming its replacement.',
    input: obj({ id: DESCRIPTOR_ID, replacedBy: DESCRIPTOR_ID, note: NOTE }, ['id', 'note']),
    output: REVISION_OUT,
    requires: ADMIN,
    agent: false,
    versioned: true,
    invalidates: REVISION_READS
  }),
  'material.restore': defineCommand({
    name: 'material.restore',
    kind: 'write',
    level: 'workspace',
    title: 'Restore revision',
    description: 'Restores an earlier revision into the working copy, keeping a backup.',
    input: obj({ id: DESCRIPTOR_ID, revision: HASH, note: NOTE }, ['id', 'revision', 'note']),
    output: obj({ backup: TEXT, restore: TEXT, version: int(0) }, ['restore', 'version']),
    requires: WRITE,
    agent: true,
    versioned: true,
    invalidates: ['material.get', 'material.history']
  }),
  'material.proposeNative': defineCommand({
    name: 'material.proposeNative',
    kind: 'write',
    level: 'workspace',
    title: 'Propose native material',
    description:
      'Returns source files for a native part, event source, modifier or renderer; nothing is stored.',
    input: obj(
      {
        kind: values(['part', 'event-source', 'modifier', 'renderer']),
        id: DESCRIPTOR_ID,
        descriptor: DESCRIPTOR,
        note: NOTE
      },
      ['kind', 'id', 'descriptor', 'note']
    ),
    output: obj(
      { files: { type: 'array', items: obj({ path: TEXT, text: TEXT }, ['path', 'text']) } },
      ['files']
    ),
    requires: WRITE,
    agent: false,
    // Only returns files to commit; the server stores nothing.
    invalidates: []
  })
} as const
