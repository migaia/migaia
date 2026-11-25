import type { ICommandInput, ICommandName } from '../../src/commands/index.ts'

/** A valid content hash. */
export const H = `sha256-${'A'.repeat(43)}`
/** A valid idempotency key. */
export const K = 'key-12345'
/** A valid one-time token (43 base64url characters). */
export const TOKEN = 'a'.repeat(43)
/** A note with a title. */
export const NOTE = { title: 'Ship it' }
/** Common project fields. */
const P = { project: 'p1' }
/** Common write fields of project commands. */
const PW = { ...P, idempotencyKey: K }

/** One hand-written valid input per command; typed against `ICommandInput`. */
export const commandExamples: { readonly [N in ICommandName]: ICommandInput<N> } = {
  'org.bootstrap': { owner: { email: 'a@b.c', displayName: 'Ann', password: 'password-123' } },
  'auth.signup': {
    email: 'a@b.c',
    displayName: 'Ann',
    password: 'password-123',
    inviteToken: TOKEN
  },
  'auth.login': { email: 'a@b.c', password: 'password-123' },
  'auth.logout': { idempotencyKey: K },
  'auth.requestPasswordReset': { email: 'a@b.c' },
  'auth.resetPassword': { token: TOKEN, password: 'password-123' },
  'auth.inviteInfo': { token: 'x!' },
  'auth.me': {},
  'auth.updateProfile': {
    idempotencyKey: K,
    expectedVersion: 1,
    displayName: 'Ann',
    avatar: `asset:${H}`
  },
  'auth.requestEmailChange': {
    idempotencyKey: K,
    newEmail: 'n@b.c',
    currentPassword: 'password-123'
  },
  'auth.confirmEmailChange': { token: TOKEN },
  'auth.changePassword': {
    idempotencyKey: K,
    currentPassword: 'password-123',
    newPassword: 'password-456'
  },
  'auth.listSessions': { limit: 10 },
  'auth.revokeSession': { idempotencyKey: K, publicId: '0123456789abcdef' },
  'auth.revokeOtherSessions': { idempotencyKey: K },
  'auth.setDefaultTenant': { idempotencyKey: K, tenant: 'acme' },
  'org.createTenant': { idempotencyKey: K, name: 'Acme' },
  'org.acceptInvite': { idempotencyKey: K, token: TOKEN },
  'editor.redeem': { ticket: TOKEN },
  'dev.outbox': { to: 'a@b.c' },
  'org.leaveTenant': { idempotencyKey: K },
  'org.renameTenant': { idempotencyKey: K, name: 'Acme 2' },
  'org.invite': {
    idempotencyKey: K,
    invites: [
      { email: 'x@y.z', role: 'member', grants: [{ scope: { workspace: 'shop' }, access: 'read' }] }
    ]
  },
  'org.resendInvite': { idempotencyKey: K, invite: 'inv1' },
  'org.revokeInvite': { idempotencyKey: K, invite: 'inv1' },
  'org.listInvites': { status: 'pending' },
  'org.members': { scope: { workspace: 'shop' } },
  'org.setMemberRole': { idempotencyKey: K, principal: 'u2', role: 'admin' },
  'org.removeMember': { idempotencyKey: K, principal: 'u2' },
  'org.createPrincipal': { idempotencyKey: K, title: 'Bot' },
  'org.issueToken': { principal: 'a1', label: 'ci', expiresInDays: 30 },
  'auth.createPersonalToken': { label: 'cli', access: 'read', expiresInDays: 30 },
  'auth.listPersonalTokens': {},
  'auth.revokePersonalToken': { idempotencyKey: K, id: 't1' },
  'org.createWorkspace': { idempotencyKey: K, id: 'shop', title: 'Shop' },
  'org.listWorkspaces': {},
  'org.grant': {
    idempotencyKey: K,
    principal: 'u2',
    scope: { workspace: 'shop', project: 'p1' },
    access: 'write'
  },
  'org.revoke': {
    idempotencyKey: K,
    principal: 'u2',
    scope: { workspace: 'shop' },
    access: 'read'
  },
  'org.updateWorkspace': { idempotencyKey: K, title: 'Shop' },
  'org.setRuleSeverity': { idempotencyKey: K, rule: 'slot.max', severity: 'warning' },
  'commands.list': { scope: { workspace: 'shop' } },
  'rules.list': {},
  'org.listProjects': { includeArchived: true },
  'org.createProject': {
    idempotencyKey: K,
    id: 'p1',
    title: 'P',
    environments: { dev: { clientUrl: 'https://x' } }
  },
  'org.updateProject': {
    ...PW,
    expectedVersion: 2,
    title: 'P',
    environments: { prod: { previewUrl: 'https://y' } },
    settings: { saveRetention: 10 }
  },
  'org.archiveProject': { ...PW },
  'org.unarchiveProject': { ...PW },
  'org.deleteProject': { ...PW, confirm: 'p1' },
  'org.restoreProject': { ...PW },
  'editor.launch': { ...P },
  'material.list': { category: 'component', query: 'btn' },
  'material.get': { id: 'w-shop.btn@1' },
  'material.history': { id: 'w-shop.btn@1', filter: { tags: ['a'] } },
  'material.usages': { id: 'w-shop.btn@1' },
  'material.graph': { depth: 2 },
  'material.create': {
    idempotencyKey: K,
    scope: { level: 'workspace', id: 'shop' },
    note: NOTE,
    descriptor: { kind: 'effect', id: 'w-shop.go@1' }
  },
  'material.saveDraft': {
    idempotencyKey: K,
    expectedVersion: 1,
    id: 'w-shop.go@1',
    descriptor: { kind: 'effect', id: 'w-shop.go@1' }
  },
  'material.revise': { idempotencyKey: K, expectedVersion: 1, id: 'w-shop.go@1', note: NOTE },
  'material.activate': {
    idempotencyKey: K,
    expectedVersion: 1,
    id: 'w-shop.go@1',
    revision: H,
    note: NOTE
  },
  'material.deprecate': { idempotencyKey: K, expectedVersion: 1, id: 'w-shop.go@1', note: NOTE },
  'material.restore': {
    idempotencyKey: K,
    expectedVersion: 1,
    id: 'w-shop.go@1',
    revision: H,
    note: NOTE
  },
  'material.proposeNative': {
    idempotencyKey: K,
    kind: 'part',
    id: 'btn@1',
    descriptor: { kind: 'part', id: 'btn@1' },
    note: NOTE
  },
  'blueprint.list': { ...P },
  'blueprint.get': { ...P, id: 'home', ref: `checkpoint:${H}` },
  'blueprint.create': {
    ...PW,
    expectedVersion: 1,
    blueprint: { id: 'home', version: 1, root: { tag: 'box@1' } }
  },
  'blueprint.patch': {
    ...PW,
    expectedVersion: 1,
    id: 'home',
    base: H,
    ops: [{ op: 'replace', path: '/root/tag', value: 'x@1' }]
  },
  'blueprint.check': { ...P, id: 'home' },
  'draft.get': { ...P },
  'draft.runtime': { ...P },
  'draft.save': {
    ...PW,
    expectedVersion: 1,
    artifacts: [{ kind: 'module', name: 'a.ts', base: null, source: 'x' }],
    label: 'v1',
    note: NOTE
  },
  'draft.resolve': {
    ...PW,
    expectedVersion: 1,
    resolutions: [{ key: 'home', pointer: '/root', choice: 'ours' }]
  },
  'draft.pin': { ...PW, expectedVersion: 1, pins: [{ materialId: 'w-shop.go@1', revision: H }] },
  'draft.checkpoint': { ...PW, expectedVersion: 1, label: 'v1', note: NOTE },
  'draft.history': { ...P, filter: { kinds: ['checkpoint'] } },
  'draft.diff': { ...P, from: 'env:prod', to: `checkpoint:${H}` },
  'draft.restore': { ...PW, expectedVersion: 1, ref: 'label:v1', note: NOTE },
  'draft.conflicts': {},
  'history.annotate': {
    idempotencyKey: K,
    project: 'p1',
    ref: 'release:prod@3',
    annotation: { text: 'ok' }
  },
  'release.publish': { ...PW, env: 'staging', note: NOTE },
  'release.promote': { ...PW, from: 'staging', to: 'prod', note: NOTE },
  'release.rollback': { ...PW, env: 'prod', to: 'release:prod@2', note: NOTE },
  'release.setPublicRead': { ...PW, env: 'prod', public: true },
  'release.history': { ...P, env: 'prod' },
  'asset.list': { ...P, type: 'image/' },
  'asset.get': { ...P, id: H },
  'asset.describe': { ...PW, expectedVersion: 1, id: H, name: 'logo.png' },
  'asset.replace': {
    ...PW,
    expectedVersion: 1,
    from: H,
    to: `sha256-${'B'.repeat(43)}`,
    note: NOTE
  },
  'asset.usages': { ...P, id: H },
  'asset.delete': { ...PW, id: H, force: true },
  'preview.url': { ...P, env: 'dev' },
  'audit.list': { source: 'agent', credential: 'session' }
}

/** True when the command's input schema accepts the value. */
export function accepts(
  name: ICommandName,
  value: unknown,
  commands: Record<string, { input: { '~standard': { validate(v: unknown): unknown } } }>
): boolean {
  return (
    (commands[name]!.input['~standard'].validate(value) as { issues?: unknown }).issues ===
    undefined
  )
}

/** First issue path of a rejected input, joined with dots. */
export function issuePath(
  name: ICommandName,
  value: unknown,
  commands: Record<string, { input: { '~standard': { validate(v: unknown): unknown } } }>
): string | undefined {
  const result = commands[name]!.input['~standard'].validate(value) as {
    issues?: { path: string[] }[]
  }
  return result.issues?.[0]?.path.join('.')
}
