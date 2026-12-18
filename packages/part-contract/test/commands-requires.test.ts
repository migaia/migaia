import { describe, expect, it } from 'vitest'
import {
  commandCatalog,
  Commands,
  GrantAccess,
  GrantScope,
  InviteStatus,
  PrincipalKind,
  PROJECT_VERSION_REF_PATTERN,
  RequirementKind,
  REVISION_REF_PATTERN,
  SessionApp,
  TenantRole,
  VERSION_REF_PATTERN,
  type ICommandDefinition,
  type ICommandName,
  type ICommandRequirement
} from '../src/commands/index.ts'
import { H, K } from './fixtures/command-examples.ts'

/** Requirement shorthands. */
const pub = { kind: 'public' } as const
const user = { kind: 'user' } as const
const consoleUser = { kind: 'user', app: 'console' } as const
const tenant = (role: string, app?: string) =>
  app === undefined ? { kind: 'tenant', role } : { kind: 'tenant', role, app }
const ws = (access: string) => ({ kind: 'workspace', access })
const prj = (access: string) => ({ kind: 'project', access })
const mat = (access: string) => ({ kind: 'material', access })

/** Documented requirement of every command. */
const REQUIRES: Record<string, unknown> = {
  'org.bootstrap': pub,
  'auth.signup': pub,
  'auth.login': pub,
  'auth.logout': user,
  'auth.requestPasswordReset': pub,
  'auth.resetPassword': pub,
  'auth.inviteInfo': pub,
  'auth.me': user,
  'auth.updateProfile': consoleUser,
  'auth.requestEmailChange': consoleUser,
  'auth.confirmEmailChange': pub,
  'auth.changePassword': consoleUser,
  'auth.listSessions': consoleUser,
  'auth.revokeSession': consoleUser,
  'auth.revokeOtherSessions': consoleUser,
  'auth.setDefaultTenant': consoleUser,
  'org.createTenant': user,
  'org.acceptInvite': consoleUser,
  'editor.redeem': { kind: 'appClient', app: 'editor' },
  'dev.outbox': consoleUser,
  'org.leaveTenant': tenant('member', 'console'),
  'org.deleteTenant': tenant('owner'),
  'org.renameTenant': tenant('owner'),
  'org.invite': tenant('admin'),
  'org.resendInvite': tenant('admin'),
  'org.revokeInvite': tenant('admin'),
  'org.listInvites': tenant('admin'),
  'org.members': tenant('member'),
  'org.setMemberRole': tenant('admin'),
  'org.removeMember': tenant('admin'),
  'org.createPrincipal': tenant('admin'),
  'org.issueToken': tenant('admin'),
  'auth.createPersonalToken': tenant('member', 'console'),
  'auth.listPersonalTokens': tenant('member', 'console'),
  'auth.revokePersonalToken': tenant('member', 'console'),
  'org.createWorkspace': tenant('member'),
  'org.listWorkspaces': tenant('member'),
  'org.grant': ws('admin'),
  'org.revoke': ws('admin'),
  'org.updateWorkspace': ws('admin'),
  'org.deleteWorkspace': ws('admin'),
  'org.workspaceContents': ws('admin'),
  'org.listDeletedWorkspaces': tenant('member'),
  'org.restoreWorkspace': tenant('member'),
  'org.setRuleSeverity': ws('admin'),
  'commands.list': { kind: 'authenticated' },
  'rules.list': ws('read'),
  'org.listProjects': ws('read'),
  'org.createProject': ws('write'),
  'org.updateProject': prj('write'),
  'org.archiveProject': ws('admin'),
  'org.unarchiveProject': ws('admin'),
  'org.deleteProject': { kind: 'projectDelete' },
  'org.restoreProject': { kind: 'projectDelete' },
  'editor.launch': { kind: 'project', access: 'read', app: 'console' },
  'material.list': mat('read'),
  'material.get': mat('read'),
  'material.history': mat('read'),
  'material.usages': mat('read'),
  'material.graph': mat('read'),
  'material.create': mat('write'),
  'material.saveDraft': mat('write'),
  'material.revise': mat('write'),
  'material.activate': mat('admin'),
  'material.deprecate': mat('admin'),
  'material.restore': mat('write'),
  'material.proposeNative': mat('write'),
  'draft.get': prj('read'),
  'draft.save': prj('write'),
  'draft.resolve': prj('write'),
  'draft.pin': prj('write'),
  'draft.checkpoint': prj('write'),
  'draft.history': prj('read'),
  'draft.diff': prj('read'),
  'draft.restore': prj('write'),
  'draft.conflicts': ws('read'),
  'history.annotate': { kind: 'versionTarget' },
  'release.publish': { kind: 'release' },
  'release.promote': { kind: 'release' },
  'release.rollback': { kind: 'release' },
  'release.setPublicRead': prj('publish'),
  'release.history': prj('read'),
  'asset.list': prj('read'),
  'asset.get': prj('read'),
  'asset.describe': prj('write'),
  'asset.replace': prj('write'),
  'asset.usages': prj('read'),
  'asset.delete': prj('write'),
  'preview.url': prj('read'),
  'audit.list': ws('admin')
}
/** Every definition. */
const all = Object.values(Commands) as ICommandDefinition[]
/** True when the command's input schema accepts the value. */
const ok = (name: ICommandName, value: unknown) =>
  (Commands[name].input['~standard'].validate(value) as { issues?: unknown }).issues === undefined

