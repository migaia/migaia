/** Tenant, workspace and project organisation commands. */
import { defineCommand } from './schema.ts'
import {
  ACCESS,
  BOOL,
  EMPTY,
  ENVIRONMENTS_INPUT,
  EXPIRES_DAYS,
  GRANT,
  GRANT_SCOPE,
  ID,
  INVITE_INPUT,
  INVITE_SUMMARY,
  MONOREPO_INPUT,
  MEMBER_ENTRY,
  MEMBERSHIP,
  NAME80,
  OK,
  oneOfValues,
  PERSONAL_TOKEN_SUMMARY,
  PRINCIPAL,
  PROJECT_SUMMARY,
  READ_WRITE,
  REMOVED,
  ROLE,
  SECONDS,
  TENANT_SUMMARY,
  TEXT,
  WORKSPACE_SUMMARY,
  arr,
  described,
  int,
  obj,
  secret,
  str,
  values
} from './shapes.ts'
import { InviteStatus } from './schema.ts'
import { CommandSchemaText } from './text.ts'

/** Tenant admin requirement. */
const ADMIN = { kind: 'tenant', role: 'admin' } as const
/** Tenant member requirement. */
const MEMBER = { kind: 'tenant', role: 'member' } as const
/** Tenant member requirement limited to console sessions. */
const CONSOLE_MEMBER = { kind: 'tenant', role: 'member', app: 'console' } as const
/** Workspace admin requirement. */
const WS_ADMIN = { kind: 'workspace', access: 'admin' } as const
/** `{ tenant }` output. */
const TENANT_OUT = obj({ tenant: TENANT_SUMMARY }, ['tenant'])
/** `{ workspace }` output. */
const WORKSPACE_OUT = obj({ workspace: WORKSPACE_SUMMARY }, ['workspace'])
/** `{ project }` output. */
const PROJECT_OUT = obj({ project: PROJECT_SUMMARY }, ['project'])
/** Severity values of rule overrides. */
const SEVERITY = values(['error', 'warning', 'off', 'default'])
/** Grant input fields. */
const GRANT_INPUT = { principal: str(200, 1), scope: GRANT_SCOPE, access: ACCESS }

