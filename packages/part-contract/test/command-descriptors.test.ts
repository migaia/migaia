import { describe, expect, it } from 'vitest'
import {
  commandDescriptorId,
  commandDescriptors,
  validateDescriptor,
  type IDescriptor,
  type IPartNode
} from '../src/index.ts'
import { commandCatalog, Commands } from '../src/commands/index.ts'
import { createRuleEngine, parseBlueprint } from '../src/index.ts'
import { builtinRules } from '../src/doctor/index.ts'
import { createTestCatalog } from './fixtures/catalog.ts'
import { rulesOf } from './fixtures/metadata.ts'

/**
 * The documented invalidation table copied row by row: every write command and the read commands it
 * invalidates.
 */
const INVALIDATES: Readonly<Record<string, readonly string[]>> = {
  'org.bootstrap': [],
  'auth.signup': ['auth.me'],
  'auth.login': ['auth.me'],
  'auth.logout': ['auth.me'],
  'auth.requestPasswordReset': [],
  'auth.resetPassword': ['auth.me'],
  'auth.updateProfile': ['auth.me'],
  'auth.confirmEmailChange': ['auth.me'],
  'auth.setDefaultTenant': ['auth.me'],
  'org.createTenant': ['auth.me'],
  'org.renameTenant': ['auth.me'],
  'auth.requestEmailChange': [],
  'auth.changePassword': ['auth.listSessions'],
  'auth.revokeSession': ['auth.listSessions'],
  'auth.revokeOtherSessions': ['auth.listSessions'],
  'org.acceptInvite': ['auth.me', 'org.members'],
  'org.leaveTenant': ['auth.me', 'org.members'],
  'editor.redeem': [],
  'org.invite': ['org.listInvites'],
  'org.resendInvite': ['org.listInvites'],
  'org.revokeInvite': ['org.listInvites'],
  'org.setMemberRole': ['org.members'],
  'org.removeMember': ['org.members'],
  'org.createPrincipal': ['org.members'],
  'org.issueToken': [],
  'auth.createPersonalToken': ['auth.listPersonalTokens'],
  'auth.revokePersonalToken': ['auth.listPersonalTokens'],
  'org.createWorkspace': ['org.listWorkspaces'],
  'org.updateWorkspace': ['org.listWorkspaces'],
  'org.grant': ['org.members', 'org.listWorkspaces', 'org.listProjects'],
  'org.revoke': ['org.members', 'org.listWorkspaces', 'org.listProjects'],
  'org.setRuleSeverity': ['rules.list', 'blueprint.check'],
  'org.createProject': ['org.listProjects'],
  'org.archiveProject': ['org.listProjects'],
  'org.unarchiveProject': ['org.listProjects'],
  'org.deleteProject': ['org.listProjects'],
  'org.restoreProject': ['org.listProjects'],
  'org.updateProject': ['org.listProjects', 'preview.url'],
  'release.setPublicRead': ['org.listProjects'],
  'editor.launch': [],
  'material.create': ['material.list', 'material.graph'],
  'material.saveDraft': ['material.get'],
  'material.revise': ['material.list', 'material.get', 'material.history', 'material.graph'],
  'material.activate': ['material.list', 'material.get', 'material.history', 'material.graph'],
  'material.deprecate': ['material.list', 'material.get', 'material.history', 'material.graph'],
  'material.restore': ['material.get', 'material.history'],
  'material.proposeNative': [],
  'blueprint.create': [
    'blueprint.list',
    'blueprint.get',
    'blueprint.check',
    'draft.get',
    'draft.runtime'
  ],
  'blueprint.patch': [
    'blueprint.list',
    'blueprint.get',
    'blueprint.check',
    'draft.get',
    'draft.runtime'
  ],
  'draft.save': [
    'blueprint.list',
    'blueprint.get',
    'blueprint.check',
    'draft.get',
    'draft.history',
    'draft.runtime',
    'draft.conflicts',
    'asset.usages',
    'material.usages'
  ],
  'draft.restore': [
    'blueprint.list',
    'blueprint.get',
    'blueprint.check',
    'draft.get',
    'draft.history',
    'draft.runtime',
    'draft.conflicts',
    'asset.usages',
    'material.usages'
  ],
  'draft.resolve': [
    'blueprint.list',
    'blueprint.get',
    'blueprint.check',
    'draft.get',
    'draft.history',
    'draft.runtime',
    'draft.conflicts'
  ],
  'draft.pin': [
    'blueprint.list',
    'blueprint.get',
    'blueprint.check',
    'draft.get',
    'draft.history',
    'draft.runtime',
    'material.usages'
  ],
  'draft.checkpoint': ['draft.get', 'draft.history'],
  'history.annotate': ['draft.history', 'material.history'],
  'release.publish': ['release.history', 'draft.history'],
  'release.promote': ['release.history'],
  'release.rollback': ['release.history'],
  'asset.describe': ['asset.list', 'asset.get'],
  'asset.replace': [
    'blueprint.list',
    'blueprint.get',
    'draft.get',
    'draft.history',
    'asset.usages'
  ],
  'asset.delete': ['asset.list', 'asset.get', 'asset.usages']
}

/** Production catalog and generated descriptors. */
const catalog = commandCatalog()
const generated = commandDescriptors(catalog, { transport: 'part.commands' })
/** Generated descriptor by command name. */
const byName = new Map(
  [...generated.resources, ...generated.effects].map((d) => [
    (d.meta?.['part.command'] as { name: string } | undefined)?.name,
    d
  ])
)
/** Command meta of a generated descriptor. */
const meta = (name: string) => byName.get(name)?.meta?.['part.command'] as Record<string, unknown>

