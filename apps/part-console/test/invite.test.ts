/**
 * Inviting people to an organization from the members page:
 *
 * - The invite dialog checks the email before sending, lets the user pick admin or member, is busy
 *   while it sends and keeps a refusal inside the dialog; success closes it and says so;
 * - The request has the shape the service accepts (`invites: [{ email, role }]`);
 * - Pending invites are listed with their role and expiry, each can be resent, and revoking one asks
 *   first.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { computeInvitesView } from '../metadata/derives/invites-view.ts'
import { runInviteMember } from '../metadata/effects/invite-member.ts'
import { runInviteResend } from '../metadata/effects/invite-resend.ts'
import { confirmRequest } from '../metadata/helpers/confirm-action.ts'
import { tConsole } from '../metadata/messages/console.ts'
import { fetchInvites } from '../metadata/resources/organization.ts'
import { readComposed } from './composed-metadata.ts'

afterEach(() => {
  vi.unstubAllGlobals()
})

/** Store handle over a plain record. */
function store(state: Record<string, unknown>) {
  return {
    get: () => state,
    setField: (key: string, value: unknown) => {
      state[key] = value
    }
  }
}

/** `auth.me` answer of a user who holds `role` in organization `acme`. */
function meAnswer(role: string): Response {
  return new Response(
    JSON.stringify({ ok: true, output: { user: { id: 'u1' }, tenants: [{ id: 'acme', role }] } }),
    { status: 200 }
  )
}

/** Mutation request an effect sends. */
type IMutation = { readonly path: string; readonly payload: Readonly<Record<string, unknown>> }

/** Runs the invite with `forms` against a catalog answering `answer`. */
async function invite(forms: Record<string, unknown>, answer: unknown) {
  /** UI state of an open invite dialog. */
  const ui: Record<string, unknown> = { inviteMemberOpen: true }
  /** Session state. */
  const s: Record<string, unknown> = { locale: 'en', activeTenant: 'acme' }
  /** Sent mutations with the busy flag at send time. */
  const sent: (IMutation & { readonly busy: unknown })[] = []
  await runInviteMember({
    stores: { session: store(s), ui: store(ui), forms: store(forms) },
    resources: {
      catalog: {
        mutate: async (args: IMutation) => {
          sent.push({ ...args, busy: ui.dialogBusy })
          return answer
        }
      }
    }
  })
  return { ui, s, sent }
}

describe('sending an invite', () => {
  it('asks for an email, then for a valid one, before sending', async () => {
    /** Empty email. */
    const empty = await invite({ inviteEmail: ' ', inviteRole: 'member' }, { ok: true })
    expect(empty.sent).toEqual([])
    expect(empty.ui.inviteEmailError).toBe(tConsole('en', 'members.emailRequired'))
    /** Malformed email. */
    const bad = await invite({ inviteEmail: 'teammate', inviteRole: 'member' }, { ok: true })
    expect(bad.sent).toEqual([])
    expect(bad.ui.inviteEmailError).toBe(tConsole('en', 'members.emailInvalid'))
  })

  it('sends the shape the service accepts, busy, then closes and says so', async () => {
    /** Forms state. */
    const forms: Record<string, unknown> = { inviteEmail: ' Bea@Acme.io ', inviteRole: 'admin' }
    const { ui, s, sent } = await invite(forms, { ok: true, output: { invites: [] } })
    expect(sent).toEqual([
      {
        path: '/api/t/acme/cmd/org.invite',
        payload: { invites: [{ email: 'Bea@Acme.io', role: 'admin' }] },
        busy: true
      }
    ])
    expect(ui.dialogBusy).toBe(false)
    expect(ui.inviteMemberOpen).toBe(false)
    expect(forms.inviteEmail).toBe('')
    expect(s.statusMessage).toBe(tConsole('en', 'member.invited'))
  })

  it('keeps a refusal inside the dialog', async () => {
    const { ui, s } = await invite(
      { inviteEmail: 'bea@acme.io', inviteRole: 'member' },
      { ok: false, status: 409, error: { code: 'MEMBER_EXISTS', message: 'x' } }
    )
    expect(ui.inviteMemberOpen).toBe(true)
    expect(ui.dialogError).toBe(tConsole('en', 'err.memberExists'))
    expect(s.statusMessage).toBeUndefined()
  })
})