describe('command requirements', () => {
  it('matches the requirement column for every command', () => {
    expect(Object.keys(REQUIRES)).toEqual(Object.keys(Commands))
    for (const definition of all)
      expect([definition.name, definition.requires]).toEqual([
        definition.name,
        REQUIRES[definition.name]
      ])
  })

  it('declares the requirement value tables', () => {
    expect(Object.values(RequirementKind)).toEqual([
      'public',
      'user',
      'tenant',
      'workspace',
      'project',
      'material',
      'release',
      'projectDelete',
      'appClient',
      'versionTarget',
      'authenticated'
    ])
    expect(Object.values(PrincipalKind)).toEqual(['user', 'org', 'agent'])
    expect(Object.values(TenantRole)).toEqual(['owner', 'admin', 'member'])
    expect(Object.values(GrantAccess)).toEqual(['read', 'write', 'admin', 'publish'])
    expect(Object.values(GrantScope)).toEqual(['workspace', 'project'])
    expect(Object.values(SessionApp)).toEqual(['console', 'editor'])
    expect(Object.values(InviteStatus)).toEqual(['pending', 'accepted', 'revoked'])
  })

  it('keeps requirement kinds consistent with levels and agent access', () => {
    for (const definition of all) {
      const requires = definition.requires as ICommandRequirement & {
        access?: string
        role?: string
      }
      if (requires.kind === 'tenant') expect(definition.level).toBe('tenant')
      if (requires.kind === 'workspace') expect(requires.access).not.toBe('publish')
      if (!definition.agent) continue
      expect([
        'tenant',
        'workspace',
        'project',
        'material',
        'versionTarget',
        'authenticated'
      ]).toContain(requires.kind)
      if (requires.kind === 'tenant')
        expect([definition.kind, requires.role]).toEqual(['read', 'member'])
    }
    expect(all.filter((d) => d.requires.kind === 'authenticated').map((d) => d.name)).toEqual([
      'commands.list'
    ])
    expect(all.filter((d) => d.requires.kind === 'versionTarget').map((d) => d.name)).toEqual([
      'history.annotate'
    ])
  })

  it('separates revision and project version references in history.annotate', () => {
    const annotation = { text: 'ok' }
    expect(
      ok('history.annotate', { idempotencyKey: K, ref: `revision:t-acme.hero@1#${H}`, annotation })
    ).toBe(true)
    expect(
      ok('history.annotate', {
        idempotencyKey: K,
        project: 'p1',
        ref: `checkpoint:${H}`,
        annotation
      })
    ).toBe(true)
    expect(ok('history.annotate', { idempotencyKey: K, ref: `checkpoint:${H}`, annotation })).toBe(
      false
    )
    expect(
      ok('history.annotate', {
        idempotencyKey: K,
        project: 'p1',
        ref: `revision:t-acme.hero@1#${H}`,
        annotation
      })
    ).toBe(false)
    const samples = [
      `checkpoint:${H}`,
      'env:prod',
      'release:prod@1',
      'label:x',
      `revision:a@1#${H}`,
      `tree:${H}`,
      'bad',
      'label:'
    ]
    const [all, revision, project] = [
      VERSION_REF_PATTERN,
      REVISION_REF_PATTERN,
      PROJECT_VERSION_REF_PATTERN
    ].map((p) => new RegExp(p, 'u'))
    for (const text of samples) {
      expect(revision!.test(text) && project!.test(text)).toBe(false)
      expect(revision!.test(text) || project!.test(text)).toBe(all!.test(text))
    }
  })

  it('declares field requirements only on org.updateProject', () => {
    expect(Commands['org.updateProject'].fieldRequires).toEqual({
      environments: { kind: 'workspace', access: 'admin' }
    })
    expect(all.filter((d) => d.fieldRequires !== undefined).map((d) => d.name)).toEqual([
      'org.updateProject'
    ])
    expect(commandCatalog().find((e) => e.name === 'org.updateProject')?.fieldRequires).toEqual({
      environments: { kind: 'workspace', access: 'admin' }
    })
  })

  it('drops the role table from definitions', () => {
    // @ts-expect-error roles was replaced by requires
    const roles: ICommandDefinition['roles'] = undefined
    expect(roles).toBeUndefined()
  })
})
