import { describe, expect, it } from 'vitest'
import { Commands, type ICommandName } from '../src/commands/index.ts'
import { commandExamples, K } from './fixtures/command-examples.ts'

/** Documented command table order. */
const COMMAND_NAMES = [
  'org.bootstrap',
  'auth.signup',
  'auth.login',
  'auth.logout',
  'auth.requestPasswordReset',
  'auth.resetPassword',
  'auth.inviteInfo',
  'auth.me',
  'auth.updateProfile',
  'auth.requestEmailChange',
  'auth.confirmEmailChange',
  'auth.changePassword',
  'auth.listSessions',
  'auth.revokeSession',
  'auth.revokeOtherSessions',
  'auth.setDefaultTenant',
  'org.createTenant',
  'org.acceptInvite',
  'editor.redeem',
  'dev.outbox',
  'org.leaveTenant',
  'org.deleteTenant',
  'org.renameTenant',
  'org.invite',
  'org.resendInvite',
  'org.revokeInvite',
  'org.listInvites',
  'org.members',
  'org.setMemberRole',
  'org.removeMember',
  'org.createPrincipal',
  'org.issueToken',
  'auth.createPersonalToken',
  'auth.listPersonalTokens',
  'auth.revokePersonalToken',
  'org.createWorkspace',
  'org.listWorkspaces',
  'org.grant',
  'org.revoke',
  'org.updateWorkspace',
  'org.deleteWorkspace',
  'org.workspaceContents',
  'org.listDeletedWorkspaces',
  'org.restoreWorkspace',
  'org.setRuleSeverity',
  'commands.list',
  'rules.list',
  'org.listProjects',
  'org.createProject',
  'org.updateProject',
  'org.archiveProject',
  'org.unarchiveProject',
  'org.deleteProject',
  'org.restoreProject',
  'editor.launch',
  'material.list',
  'material.get',
  'material.history',
  'material.usages',
  'material.graph',
  'material.create',
  'material.saveDraft',
  'material.revise',
  'material.activate',
  'material.deprecate',
  'material.restore',
  'material.proposeNative',
  'draft.get',
  'draft.save',
  'draft.resolve',
  'draft.pin',
  'draft.checkpoint',
  'draft.history',
  'draft.diff',
  'draft.restore',
  'draft.conflicts',
  'history.annotate',
  'release.publish',
  'release.promote',
  'release.rollback',
  'release.setPublicRead',
  'release.history',
  'asset.list',
  'asset.get',
  'asset.describe',
  'asset.replace',
  'asset.usages',
  'asset.delete',
  'preview.url',
  'audit.list'
]

/** Write commands open to agents. */
const AGENT_WRITES = [
  'draft.save',
  'draft.checkpoint',
  'draft.restore',
  'history.annotate',
  'material.create',
  'material.saveDraft',
  'material.revise',
  'material.restore'
]
/** Read commands closed to agents. */
const CLOSED_READS = [
  'auth.me',
  'auth.inviteInfo',
  'auth.listSessions',
  'org.listInvites',
  'auth.listPersonalTokens',
  'org.workspaceContents',
  'org.listDeletedWorkspaces',
  'dev.outbox'
]
/** True when the command's input schema accepts the value. */
const ok = (name: ICommandName, value: unknown) =>
  (Commands[name].input['~standard'].validate(value) as { issues?: unknown }).issues === undefined

describe('command set', () => {
  it('has exactly the 90 table commands in table order', () => {
    expect(COMMAND_NAMES).toHaveLength(90)
    expect(Object.keys(Commands)).toEqual(COMMAND_NAMES)
    expect(Object.keys(Commands).filter((name) => name.includes('upload'))).toEqual([])
    for (const definition of Object.values(Commands)) {
      expect(definition.title.length).toBeGreaterThan(0)
      expect(definition.description.length).toBeGreaterThan(0)
    }
  })

  it('opens exactly the agent allow list to agents', () => {
    const expected = Object.values(Commands)
      .filter(
        (d) =>
          (d.kind === 'read' && !CLOSED_READS.includes(d.name)) || AGENT_WRITES.includes(d.name)
      )
      .map((d) => d.name)
    expect(
      Object.values(Commands)
        .filter((d) => d.agent)
        .map((d) => d.name)
    ).toEqual(expected)
    for (const definition of Object.values(Commands)) {
      if (/^(auth|editor)\./.test(definition.name) || definition.name === 'dev.outbox')
        expect(definition.agent).toBe(false)
      if (definition.name.startsWith('org.') && definition.kind === 'write')
        expect(definition.agent).toBe(false)
    }
    for (const name of [
      'org.members',
      'org.listWorkspaces',
      'org.listProjects',
      'rules.list',
      'commands.list'
    ] as const)
      expect(Commands[name].agent).toBe(true)
    for (const name of [
      'org.listInvites',
      'material.activate',
      'material.deprecate',
      'release.publish',
      'release.promote',
      'release.rollback'
    ] as const)
      expect(Commands[name].agent).toBe(false)
  })

  it('accepts one typed example per command', () => {
    for (const name of COMMAND_NAMES as ICommandName[])
      expect([name, ok(name, commandExamples[name])]).toEqual([name, true])
  })
})

describe('organisation and material command shapes', () => {
  it('checks the eight shapes', () => {
    expect(Commands['org.bootstrap']).toMatchObject({
      level: 'service',
      cliOnly: true,
      requires: { kind: 'public' },
      agent: false
    })
    expect(Commands['org.createWorkspace'].level).toBe('tenant')
    const update = { project: 'p1', idempotencyKey: K, expectedVersion: 1 }
    expect(ok('org.updateProject', { ...update, settings: { saveRetention: 1000 } })).toBe(true)
    expect(ok('org.updateProject', { ...update, settings: { saveRetention: 0 } })).toBe(false)
    expect(
      ok('org.updateProject', {
        ...update,
        title: 'x',
        environments: { dev: { clientUrl: 'https://x' } }
      })
    ).toBe(true)
    for (const severity of ['error', 'warning', 'off', 'default'])
      expect(ok('org.setRuleSeverity', { idempotencyKey: K, rule: 'r', severity })).toBe(true)
    expect(ok('org.setRuleSeverity', { idempotencyKey: K, rule: 'r', severity: 'info' })).toBe(
      false
    )
    expect(ok('material.graph', { depth: 9 })).toBe(false)
    expect(Commands['material.saveDraft']).toMatchObject({ agent: true })
    expect(ok('material.saveDraft', { idempotencyKey: K, id: 'x@1', descriptor: {} })).toBe(false)
    expect(Commands['draft.conflicts']).toMatchObject({
      level: 'workspace',
      kind: 'read',
      agent: true
    })
    expect(ok('draft.conflicts', { limit: 5 })).toBe(true)
    expect(ok('org.createPrincipal', { idempotencyKey: K, title: 'Bot' })).toBe(true)
    expect(ok('org.createPrincipal', { idempotencyKey: K, title: 'Bot', id: 'a' })).toBe(false)
    expect(ok('org.createPrincipal', { idempotencyKey: K, title: 'Bot', kind: 'agent' })).toBe(
      false
    )
  })
})
