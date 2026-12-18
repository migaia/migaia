/**
 * Destructive console actions ask first:
 *
 * - Removing a member, revoking a workspace grant, deleting a governance asset, promoting to
 *   production and rolling back each open one shared confirm dialog that names what is affected;
 * - Nothing is sent until the user confirms; the confirm is busy while it runs and a second press is
 *   ignored;
 * - A refusal stays inside the dialog; success closes it and a toast says what happened.
 */
import { describe, expect, it } from 'vitest'
import { computeConfirmView } from '../metadata/derives/confirm-view.ts'
import { runConfirmOpen } from '../metadata/effects/confirm-open.ts'
import { runConfirmRun } from '../metadata/effects/confirm-run.ts'
import { ConfirmKind } from '../metadata/helpers/confirm-kind.ts'
import { tConsole } from '../metadata/messages/console.ts'
import { readComposed } from './composed-metadata.ts'

/** Store handle over a plain record. */
function store(state: Record<string, unknown>) {
  return {
    get: () => state,
    setField: (key: string, value: unknown) => {
      state[key] = value
    }
  }
}

/** Mutation request an effect sends. */
type IMutation = { readonly path: string; readonly payload: Readonly<Record<string, unknown>> }

/** Session inside project `site` of workspace `shop` of tenant `acme`. */
function session(): Record<string, unknown> {
  return { locale: 'en', activeTenant: 'acme', activeWorkspace: 'shop', activeProject: 'site' }
}

/** Runs the confirm against a catalog answering `answer`; returns what was sent and the stores. */
async function confirm(ui: Record<string, unknown>, answer: unknown) {
  /** Session state. */
  const s = session()
  /** Catalog store state. */
  const c: Record<string, unknown> = {}
  /** Sent mutations with the busy flag at send time. */
  const sent: (IMutation & { readonly busy: unknown })[] = []
  await runConfirmRun({
    stores: {
      session: store(s),
      ui: store(ui),
      forms: store({ promoteFromEnv: 'staging', promoteToEnv: 'prod', rollbackEnv: 'prod' }),
      catalog: store(c)
    },
    resources: {
      catalog: {
        mutate: async (args: IMutation) => {
          sent.push({ ...args, busy: ui.confirmBusy })
          return answer
        }
      },
      governance: { governance: async () => ['refreshed'] }
    }
  })
  return { sent, s, c }
}

/** UI state of an open confirm of `kind` about `target`. */
function opened(kind: string, target = '', scope = ''): Record<string, unknown> {
  return { confirmOpen: true, confirmKind: kind, confirmTarget: target, confirmScope: scope }
}

describe('opening the confirm', () => {
  it('remembers what is affected, forgets an earlier error and opens', async () => {
    /** UI state left by an earlier confirm. */
    const ui: Record<string, unknown> = { confirmError: 'old' }
    await runConfirmOpen({
      detail: { kind: ConfirmKind.removeMember, value: 'u2', name: 'Bea' },
      stores: { ui: store(ui) }
    })
    expect(ui).toMatchObject({
      confirmOpen: true,
      confirmKind: 'removeMember',
      confirmTarget: 'u2',
      confirmName: 'Bea',
      confirmError: ''
    })
  })

  it('does nothing for an unknown kind', async () => {
    /** UI state. */
    const ui: Record<string, unknown> = {}
    await runConfirmOpen({ detail: { kind: 'dropEverything' }, stores: { ui: store(ui) } })
    expect(ui.confirmOpen).toBeUndefined()
  })
})