describe('command descriptors', () => {
  it('maps reads to resources and writes to effects in catalog order', () => {
    expect(generated.resources.map((d) => d.id)).toEqual(
      catalog.filter((e) => e.kind === 'read').map((e) => commandDescriptorId(e.name))
    )
    expect(generated.effects.map((d) => d.id)).toEqual(
      catalog.filter((e) => e.kind === 'write').map((e) => commandDescriptorId(e.name))
    )
    expect(generated.skipped).toEqual([])
    for (const descriptor of [...generated.resources, ...generated.effects])
      expect(validateDescriptor(descriptor)).toBe(descriptor)
    expect(meta('auth.me')).toMatchObject({ transport: 'part.commands', tags: ['auth.me'] })
    expect(byName.get('auth.me')?.id).toBe('cmd.auth.me@1')
  })

  it('strips route and runtime fields from args and records them in meta', () => {
    const save = byName.get('draft.save') as IDescriptor
    const properties = Object.keys((save.args?.properties as object) ?? {})
    for (const field of ['idempotencyKey', 'expectedVersion', 'project'])
      expect(properties).not.toContain(field)
    expect(meta('draft.save')).toMatchObject({
      version: { field: 'expectedVersion' },
      idempotency: 'key',
      scope: ['project']
    })
    expect(meta('auth.login')).toMatchObject({ idempotency: 'none' })
    expect(meta('material.list')).toMatchObject({ paging: { cursor: 'cursor', next: 'next' } })
    expect(Object.keys(byName.get('material.list')?.args?.properties as object)).not.toContain(
      'cursor'
    )
  })

  it('copies invalidates and secret fields', () => {
    const writes = catalog.filter((e) => e.kind === 'write')
    // org.bootstrap is CLI-only and never in the catalog; its definition still declares the table row.
    expect(new Set(writes.map((e) => e.name))).toEqual(
      new Set(Object.keys(INVALIDATES).filter((name) => name !== 'org.bootstrap'))
    )
    expect(Commands['org.bootstrap'].invalidates).toEqual(INVALIDATES['org.bootstrap'])
    for (const entry of catalog) {
      if (entry.kind === 'read') {
        expect(entry.invalidates).toBeUndefined()
        expect(meta(entry.name).invalidates).toBeUndefined()
        continue
      }
      expect(new Set(entry.invalidates)).toEqual(new Set(INVALIDATES[entry.name]))
      expect(meta(entry.name).invalidates).toEqual(entry.invalidates)
      for (const name of entry.invalidates ?? [])
        expect(catalog.find((e) => e.name === name)?.kind).toBe('read')
    }
    expect(meta('org.createProject').invalidates).toContain('org.listProjects')
    expect(meta('auth.createPersonalToken').secret).toEqual(['token'])
    expect(meta('org.issueToken').secret).toEqual(['token'])
    expect(meta('editor.launch').secret).toEqual(['url'])
  })

  it('filters, skips non-object inputs, leaves the input alone and stays linear', () => {
    const frozen = JSON.stringify(catalog)
    expect(
      commandDescriptors(catalog, { transport: 't', include: (e) => e.name === 'auth.me' })
        .resources
    ).toHaveLength(1)
    const odd = { ...catalog[0]!, name: 'odd.cmd', input: { type: 'string' } }
    expect(commandDescriptors([odd], { transport: 't' }).skipped).toEqual(['odd.cmd'])
    const many = Array.from({ length: 1000 }, (_, i) => ({
      ...catalog[i % catalog.length]!,
      name: `n${i}.x`
    }))
    const start = performance.now()
    commandDescriptors(many, { transport: 't' })
    expect(performance.now() - start).toBeLessThan(500)
    expect(JSON.stringify(catalog)).toBe(frozen)
  })

  it('checks version, secret and paging subscriptions', () => {
    const descriptors = [
      { kind: 'part', id: 'box@1', events: { more: { kind: 'component' } } },
      ...generated.resources,
      ...generated.effects
    ] as IDescriptor[]
    const engine = createRuleEngine({
      rules: builtinRules,
      catalog: createTestCatalog(descriptors)
    })
    const run = (subscription: Record<string, unknown>, event = 'click') =>
      engine
        .run(
          'resolved',
          parseBlueprint({
            id: 'b',
            version: 1,
            root: {
              tag: 'box@1',
              facets: { events: { [event]: subscription as never } }
            } as IPartNode
          })
        )
        .map((i) => i.rule)
        // Submit chains also get the concurrency warning; hooks-contract covers it.
        .filter((rule) => rule !== 'subscription.concurrency-missing')
    expect(run({ handler: 'cmd.org.createProject@1', version: { $state: 'page.v' } })).toEqual([
      'events.version-binding'
    ])
    expect(run({ handler: 'cmd.org.updateProject@1', version: { $state: 'page.v' } })).toEqual([])
    expect(run({ handler: 'cmd.org.issueToken@1', into: 'local.token' })).toEqual([
      'events.secret-into'
    ])
    expect(run({ handler: 'cmd.org.issueToken@1', into: 'page.token' })).toEqual([])
    expect(run({ handler: 'cmd.material.list@1' }, 'more')).toEqual([])
    expect(run({ handler: 'cmd.material.list@1', into: 'page.x' }, 'more')).toEqual([
      'events.paging-handler'
    ])
    expect(run({ handler: 'cmd.auth.me@1' }, 'more')).toEqual(['flow.call-target'])
    expect(run({ handler: 'cmd.bad@1' })).toContain('event.handler-exists')
  })

  it('reports malformed command meta on handlers', () => {
    expect(
      rulesOf({ tag: 'box@1', facets: { events: { click: { handler: 'cmd.bad-meta@1' } } } })
    ).toEqual(['command.descriptor-meta'])
  })
})
