/** Blueprint commands of the project draft. */
import { defineCommand } from './schema.ts'
import {
  arr,
  BLUEPRINT,
  EMPTY,
  HASH,
  InputLimit,
  int,
  ISSUES,
  obj,
  PATCH_OP,
  str,
  TEXT,
  VERSION_REF
} from './shapes.ts'

/** Project read requirement. */
const READ = { kind: 'project', access: 'read' } as const
/** Project write requirement. */
const WRITE = { kind: 'project', access: 'write' } as const
/** Read commands a blueprint change invalidates. */
const BLUEPRINT_READS = [
  'blueprint.list',
  'blueprint.get',
  'blueprint.check',
  'draft.get',
  'draft.runtime'
] as const

/** Blueprint commands in table order. */
export const blueprintCommands = {
  'blueprint.list': defineCommand({
    name: 'blueprint.list',
    kind: 'read',
    level: 'project',
    title: 'Blueprints',
    description: 'Lists the draft blueprints with their hashes.',
    input: EMPTY,
    output: obj({ id: TEXT, version: int(), title: TEXT, hash: TEXT }, ['id', 'version', 'hash']),
    requires: READ,
    agent: true,
    paged: true
  }),
  'blueprint.get': defineCommand({
    name: 'blueprint.get',
    kind: 'read',
    level: 'project',
    title: 'Blueprint',
    description: 'Returns a draft blueprint, or the blueprint at a version reference.',
    input: obj({ id: str(200, 1), ref: VERSION_REF }, ['id']),
    output: obj({ blueprint: BLUEPRINT, hash: TEXT }, ['blueprint', 'hash']),
    requires: READ,
    agent: true
  }),
  'blueprint.create': defineCommand({
    name: 'blueprint.create',
    kind: 'write',
    level: 'project',
    title: 'Create blueprint',
    description: 'Adds a blueprint to the draft, optionally as a copy of another.',
    input: obj({ blueprint: BLUEPRINT, copyOf: str(200, 1) }, ['blueprint']),
    output: obj({ draftVersion: int(0), hash: TEXT }, ['draftVersion', 'hash']),
    requires: WRITE,
    agent: true,
    versioned: true,
    invalidates: BLUEPRINT_READS
  }),
  'blueprint.patch': defineCommand({
    name: 'blueprint.patch',
    kind: 'write',
    level: 'project',
    title: 'Patch blueprint',
    description:
      'Applies JSON Patch operations to a draft blueprint at a base hash and returns its issues.',
    input: obj({ id: str(200, 1), base: HASH, ops: arr(PATCH_OP, InputLimit.bulk) }, [
      'id',
      'base',
      'ops'
    ]),
    output: obj({ draftVersion: int(0), hash: TEXT, issues: ISSUES }, [
      'draftVersion',
      'hash',
      'issues'
    ]),
    requires: WRITE,
    agent: true,
    versioned: true,
    invalidates: BLUEPRINT_READS
  }),
  'blueprint.check': defineCommand({
    name: 'blueprint.check',
    kind: 'read',
    level: 'project',
    title: 'Check blueprint',
    description: 'Runs the rules on a draft blueprint by id or on a given blueprint (exactly one).',
    input: {
      oneOf: [obj({ id: str(200, 1) }, ['id']), obj({ blueprint: BLUEPRINT }, ['blueprint'])]
    },
    output: obj({ issues: ISSUES }, ['issues']),
    requires: READ,
    agent: true
  })
} as const