/** Tenant and workspace commands in table order (rows 21–40). */
export const orgTenantCommands = {
  'org.leaveTenant': defineCommand({
    name: 'org.leaveTenant',
    kind: 'write',
    level: 'tenant',
    title: 'Leave tenant',
    description: 'Leaves the tenant; the last owner and personal tenants cannot leave.',
    input: EMPTY,
    output: OK,
    requires: CONSOLE_MEMBER,
    agent: false,
    invalidates: ['auth.me', 'org.members']
  }),
  'org.deleteTenant': defineCommand({
    name: 'org.deleteTenant',
    kind: 'write',
    level: 'tenant',
    title: 'Delete tenant',
    description:
      'Deletes a team tenant that has no projects left; members lose access, and its agents, tokens and invites are removed. `confirm` must equal the tenant name.',
    input: obj({ confirm: NAME80 }, ['confirm']),
    output: OK,
    requires: { kind: 'tenant', role: 'owner' },
    agent: false,
    // Idempotency records live inside the tenant and go away with it; a repeat finds no tenant.
    idempotency: 'none',
    invalidates: ['auth.me']
  }),
  'org.renameTenant': defineCommand({
    name: 'org.renameTenant',
    kind: 'write',
    level: 'tenant',
    title: 'Rename tenant',
    description: 'Changes the tenant name.',
    input: obj({ name: NAME80 }, ['name']),
    output: TENANT_OUT,
    requires: { kind: 'tenant', role: 'owner' },
    agent: false,
    invalidates: ['auth.me']
  }),
  'org.invite': defineCommand({
    name: 'org.invite',
    kind: 'write',
    level: 'tenant',
    title: 'Invite members',
    description: 'Invites up to 50 addresses, each with up to 50 read or write grants.',
    input: obj({ invites: arr(INVITE_INPUT, 50, 1) }, ['invites']),
    output: obj({ invites: { type: 'array', items: INVITE_SUMMARY } }, ['invites']),
    requires: ADMIN,
    agent: false,
    invalidates: ['org.listInvites']
  }),
  'org.resendInvite': defineCommand({
    name: 'org.resendInvite',
    kind: 'write',
    level: 'tenant',
    title: 'Resend invite',
    description: 'Sends an invitation mail again by invite id.',
    input: obj({ invite: str(200, 1) }, ['invite']),
    output: obj({ invite: INVITE_SUMMARY }, ['invite']),
    requires: ADMIN,
    agent: false,
    invalidates: ['org.listInvites']
  }),
  'org.revokeInvite': defineCommand({
    name: 'org.revokeInvite',
    kind: 'write',
    level: 'tenant',
    title: 'Revoke invite',
    description: 'Revokes an invitation by invite id.',
    input: obj({ invite: str(200, 1) }, ['invite']),
    output: obj({ invite: INVITE_SUMMARY }, ['invite']),
    requires: ADMIN,
    agent: false,
    invalidates: ['org.listInvites']
  }),
  'org.listInvites': defineCommand({
    name: 'org.listInvites',
    kind: 'read',
    level: 'tenant',
    title: 'Invites',
    description: 'Lists invitations of the tenant, including invited addresses.',
    input: obj({ status: oneOfValues(InviteStatus) }),
    output: INVITE_SUMMARY,
    requires: ADMIN,
    agent: false,
    paged: true
  }),
  'org.members': defineCommand({
    name: 'org.members',
    kind: 'read',
    level: 'tenant',
    title: 'Members',
    description: 'Lists members and agents; with a scope, their access in that scope.',
    input: obj({ scope: GRANT_SCOPE }),
    output: MEMBER_ENTRY,
    requires: MEMBER,
    agent: true,
    paged: true
  }),
  'org.setMemberRole': defineCommand({
    name: 'org.setMemberRole',
    kind: 'write',
    level: 'tenant',
    title: 'Set member role',
    description: 'Changes the tenant role of a member.',
    input: obj({ principal: str(200, 1), role: ROLE }, ['principal', 'role']),
    output: obj({ membership: MEMBERSHIP }, ['membership']),
    requires: ADMIN,
    agent: false,
    invalidates: ['org.members']
  }),
  'org.removeMember': defineCommand({
    name: 'org.removeMember',
    kind: 'write',
    level: 'tenant',
    title: 'Remove member',
    description: 'Removes another member; leaving yourself uses org.leaveTenant.',
    input: obj({ principal: str(200, 1) }, ['principal']),
    output: REMOVED,
    requires: ADMIN,
    agent: false,
    invalidates: ['org.members']
  }),
  'org.createPrincipal': defineCommand({
    name: 'org.createPrincipal',
    kind: 'write',
    level: 'tenant',
    title: 'Create agent',
    description: 'Creates an agent principal; the server generates its id.',
    input: obj({ title: NAME80 }, ['title']),
    output: obj({ principal: PRINCIPAL }, ['principal']),
    requires: ADMIN,
    agent: false,
    invalidates: ['org.members']
  }),
  'org.issueToken': defineCommand({
    name: 'org.issueToken',
    kind: 'write',
    level: 'tenant',
    title: 'Issue agent token',
    description: 'Issues an agent token; the token appears only in this response.',
    input: obj(
      {
        principal: str(200, 1),
        label: str(120, 1),
        scope: GRANT_SCOPE,
        expiresInDays: EXPIRES_DAYS
      },
      ['principal', 'label', 'expiresInDays']
    ),
    output: obj({ tokenId: TEXT, token: secret(TEXT), expiresInSeconds: SECONDS }, [
      'tokenId',
      'token',
      'expiresInSeconds'
    ]),
    requires: ADMIN,
    agent: false,
    idempotency: 'none',
    // No read command lists agent tokens; the token is only in this response.
    invalidates: []
  }),
  'auth.createPersonalToken': defineCommand({
    name: 'auth.createPersonalToken',
    kind: 'write',
    level: 'tenant',
    title: 'Create personal token',
    description: 'Creates a personal access token; the token appears only in this response.',
    input: obj(
      { label: str(120, 1), scope: GRANT_SCOPE, access: READ_WRITE, expiresInDays: EXPIRES_DAYS },
      ['label', 'access', 'expiresInDays']
    ),
    output: obj({ id: TEXT, token: secret(TEXT), expiresInSeconds: SECONDS }, [
      'id',
      'token',
      'expiresInSeconds'
    ]),
    requires: CONSOLE_MEMBER,
    agent: false,
    idempotency: 'none',
    invalidates: ['auth.listPersonalTokens']
  }),
  'auth.listPersonalTokens': defineCommand({
    name: 'auth.listPersonalTokens',
    kind: 'read',
    level: 'tenant',
    title: 'Personal tokens',
    description: 'Lists personal access tokens without their values.',
    input: EMPTY,
    output: PERSONAL_TOKEN_SUMMARY,
    requires: CONSOLE_MEMBER,
    agent: false,
    paged: true
  }),
  'auth.revokePersonalToken': defineCommand({
    name: 'auth.revokePersonalToken',
    kind: 'write',
    level: 'tenant',
    title: 'Revoke personal token',
    description: 'Revokes a personal token; revoking another member token needs admin.',
    input: obj({ id: str(200, 1) }, ['id']),
    output: REMOVED,
    requires: CONSOLE_MEMBER,
    agent: false,
    invalidates: ['auth.listPersonalTokens']
  }),
  'org.createWorkspace': defineCommand({
    name: 'org.createWorkspace',
    kind: 'write',
    level: 'tenant',
    title: 'Create workspace',
    description:
      'Creates a workspace in the tenant; with `monorepo` it is the root of a monorepo whose projects are packages.',
    input: obj({ id: ID, title: NAME80, description: str(2000), monorepo: MONOREPO_INPUT }, [
      'id',
      'title'
    ]),
    output: WORKSPACE_OUT,
    requires: MEMBER,
    agent: false,
    invalidates: ['org.listWorkspaces']
  }),
  'org.listWorkspaces': defineCommand({
    name: 'org.listWorkspaces',
    kind: 'read',
    level: 'tenant',
    title: 'Workspaces',
    description: 'Lists the workspaces visible to the caller.',
    input: EMPTY,
    output: WORKSPACE_SUMMARY,
    requires: MEMBER,
    agent: true,
    paged: true
  }),
  'org.grant': defineCommand({
    name: 'org.grant',
    kind: 'write',
    level: 'workspace',
    title: 'Grant access',
    description: 'Grants a principal access to the workspace or one of its projects.',
    input: obj(GRANT_INPUT, ['principal', 'scope', 'access']),
    output: obj({ grant: GRANT }, ['grant']),
    requires: WS_ADMIN,
    agent: false,
    invalidates: ['org.members', 'org.listWorkspaces', 'org.listProjects']
  }),
  'org.revoke': defineCommand({
    name: 'org.revoke',
    kind: 'write',
    level: 'workspace',
    title: 'Revoke access',
    description: 'Removes one grant.',
    input: obj(GRANT_INPUT, ['principal', 'scope', 'access']),
    output: REMOVED,
    requires: WS_ADMIN,
    agent: false,
    invalidates: ['org.members', 'org.listWorkspaces', 'org.listProjects']
  }),
  'org.updateWorkspace': defineCommand({
    name: 'org.updateWorkspace',
    kind: 'write',
    level: 'workspace',
    title: 'Update workspace',
    description: 'Changes the title or description of the workspace.',
    input: obj({ title: NAME80, description: str(2000) }),
    output: WORKSPACE_OUT,
    requires: WS_ADMIN,
    agent: false,
    invalidates: ['org.listWorkspaces']
  }),
  'org.deleteWorkspace': defineCommand({
    name: 'org.deleteWorkspace',
    kind: 'write',
    level: 'workspace',
    title: 'Delete workspace',
    description:
      'Hides a workspace that has no live projects and marks it for purge after a grace period, in which it can be restored. `confirm` must equal the workspace id.',
    input: obj({ confirm: NAME80 }, ['confirm']),
    output: OK,
    requires: WS_ADMIN,
    agent: false,
    // The workspace is hidden afterwards, so a repeat finds no scope to answer from.
    idempotency: 'none',
    invalidates: [
      'org.listWorkspaces',
      'org.listDeletedWorkspaces',
      'org.listProjects',
      'org.members'
    ]
  }),
  'org.workspaceContents': defineCommand({
    name: 'org.workspaceContents',
    kind: 'read',
    level: 'workspace',
    title: 'Workspace contents',
    description:
      'Counts what deleting the workspace would take along and tells how many days it can be restored.',
    input: EMPTY,
    output: obj(
      {
        keepDays: int(1),
        deletedProjects: int(0),
        materials: int(0),
        presets: int(0),
        members: int(0),
        tokens: int(0)
      },
      ['keepDays', 'deletedProjects', 'materials', 'presets', 'members', 'tokens']
    ),
    requires: WS_ADMIN,
    agent: false
  }),
  'org.listDeletedWorkspaces': defineCommand({
    name: 'org.listDeletedWorkspaces',
    kind: 'read',
    level: 'tenant',
    title: 'Deleted workspaces',
    description: 'Lists the deleted workspaces the caller may still restore.',
    input: EMPTY,
    output: obj(
      {
        items: arr(
          obj({ id: ID, title: NAME80, purgeInSeconds: SECONDS }, ['id', 'title', 'purgeInSeconds'])
        )
      },
      ['items']
    ),
    requires: MEMBER,
    agent: false
  }),
  'org.restoreWorkspace': defineCommand({
    name: 'org.restoreWorkspace',
    kind: 'write',
    level: 'tenant',
    title: 'Restore workspace',
    description:
      'Cancels a pending workspace deletion; needs admin access to that workspace. Its access, tokens and contents work again.',
    input: obj({ id: ID }, ['id']),
    output: WORKSPACE_OUT,
    requires: MEMBER,
    agent: false,
    invalidates: ['org.listWorkspaces', 'org.listDeletedWorkspaces', 'org.listProjects']
  }),
  'org.setRuleSeverity': defineCommand({
    name: 'org.setRuleSeverity',
    kind: 'write',
    level: 'workspace',
    title: 'Set rule severity',
    description: 'Overrides the severity of an adjustable rule; default removes the override.',
    input: obj(
      { rule: described(str(200, 1), CommandSchemaText.ruleSeverity), severity: SEVERITY },
      ['rule', 'severity']
    ),
    output: obj({ rule: TEXT, severity: SEVERITY }, ['rule', 'severity']),
    requires: WS_ADMIN,
    agent: false,
    invalidates: ['rules.list']
  })
} as const