describe('confirming', () => {
  it('removes the member, busy while it runs, then closes and says so', async () => {
    /** UI state. */
    const ui = opened(ConfirmKind.removeMember, 'u2')
    const { sent, s } = await confirm(ui, { ok: true, output: { ok: true } })
    expect(sent).toEqual([
      { path: '/api/t/acme/cmd/org.removeMember', payload: { principal: 'u2' }, busy: true }
    ])
    expect(ui.confirmBusy).toBe(false)
    expect(ui.confirmOpen).toBe(false)
    expect(s.statusMessage).toBe(tConsole('en', 'member.removed'))
  })

  it('keeps a refusal inside the dialog and shows no toast', async () => {
    /** UI state. */
    const ui = opened(ConfirmKind.removeMember, 'u2')
    const { s } = await confirm(ui, {
      ok: false,
      status: 403,
      error: { code: 'AUTH_FORBIDDEN', message: 'No access' }
    })
    expect(ui.confirmOpen).toBe(true)
    expect(ui.confirmError).toBe(tConsole('en', 'err.forbidden'))
    expect(s.statusMessage).toBeUndefined()
  })

  it('shows a refusal as a toast once the dialog was cancelled', async () => {
    /** UI state; the catalog double closes the dialog while the request runs. */
    const ui = opened(ConfirmKind.removeMember, 'u2')
    /** Session state. */
    const s = session()
    await runConfirmRun({
      stores: { session: store(s), ui: store(ui), forms: store({}), catalog: store({}) },
      resources: {
        catalog: {
          mutate: async () => {
            ui.confirmOpen = false
            return { ok: false, status: 403, error: { code: 'AUTH_FORBIDDEN' } }
          }
        },
        governance: { governance: async () => [] }
      }
    })
    expect(s.errorMessage).toBe(tConsole('en', 'err.forbidden'))
  })

  it('leaves a newer confirm open when an earlier one finishes', async () => {
    /** UI state; while the request runs the user opens another confirm. */
    const ui = opened(ConfirmKind.removeMember, 'u2')
    await runConfirmRun({
      stores: { session: store(session()), ui: store(ui), forms: store({}), catalog: store({}) },
      resources: {
        catalog: {
          mutate: async () => {
            ui.confirmTarget = 'u3'
            return { ok: true, output: {} }
          }
        },
        governance: { governance: async () => [] }
      }
    })
    expect(ui.confirmOpen).toBe(true)
  })

  it('says so when there is nothing to act on', async () => {
    /** Revoke confirm without a chosen workspace. */
    const ui: Record<string, unknown> = {
      ...opened(ConfirmKind.revokeGrant),
      selectedMemberId: 'u2',
      grantWorkspaceId: ''
    }
    const { sent } = await confirm(ui, { ok: true })
    expect(sent).toEqual([])
    expect(ui.confirmError).toBe(tConsole('en', 'err.inputInvalid'))
  })

  it('ignores a second press while the first runs', async () => {
    /** UI state of a confirm already running. */
    const ui = { ...opened(ConfirmKind.removeMember, 'u2'), confirmBusy: true }
    const { sent } = await confirm(ui, { ok: true })
    expect(sent).toEqual([])
  })

  it('revokes the grant chosen in the grant dialog and closes both dialogs', async () => {
    /** UI state with the grant dialog's choice. */
    const ui = {
      ...opened(ConfirmKind.revokeGrant),
      editGrantOpen: true,
      selectedMemberId: 'u2',
      grantWorkspaceId: 'shop',
      grantAccess: 'read'
    }
    const { sent, s } = await confirm(ui, { ok: true, output: { ok: true } })
    expect(sent.map(({ path, payload }) => ({ path, payload }))).toEqual([
      {
        path: '/api/t/acme/w/shop/cmd/org.revoke',
        payload: { principal: 'u2', scope: { workspace: 'shop' }, access: 'read' }
      }
    ])
    // The confirm sits on top of the grant dialog; both close once the grant is gone.
    expect(ui.editGrantOpen).toBe(false)
    expect(s.statusMessage).toBe(tConsole('en', 'member.grantRevoked'))
  })

  it('deletes the governance asset at its scope and refreshes the list', async () => {
    /** UI state. */
    const ui = opened(ConfirmKind.deleteAsset, 'theme:brand', 'workspace')
    const { sent, s, c } = await confirm(ui, { ok: true, output: { ok: true } })
    expect(sent.map(({ path, payload }) => ({ path, payload }))).toEqual([
      {
        path: '/api/t/acme/cmd/governance.delete',
        payload: { kind: 'theme', id: 'brand', scope: 'workspace', workspace: 'shop' }
      }
    ])
    expect(c.governance).toEqual(['refreshed'])
    expect(s.statusMessage).toBe(tConsole('en', 'gov.deletedToast'))
  })

  it('promotes staging to production and rolls production back', async () => {
    /** Promote confirm. */
    const promote = await confirm(opened(ConfirmKind.promote), { ok: true, output: {} })
    expect(promote.sent.map(({ path, payload }) => ({ path, payload }))).toEqual([
      { path: '/api/t/acme/w/shop/p/site/env/prod/promote', payload: { from: 'staging' } }
    ])
    expect(promote.s.statusMessage).toBe(tConsole('en', 'delivery.promoted'))
    /** Rollback confirm. */
    const rollback = await confirm(opened(ConfirmKind.rollback), { ok: true, output: {} })
    expect(rollback.sent.map(({ path, payload }) => ({ path, payload }))).toEqual([
      { path: '/api/t/acme/w/shop/p/site/env/prod/rollback', payload: {} }
    ])
    expect(rollback.s.statusMessage).toBe(tConsole('en', 'delivery.rolledBack'))
  })
})