describe('pending invites', () => {
  it('reads every page of pending invites', async () => {
    /** Request bodies the relay received. */
    const bodies: unknown[] = []
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      if (url.endsWith('/auth.me')) return meAnswer('owner')
      /** Command input. */
      const input = (JSON.parse(String(init.body)) as { readonly input: Record<string, unknown> })
        .input
      bodies.push(input)
      /** Answer of this page. */
      const output =
        input.cursor === undefined
          ? { items: [{ id: 'i1' }], next: 'c2' }
          : { items: [{ id: 'i2' }] }
      return new Response(JSON.stringify({ ok: true, output }), { status: 200 })
    })
    expect(await fetchInvites({ tenant: 'acme' })).toEqual([{ id: 'i1' }, { id: 'i2' }])
    expect(bodies).toEqual([{ status: 'pending' }, { status: 'pending', cursor: 'c2' }])
  })

  it('does not ask for invites in an organization the user cannot manage', async () => {
    /** Commands the relay received. */
    const urls: string[] = []
    vi.stubGlobal('fetch', async (url: string) => {
      urls.push(url)
      if (url.endsWith('/auth.me')) return meAnswer('member')
      return new Response(JSON.stringify({ ok: true, output: { items: [{ id: 'i1' }] } }), {
        status: 200
      })
    })
    expect(await fetchInvites({ tenant: 'acme' })).toEqual([])
    expect(urls.some((url) => url.includes('org.listInvites'))).toBe(false)
  })

  it('lists each invite with its role and when it expires', () => {
    /** View over one live and one expired invite. */
    const view = computeInvitesView({
      session: { locale: 'en' },
      catalog: {
        invites: [
          {
            id: 'i1',
            email: 'bea@acme.io',
            role: 'admin',
            expired: false,
            expiresInSeconds: 3 * 86400
          },
          { id: 'i2', email: 'cy@acme.io', role: 'member', expired: true, expiresInSeconds: 0 }
        ]
      }
    })
    expect(view.hasInvites).toBe(true)
    expect(view.inviteRows).toEqual([
      {
        id: 'i1',
        email: 'bea@acme.io',
        summary: `bea@acme.io · ${tConsole('en', 'role.admin')} · ${tConsole('en', 'member.inviteExpiresIn').replace('{days}', '3')}`
      },
      {
        id: 'i2',
        email: 'cy@acme.io',
        summary: `cy@acme.io · ${tConsole('en', 'role.member')} · ${tConsole('en', 'member.inviteExpired')}`
      }
    ])
  })

  it('resends an invite and says so', async () => {
    /** Session state. */
    const s: Record<string, unknown> = { locale: 'en', activeTenant: 'acme' }
    /** Sent mutations. */
    const sent: IMutation[] = []
    await runInviteResend({
      detail: { value: 'i1' },
      stores: { session: store(s), ui: store({}) },
      resources: {
        catalog: {
          mutate: async (args: IMutation) => {
            sent.push(args)
            return { ok: true, output: {} }
          }
        }
      }
    })
    expect(sent).toEqual([{ path: '/api/t/acme/cmd/org.resendInvite', payload: { invite: 'i1' } }])
    expect(s.statusMessage).toBe(tConsole('en', 'member.inviteResent'))
  })

  it('revokes an invite through the confirm dialog', () => {
    expect(
      confirmRequest('revokeInvite', {
        session: { activeTenant: 'acme' },
        ui: { confirmTarget: 'i1' },
        forms: {}
      })
    ).toEqual({
      path: '/api/t/acme/cmd/org.revokeInvite',
      payload: { invite: 'i1' },
      done: 'member.inviteRevoked'
    })
  })
})

/** Node of a page document with the fields the structure checks read. */
type INode = {
  readonly id: string
  readonly on?: Readonly<Record<string, { readonly steps?: readonly unknown[] }>>
  readonly bind?: Readonly<Record<string, unknown>>
  readonly children?: readonly INode[]
}

/** Finds node `id` under `node`, depth first. */
function findNode(node: INode, id: string): INode | undefined {
  if (node.id === id) return node
  for (const child of node.children ?? []) {
    /** Match inside this child. */
    const found = findNode(child, id)
    if (found !== undefined) return found
  }
  return undefined
}

describe('members page', () => {
  /** Page root. */
  const root = (
    JSON.parse(readComposed(new URL('../metadata/pages/members.json', import.meta.url))) as {
      readonly root: INode
    }
  ).root

  it('resets the invite form when opened and submits it with the invite effect only', () => {
    expect(findNode(root, 'members-invite-btn')?.on?.press?.steps).toEqual([
      { set: { store: 'forms', select: 'inviteEmail' }, value: '' },
      { set: { store: 'forms', select: 'inviteRole' }, value: 'member' },
      { set: { store: 'ui', select: 'inviteEmailError' }, value: '' },
      { set: { store: 'ui', select: 'dialogError' }, value: '' },
      { effect: 'open-dialog', args: { dialog: 'inviteMemberOpen' } }
    ])
    expect(findNode(root, 'members-invite-form')?.on?.submit?.steps).toEqual([
      { effect: 'invite-member' }
    ])
    expect(findNode(root, 'invite-submit-btn')?.bind?.disabled).toEqual({
      store: 'ui',
      select: 'dialogBusy'
    })
    expect(JSON.stringify(findNode(root, 'invite-role-picker'))).toContain('inviteRole')
    expect(JSON.stringify(findNode(root, 'invite-error'))).toContain('console:common.alertLead')
  })

  it('lists pending invites with resend and a revoke that asks first', () => {
    expect(findNode(root, 'invite-resend-btn')?.on?.press?.steps).toEqual([
      { effect: 'invite-resend', args: { value: { $item: 'id' } } }
    ])
    expect(findNode(root, 'invite-revoke-btn')?.on?.press?.steps).toEqual([
      {
        effect: 'confirm-open',
        args: { kind: 'revokeInvite', value: { $item: 'id' }, name: { $item: 'email' } }
      }
    ])
  })
})
