import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { ERROR_SOURCE, PartCatalogErrorCode } from '../../src/error-code.ts'
import { CatalogFailure } from '../../src/failure.ts'
import { CONSOLE, Harness, key, PASSWORD } from './harness.ts'

/** Harnesses to close. */
const open: Harness[] = []

afterEach(async () => {
  for (const harness of open.splice(0)) await harness.close()
})

describe('error codes', () => {
  it('declares the identity codes in the part.catalog domain, without PASSWORD_WEAK', () => {
    expect(ERROR_SOURCE).toBe('part.catalog')
    const codes = Object.values(PartCatalogErrorCode)
    for (const code of [
      'CREDENTIALS_INVALID',
      'LOGIN_LOCKED',
      'EMAIL_TAKEN',
      'ORIGIN_REJECTED',
      'RESET_LINK_INVALID',
      'INVITE_INVALID',
      'INVITE_EMAIL_MISMATCH',
      'INVITE_PENDING',
      'MEMBER_EXISTS',
      'MEMBER_NOT_FOUND',
      'LAST_OWNER',
      'GRANT_INVALID',
      'PRINCIPAL_KIND_INVALID',
      'TICKET_INVALID',
      'EMAIL_CHANGE_LINK_INVALID',
      'AVATAR_INVALID',
      'TENANT_PERSONAL',
      'MAILER_UNAVAILABLE',
      'BOOTSTRAP_REJECTED',
      'ROLE_INVALID',
      'WORKSPACE_EXISTS'
    ])
      expect(codes).toContain(code)
    expect(codes).not.toContain('PASSWORD_WEAK')
    const failure = new CatalogFailure('SCOPE_NOT_FOUND', { cause: new Error('original') })
    expect(failure.stack).toBeTruthy()
    expect(failure.source).toBe('part.catalog')
    expect((failure.cause as Error).message).toBe('original')
  })
})

describe('secrets at rest', () => {
  it('keeps passwords, sessions, links, tickets and tokens out of storage, audit and logs', async () => {
    const h = await Harness.open()
    open.push(h)
    const secrets: string[] = [PASSWORD]
    const owner = await h.signup('o@x.io', 'O')
    secrets.push(owner.session)
    await h.call(
      'org.createWorkspace',
      { idempotencyKey: key(), id: 'shop', title: 'S' },
      { session: owner.session, tenant: owner.id }
    )
    h.facts.set(owner.id, 'shop', { id: 'p1', createdBy: owner.id, state: 'active' })
    await h.call(
      'org.invite',
      { idempotencyKey: key(), invites: [{ email: 'b@x.io', role: 'member' }] },
      { session: owner.session, tenant: owner.id }
    )
    await h.call('auth.requestPasswordReset', { email: 'o@x.io' })
    /** Link tokens: the development outbox holds them by design, everything else must not. */
    const links = (await h.outbox()).map(
      (mail) => (mail.link as string).split('/').at(-1) as string
    )
    const launched = await h.call(
      'editor.launch',
      { project: 'p1' },
      { session: owner.session, tenant: owner.id, workspace: 'shop' }
    )
    secrets.push(launched.body.output.url.split('#ticket=')[1])
    const agent = (
      await h.call(
        'org.createPrincipal',
        { idempotencyKey: key(), title: 'Bot' },
        { session: owner.session, tenant: owner.id }
      )
    ).body.output.principal.id
    secrets.push(
      (
        await h.call(
          'org.issueToken',
          { principal: agent, label: 'x', expiresInDays: 1 },
          { session: owner.session, tenant: owner.id }
        )
      ).body.output.token
    )
    secrets.push(await h.appClient('editor'))
    const stored =
      JSON.stringify(await h.store.kv.scan('t/')) +
      JSON.stringify(await h.store.kv.scan('id/principal')) +
      JSON.stringify(await h.store.kv.scan('id/session')) +
      JSON.stringify(h.logs)
    const file = readFileSync(
      join(h.dir, readdirSync(h.dir).find((name) => name.endsWith('.sqlite')) as string)
    )
    for (const secret of secrets) {
      expect(stored).not.toContain(secret)
      expect(file.includes(Buffer.from(secret))).toBe(false)
    }
    for (const link of links) expect(stored).not.toContain(link)
    // Commands that answer with secrets keep no idempotency records.
    expect(await h.store.kv.scan('id/idem/')).toEqual([])
    expect(CONSOLE).toBe('http://localhost:5176')
  })
})
