/** Asset commands; assets have project scope only, uploads are not commands. */
import { defineCommand } from './schema.ts'
import { ASSET, ASSET_USAGE, BOOL, HASH, int, NOTE, obj, str, TEXT } from './shapes.ts'

/** Project read requirement. */
const READ = { kind: 'project', access: 'read' } as const
/** Project write requirement. */
const WRITE = { kind: 'project', access: 'write' } as const

/** Asset commands in table order. */
export const assetCommands = {
  'asset.list': defineCommand({
    name: 'asset.list',
    kind: 'read',
    level: 'project',
    title: 'Assets',
    description: 'Lists project assets, filtered by MIME prefix or text.',
    input: obj({ type: str(100), query: str(120) }),
    output: ASSET,
    requires: READ,
    agent: true,
    paged: true
  }),
  'asset.get': defineCommand({
    name: 'asset.get',
    kind: 'read',
    level: 'project',
    title: 'Asset',
    description: 'Returns an asset and its asset reference.',
    input: obj({ id: HASH }, ['id']),
    output: obj({ asset: ASSET, ref: TEXT }, ['asset', 'ref']),
    requires: READ,
    agent: true
  }),
  'asset.describe': defineCommand({
    name: 'asset.describe',
    kind: 'write',
    level: 'project',
    title: 'Describe asset',
    description: 'Changes the name or note of an asset.',
    input: obj({ id: HASH, name: str(200, 1), note: str(8000) }, ['id']),
    output: obj({ asset: ASSET }, ['asset']),
    requires: WRITE,
    agent: false,
    versioned: true,
    invalidates: ['asset.list', 'asset.get']
  }),
  'asset.replace': defineCommand({
    name: 'asset.replace',
    kind: 'write',
    level: 'project',
    title: 'Replace asset',
    description:
      'Replaces every draft reference of one asset with another and leaves a checkpoint.',
    input: obj({ from: HASH, to: HASH, note: NOTE }, ['from', 'to', 'note']),
    output: obj(
      {
        draftVersion: int(0),
        checkpoint: TEXT,
        changed: {
          type: 'array',
          items: obj({ blueprint: TEXT, address: TEXT, pointer: TEXT }, [
            'blueprint',
            'address',
            'pointer'
          ])
        }
      },
      ['draftVersion', 'changed']
    ),
    requires: WRITE,
    agent: false,
    versioned: true,
    invalidates: ['blueprint.list', 'blueprint.get', 'draft.get', 'draft.history', 'asset.usages']
  }),
  'asset.usages': defineCommand({
    name: 'asset.usages',
    kind: 'read',
    level: 'project',
    title: 'Asset usages',
    description: 'Lists draft and environment references of an asset.',
    input: obj({ id: HASH }, ['id']),
    output: ASSET_USAGE,
    requires: READ,
    agent: true,
    paged: true
  }),
  'asset.delete': defineCommand({
    name: 'asset.delete',
    kind: 'write',
    level: 'project',
    title: 'Delete asset',
    description:
      'Deletes an asset; while referenced it needs force, and retained snapshots keep the bytes.',
    input: obj({ id: HASH, force: BOOL }, ['id']),
    output: obj({ deleted: BOOL, usages: int(0), retained: BOOL }, [
      'deleted',
      'usages',
      'retained'
    ]),
    requires: WRITE,
    agent: false,
    invalidates: ['asset.list', 'asset.get', 'asset.usages']
  })
} as const
