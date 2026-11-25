/** Service-level identity, account, entry and development commands. */
import { defineCommand } from './schema.ts'
import {
  ASSET_REF,
  AUTH_RESULT,
  EDITOR_BINDING,
  EDITOR_SESSION,
  EMAIL,
  EMPTY,
  GRANT,
  ID,
  INVITE_INFO,
  NAME80,
  OK,
  ONE_TIME,
  OUTBOX_MAIL,
  PASSWORD,
  REMOVED,
  ROLE,
  SECONDS,
  SESSION_SUMMARY,
  TENANT_SUMMARY,
  TEXT,
  USER,
  described,
  int,
  nullable,
  obj,
  pat,
  secret,
  str
} from './shapes.ts'
import { CommandSchemaText } from './text.ts'

/** Requirement of public commands. */
const PUBLIC = { kind: 'public' } as const
/** Any user session. */
const USER_SESSION = { kind: 'user' } as const
/** A console user session. */
const CONSOLE = { kind: 'user', app: 'console' } as const
/** `{ user }` output. */
const USER_OUT = obj({ user: USER }, ['user'])

/** Identity and account commands in table order. */
export const identityCommands = {
  'org.bootstrap': defineCommand({
    name: 'org.bootstrap',
    kind: 'write',
    level: 'service',
    title: 'Bootstrap service',
    description: 'Creates the first owner and tenant on an empty service. CLI only.',
    input: obj(
      {
        owner: obj({ email: EMAIL, displayName: NAME80, password: PASSWORD }, [
          'email',
          'displayName',
          'password'
        ]),
        tenant: obj({ name: NAME80 }, ['name'])
      },
      ['owner']
    ),
    output: obj({ user: USER, tenant: TENANT_SUMMARY }, ['user', 'tenant']),
    requires: PUBLIC,
    agent: false,
    idempotency: 'none',
    cliOnly: true,
    // Only the CLI calls it on an empty service; no page holds read resources.
    invalidates: []
  }),
  'auth.signup': defineCommand({
    name: 'auth.signup',
    kind: 'write',
    level: 'service',
    title: 'Sign up',
    description: 'Creates a user account; the session is returned only in response headers.',
    input: obj({ email: EMAIL, displayName: NAME80, password: PASSWORD, inviteToken: ONE_TIME }, [
      'email',
      'displayName',
      'password'
    ]),
    output: AUTH_RESULT,
    requires: PUBLIC,
    agent: false,
    idempotency: 'none',
    invalidates: ['auth.me']
  }),
  'auth.login': defineCommand({
    name: 'auth.login',
    kind: 'write',
    level: 'service',
    title: 'Log in',
    description: 'Opens a session; the session is returned only in response headers.',
    input: obj({ email: EMAIL, password: PASSWORD }, ['email', 'password']),
    output: AUTH_RESULT,
    requires: PUBLIC,
    agent: false,
    idempotency: 'none',
    invalidates: ['auth.me']
  }),
  'auth.logout': defineCommand({
    name: 'auth.logout',
    kind: 'write',
    level: 'service',
    title: 'Log out',
    description: 'Ends the current session.',
    input: EMPTY,
    output: OK,
    requires: USER_SESSION,
    agent: false,
    // The session ends; the current user a page still holds is re-read so it no longer shows.
    invalidates: ['auth.me']
  }),
  'auth.requestPasswordReset': defineCommand({
    name: 'auth.requestPasswordReset',
    kind: 'write',
    level: 'service',
    title: 'Request password reset',
    description: 'Sends a reset mail; the answer is the same whether the address exists or not.',
    input: obj({ email: EMAIL }, ['email']),
    output: OK,
    requires: PUBLIC,
    agent: false,
    idempotency: 'none',
    // Only sends a mail; no read command result changes.
    invalidates: []
  }),
  'auth.resetPassword': defineCommand({
    name: 'auth.resetPassword',
    kind: 'write',
    level: 'service',
    title: 'Reset password',
    description:
      'Sets a new password with a reset token; a new session travels in response headers.',
    input: obj({ token: ONE_TIME, password: PASSWORD }, ['token', 'password']),
    output: USER_OUT,
    requires: PUBLIC,
    agent: false,
    idempotency: 'none',
    // The reset signs the caller in; a current-user read that failed while signed out is re-read.
    invalidates: ['auth.me']
  }),
  'auth.inviteInfo': defineCommand({
    name: 'auth.inviteInfo',
    kind: 'read',
    level: 'service',
    title: 'Invite information',
    description: 'Shows the state of an invite link; only pending links reveal details.',
    input: obj({ token: described(secret(str(512, 1)), CommandSchemaText.inviteToken) }, ['token']),
    output: INVITE_INFO,
    requires: PUBLIC,
    agent: false
  }),
  'auth.me': defineCommand({
    name: 'auth.me',
    kind: 'read',
    level: 'service',
    title: 'Current user',
    description:
      'Returns the signed-in user, tenants, the default tenant when the user chose one, and the editor binding.',
    input: EMPTY,
    output: obj(
      {
        user: USER,
        tenants: { type: 'array', items: TENANT_SUMMARY },
        defaultTenant: TEXT,
        editor: EDITOR_BINDING
      },
      ['user', 'tenants']
    ),
    requires: USER_SESSION,
    agent: false
  }),
  'auth.updateProfile': defineCommand({
    name: 'auth.updateProfile',
    kind: 'write',
    level: 'service',
    title: 'Update profile',
    description: 'Changes the display name or avatar asset reference; null removes the avatar.',
    input: obj({ displayName: NAME80, avatar: nullable(ASSET_REF) }),
    output: USER_OUT,
    requires: CONSOLE,
    agent: false,
    versioned: true,
    invalidates: ['auth.me']
  }),
  'auth.requestEmailChange': defineCommand({
    name: 'auth.requestEmailChange',
    kind: 'write',
    level: 'service',
    title: 'Request email change',
    description: 'Sends a confirmation link to the new address.',
    input: obj({ newEmail: EMAIL, currentPassword: PASSWORD }, ['newEmail', 'currentPassword']),
    output: obj({ ok: { const: true }, expiresInSeconds: SECONDS }, ['ok', 'expiresInSeconds']),
    requires: CONSOLE,
    agent: false,
    // The address does not change before confirmation.
    invalidates: []
  }),
  'auth.confirmEmailChange': defineCommand({
    name: 'auth.confirmEmailChange',
    kind: 'write',
    level: 'service',
    title: 'Confirm email change',
    description: 'Confirms the new address with the mailed one-time token.',
    input: obj({ token: ONE_TIME }, ['token']),
    output: obj({ email: TEXT }, ['email']),
    requires: PUBLIC,
    agent: false,
    idempotency: 'none',
    invalidates: ['auth.me']
  }),
  'auth.changePassword': defineCommand({
    name: 'auth.changePassword',
    kind: 'write',
    level: 'service',
    title: 'Change password',
    description: 'Changes the password after checking the current one.',
    input: obj({ currentPassword: PASSWORD, newPassword: PASSWORD }, [
      'currentPassword',
      'newPassword'
    ]),
    output: OK,
    requires: CONSOLE,
    agent: false,
    invalidates: ['auth.listSessions']
  }),
  'auth.listSessions': defineCommand({
    name: 'auth.listSessions',
    kind: 'read',
    level: 'service',
    title: 'Sessions',
    description: 'Lists the sessions of the user by public id; no credential values.',
    input: EMPTY,
    output: SESSION_SUMMARY,
    requires: CONSOLE,
    agent: false,
    paged: true
  }),
  'auth.revokeSession': defineCommand({
    name: 'auth.revokeSession',
    kind: 'write',
    level: 'service',
    title: 'Revoke session',
    description: 'Ends one session by its public id.',
    input: obj({ publicId: pat('^[0-9a-f]{16}$') }, ['publicId']),
    output: REMOVED,
    requires: CONSOLE,
    agent: false,
    invalidates: ['auth.listSessions']
  }),
  'auth.revokeOtherSessions': defineCommand({
    name: 'auth.revokeOtherSessions',
    kind: 'write',
    level: 'service',
    title: 'Revoke other sessions',
    description: 'Ends every session of the user except the current one.',
    input: EMPTY,
    output: obj({ removed: int(0) }, ['removed']),
    requires: CONSOLE,
    agent: false,
    invalidates: ['auth.listSessions']
  }),
  'auth.setDefaultTenant': defineCommand({
    name: 'auth.setDefaultTenant',
    kind: 'write',
    level: 'service',
    title: 'Set default tenant',
    description: 'Chooses the tenant opened after login.',
    input: obj({ tenant: ID }, ['tenant']),
    output: obj({ defaultTenant: TEXT }, ['defaultTenant']),
    requires: CONSOLE,
    agent: false,
    invalidates: ['auth.me']
  }),
  'org.createTenant': defineCommand({
    name: 'org.createTenant',
    kind: 'write',
    level: 'service',
    title: 'Create tenant',
    description: 'Creates a tenant owned by the caller.',
    input: obj({ name: NAME80 }, ['name']),
    output: obj({ tenant: TENANT_SUMMARY }, ['tenant']),
    requires: USER_SESSION,
    agent: false,
    invalidates: ['auth.me']
  }),
  'org.acceptInvite': defineCommand({
    name: 'org.acceptInvite',
    kind: 'write',
    level: 'service',
    title: 'Accept invite',
    description: 'Joins the inviting tenant; pre-granted scopes that no longer exist are skipped.',
    input: obj({ token: ONE_TIME }, ['token']),
    output: obj(
      {
        tenant: obj({ id: TEXT, name: TEXT }, ['id', 'name']),
        role: ROLE,
        grants: { type: 'array', items: GRANT },
        skipped: {
          type: 'array',
          items: obj({ index: int(0), reason: { const: 'scope-missing' } }, ['index', 'reason'])
        }
      },
      ['tenant', 'role', 'grants', 'skipped']
    ),
    requires: CONSOLE,
    agent: false,
    invalidates: ['auth.me', 'org.members']
  }),
  'editor.redeem': defineCommand({
    name: 'editor.redeem',
    kind: 'write',
    level: 'service',
    title: 'Redeem editor ticket',
    description:
      'Exchanges a one-time entry ticket for an editor session (application clients only).',
    input: obj({ ticket: ONE_TIME }, ['ticket']),
    output: EDITOR_SESSION,
    requires: { kind: 'appClient', app: 'editor' },
    agent: false,
    idempotency: 'none',
    // Before redeeming the editor page has no session and no loaded read resources.
    invalidates: []
  }),
  'dev.outbox': defineCommand({
    name: 'dev.outbox',
    kind: 'read',
    level: 'service',
    title: 'Development outbox',
    description: 'Lists mails captured in development mode.',
    input: obj({ to: str() }),
    output: OUTBOX_MAIL,
    requires: CONSOLE,
    agent: false,
    devOnly: true,
    paged: true
  })
} as const