/** Project organisation commands in table order (rows 43–50). */
export const orgProjectCommands = {
  'org.listProjects': defineCommand({
    name: 'org.listProjects',
    kind: 'read',
    level: 'workspace',
    title: 'Projects',
    description: 'Lists visible projects of the workspace; archived ones only on request.',
    input: obj({
      includeArchived: described(BOOL, CommandSchemaText.includeArchived),
      deleted: described(BOOL, CommandSchemaText.deleted)
    }),
    output: PROJECT_SUMMARY,
    requires: { kind: 'workspace', access: 'read' },
    agent: true,
    paged: true
  }),
  'org.createProject': defineCommand({
    name: 'org.createProject',
    kind: 'write',
    level: 'workspace',
    title: 'Create project',
    description: 'Creates a project in the workspace.',
    input: obj(
      {
        id: ID,
        title: NAME80,
        description: str(2000),
        preset: str(128),
        environments: ENVIRONMENTS_INPUT
      },
      ['id', 'title']
    ),
    output: PROJECT_OUT,
    requires: { kind: 'workspace', access: 'write' },
    agent: false,
    invalidates: ['org.listProjects']
  }),
  'org.updateProject': defineCommand({
    name: 'org.updateProject',
    kind: 'write',
    level: 'project',
    title: 'Update project',
    description:
      'Changes title, description, retention; environment addresses need workspace admin.',
    input: obj({
      title: NAME80,
      description: str(2000),
      environments: ENVIRONMENTS_INPUT,
      settings: obj({ saveRetention: int(1, 1000) })
    }),
    output: PROJECT_OUT,
    requires: { kind: 'project', access: 'write' },
    fieldRequires: { environments: WS_ADMIN },
    agent: false,
    versioned: true,
    invalidates: ['org.listProjects', 'preview.url']
  }),
  'org.archiveProject': defineCommand({
    name: 'org.archiveProject',
    kind: 'write',
    level: 'project',
    title: 'Archive project',
    description: 'Archives the project.',
    input: EMPTY,
    output: PROJECT_OUT,
    requires: WS_ADMIN,
    agent: false,
    invalidates: ['org.listProjects']
  }),
  'org.unarchiveProject': defineCommand({
    name: 'org.unarchiveProject',
    kind: 'write',
    level: 'project',
    title: 'Unarchive project',
    description: 'Removes the archived mark; succeeds unchanged on active projects.',
    input: EMPTY,
    output: PROJECT_OUT,
    requires: WS_ADMIN,
    agent: false,
    invalidates: ['org.listProjects']
  }),
  'org.deleteProject': defineCommand({
    name: 'org.deleteProject',
    kind: 'write',
    level: 'project',
    title: 'Delete project',
    description: 'Marks the project for purge after a grace period.',
    input: obj({ confirm: described(ID, CommandSchemaText.deleteConfirm) }, ['confirm']),
    output: obj({ project: PROJECT_SUMMARY, purgeInSeconds: SECONDS }, [
      'project',
      'purgeInSeconds'
    ]),
    requires: { kind: 'projectDelete' },
    agent: false,
    invalidates: ['org.listProjects']
  }),
  'org.restoreProject': defineCommand({
    name: 'org.restoreProject',
    kind: 'write',
    level: 'project',
    title: 'Restore project',
    description: 'Cancels a pending deletion.',
    input: EMPTY,
    output: PROJECT_OUT,
    requires: { kind: 'projectDelete' },
    agent: false,
    invalidates: ['org.listProjects']
  }),
  'editor.launch': defineCommand({
    name: 'editor.launch',
    kind: 'write',
    level: 'project',
    title: 'Launch editor',
    description: 'Returns the editor entry address carrying a one-time ticket in its fragment.',
    input: EMPTY,
    output: obj({ url: secret(TEXT), expiresInSeconds: SECONDS }, ['url', 'expiresInSeconds']),
    requires: { kind: 'project', access: 'read', app: 'console' },
    agent: false,
    idempotency: 'none',
    // Only returns an entry address; no read command result changes.
    invalidates: []
  })
} as const
