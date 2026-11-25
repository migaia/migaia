import {
  createRuleEngine,
  parseBlueprint,
  type IDescriptor,
  type IIssue,
  type IPartNode
} from '../../src/index.ts'
import { builtinRules } from '../../src/doctor/index.ts'
import { createTestCatalog } from './catalog.ts'

/** Command meta of a generated write effect that needs a version. */
const versionedMeta = {
  name: 'org.updateProject',
  kind: 'write',
  transport: 'part.commands',
  idempotency: 'key',
  version: { field: 'expectedVersion' },
  scope: ['project'],
  tags: [],
  invalidates: ['org.listProjects']
}

/** Catalog descriptors used by the metadata rule tests. */
export const metadataDescriptors: readonly IDescriptor[] = [
  {
    kind: 'part',
    id: 'box@1',
    events: {
      more: { kind: 'component' },
      submit: { kind: 'component' },
      upload: { kind: 'component', files: true },
      bad: { kind: 'component', files: true, detail: { type: 'object' } },
      pick: { kind: 'component' }
    }
  },
  { kind: 'part', id: 'list@1' },
  { kind: 'effect', id: 'eff@1' },
  {
    kind: 'effect',
    id: 'save@1',
    args: {
      type: 'object',
      properties: { id: { type: 'string' }, n: { type: 'number' } },
      required: ['id']
    }
  },
  { kind: 'effect', id: 'part.set-state@1' },
  { kind: 'effect', id: 'part.confirm@1' },
  { kind: 'effect', id: 'router.navigate@1' },
  {
    kind: 'effect',
    id: 'cmd.org.updateProject@1',
    args: {
      type: 'object',
      properties: { title: { type: 'string' }, description: { type: 'string' } }
    },
    meta: { 'part.command': versionedMeta }
  },
  {
    kind: 'effect',
    id: 'cmd.org.issueToken@1',
    args: { type: 'object', properties: { label: { type: 'string' } } },
    meta: {
      'part.command': {
        ...versionedMeta,
        name: 'org.issueToken',
        idempotency: 'none',
        version: undefined,
        scope: [],
        invalidates: [],
        secret: ['token']
      }
    }
  },
  {
    kind: 'effect',
    id: 'cmd.bad-meta@1',
    meta: { 'part.command': { name: 1 } }
  },
  {
    kind: 'resource',
    id: 'cmd.material.list@1',
    meta: {
      'part.command': {
        name: 'material.list',
        kind: 'read',
        transport: 'part.commands',
        idempotency: 'key',
        paging: { cursor: 'cursor', next: 'next' },
        scope: [],
        tags: ['material.list']
      }
    }
  },
  { kind: 'resource', id: 'cmd.org.listProjects@1' },
  { kind: 'derive', id: 'can-edit@1' },
  { kind: 'derive', id: 'a@1' },
  { kind: 'derive', id: 'x@1' },
  { kind: 'derive', id: 'wb.invite-view@1' },
  { kind: 'derive', id: 'remote-count@1', async: true },
  { kind: 'derive', id: 'nonce@1', async: true, cache: false },
  // A catalog entry that bypassed descriptor validation: `async` is not a boolean.
  { kind: 'derive', id: 'bad-async@1', async: 'yes' } as never
]

/** Engine over the built-in rules and the metadata catalog. */
export const metadataEngine = createRuleEngine({
  rules: builtinRules,
  catalog: createTestCatalog(metadataDescriptors)
})

/** Runs the resolved phase on a root node and returns `rule path` strings. */
export function issuesOf(root: IPartNode, extra: Record<string, unknown> = {}): string[] {
  return metadataEngine
    .run('resolved', parseBlueprint({ id: 'bp', version: 1, root, ...extra }))
    .map((issue: IIssue) => `${issue.rule} ${issue.path}`)
}

/** Rule ids reported for a root node. */
export function rulesOf(root: IPartNode, extra: Record<string, unknown> = {}): string[] {
  return issuesOf(root, extra).map((line) => line.split(' ')[0] as string)
}