describe('what the dialog says', () => {
  it('names the member, the asset and the environments', () => {
    /** View of an open confirm. */
    const view = (ui: Record<string, unknown>) =>
      computeConfirmView({
        session: { locale: 'en' },
        ui,
        forms: { promoteFromEnv: 'staging', promoteToEnv: 'prod', rollbackEnv: 'prod' }
      })
    /** Remove-member view. */
    const remove = view({ confirmKind: 'removeMember', confirmName: 'Bea' })
    expect(remove.title).toBe(tConsole('en', 'confirm.removeMemberTitle'))
    expect(remove.message).toContain('Bea')
    expect(remove.confirmLabel).toBe(tConsole('en', 'member.removeBtn'))
    expect(view({ confirmKind: 'deleteAsset', confirmName: 'Brand' }).message).toContain('Brand')
    expect(view({ confirmKind: 'revokeGrant', grantWorkspaceId: 'shop' }).message).toContain('shop')
    /** Promote view. */
    const promote = view({ confirmKind: 'promote' })
    expect(promote.message).toContain('staging')
    expect(promote.message).toContain('prod')
    expect(view({ confirmKind: 'rollback' }).title).toBe(
      tConsole('en', 'delivery.rollbackConfirmTitle')
    )
  })
})

/** Node of a page document with the fields the structure checks read. */
type INode = {
  readonly id: string
  readonly fragment?: string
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

/** Root of metadata document `path`. */
function rootOf(path: string): INode {
  return (
    JSON.parse(readComposed(new URL(`../metadata/${path}`, import.meta.url))) as {
      readonly root: INode
    }
  ).root
}

/** Steps a node runs on `event`. */
function steps(path: string, id: string, event = 'press'): readonly unknown[] | undefined {
  return findNode(rootOf(path), id)?.on?.[event]?.steps
}

describe('the buttons ask first', () => {
  it('opens the confirm instead of acting', () => {
    expect(steps('pages/members.json', 'member-remove-btn')).toEqual([
      {
        effect: 'confirm-open',
        args: { kind: 'removeMember', value: { $item: 'principal' }, name: { $item: 'name' } }
      }
    ])
    expect(steps('pages/members.json', 'members-revoke-btn')).toEqual([
      { effect: 'confirm-open', args: { kind: 'revokeGrant' } }
    ])
    expect(steps('fragments/governance-body.json', 'governance-delete-btn')).toEqual([
      {
        effect: 'confirm-open',
        args: {
          kind: 'deleteAsset',
          value: { $item: 'key' },
          name: { $item: 'name' },
          scope: { $item: 'definedAt' }
        }
      }
    ])
    expect(steps('pages/builds-envs.json', 'builds-promote-btn')).toEqual([
      { effect: 'confirm-open', args: { kind: 'promote' } }
    ])
    expect(steps('pages/builds-envs.json', 'builds-rollback-btn')).toEqual([
      { effect: 'confirm-open', args: { kind: 'rollback' } }
    ])
  })

  it('has one confirm dialog in the console shell with cancel, busy confirm and an alert', () => {
    expect(findNode(rootOf('fragments/console-shell.json'), 'shell-confirm-dialog')?.fragment).toBe(
      'confirm-action-dialog'
    )
    expect(findNode(rootOf('pages/builds-envs.json'), 'builds-rollback-dialog')).toBeUndefined()
    /** Path of the dialog fragment. */
    const dialog = 'fragments/confirm-action-dialog.json'
    expect(steps(dialog, 'confirm-action-cancel')).toEqual([
      { effect: 'close-dialog', args: { dialog: 'confirmOpen' } }
    ])
    expect(steps(dialog, 'confirm-action-submit')).toEqual([{ effect: 'confirm-run' }])
    expect(findNode(rootOf(dialog), 'confirm-action-cancel')?.bind?.disabled).toEqual({
      store: 'ui',
      select: 'confirmBusy'
    })
    expect(findNode(rootOf(dialog), 'confirm-action-submit')?.bind?.disabled).toEqual({
      store: 'ui',
      select: 'confirmBusy'
    })
    expect(JSON.stringify(findNode(rootOf(dialog), 'confirm-action-error'))).toContain(
      'console:common.alertLead'
    )
  })
})

describe('who can be removed', () => {
  it('offers Remove on other members only; leaving is not removing', async () => {
    const { computeMembersOutboxView } = await import('../metadata/derives/members-outbox-view.ts')
    /** Members view for user `u1`. */
    const view = computeMembersOutboxView({
      session: { locale: 'en', userId: 'u1' },
      ui: {},
      catalog: {
        members: [
          { principal: 'u1', role: 'owner' },
          { principal: 'u2', role: 'member' }
        ]
      }
    })
    expect(view.memberRows.map((r) => [r.principal, r.canRemove])).toEqual([
      ['u1', false],
      ['u2', true]
    ])
    // After a reload only the loaded user record knows who is signed in.
    const reloaded = computeMembersOutboxView({
      session: { locale: 'en', userId: '' },
      ui: {},
      catalog: { me: { output: { user: { id: 'u1' } } }, members: [{ principal: 'u1' }] }
    })
    expect(reloaded.memberRows[0]?.canRemove).toBe(false)
    // Only an owner may remove an owner; an admin is not offered it.
    const asAdmin = computeMembersOutboxView({
      session: { locale: 'en', userId: 'u2', activeTenant: 't' },
      ui: {},
      catalog: {
        me: { output: { user: { id: 'u2' }, tenants: [{ id: 't', role: 'admin' }] } },
        members: [
          { principal: 'u1', role: 'owner' },
          { principal: 'u3', role: 'member' }
        ]
      }
    })
    expect(asAdmin.memberRows.map((r) => r.canRemove)).toEqual([false, true])
    expect(
      (
        findNode(rootOf('pages/members.json'), 'member-remove-btn') as INode & {
          readonly when?: unknown
        }
      ).when
    ).toEqual({ $item: 'canRemove' })
  })
})

describe('members search', () => {
  it('says it filters members, not the whole console', () => {
    expect(JSON.stringify(findNode(rootOf('pages/members.json'), 'members-search'))).toContain(
      'console:member.searchPlaceholder'
    )
  })
})

describe('page error banner', () => {
  it('leads with the general wording, not the sign-in one', () => {
    /** Lead text node of the shell's error banner. */
    const lead = JSON.stringify(
      findNode(rootOf('fragments/console-shell.json'), 'shell-error-alert-lead')
    )
    expect(lead).toContain('console:common.alertLead')
  })
})
