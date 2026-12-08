/**
 * Deleting an organization from its settings page:
 *
 * - The dialog asks for the organization name and refuses an empty one on the field;
 * - A name that does not match is shown on the field; other failures stay inside the dialog;
 * - The delete is busy while it runs; on success the dialog closes, a toast says so, and the user
 *   goes to the organization picker.
 */
import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { runDeleteTenant } from '../metadata/effects/delete-tenant.ts'
import { tConsole } from '../metadata/messages/console.ts'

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

/** Catalog double answering `answer`; records each mutation with the busy flag at send time. */
function catalog(ui: Record<string, unknown>, answer: unknown) {
  /** Sent mutations. */
  const sent: (IMutation & { readonly busy: unknown })[] = []
  return {
    sent,
    resource: {
      mutate: async (args: IMutation) => {
        sent.push({ ...args, busy: ui.tenantDeleting })
        return answer
      }
    }
  }
}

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

/** Paths the effects navigated to. */
const pushed = vi.hoisted((): string[] => [])

vi.mock('../metadata/helpers/nav.ts', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  navigateTo: (path: string) => pushed.push(path)
}))

afterEach(() => {
  pushed.splice(0)
})

describe('delete organization', () => {
  it('asks for the name before sending anything', async () => {
    /** UI state with an empty name. */
    const ui: Record<string, unknown> = { dangerConfirmOpen: true, tenantDeleteName: '' }
    /** Catalog double. */
    const cat = catalog(ui, { ok: true })
    await runDeleteTenant({
      stores: { session: store({ locale: 'en', activeTenant: 'acme' }), ui: store(ui) },
      resources: { catalog: cat.resource }
    })
    expect(cat.sent).toEqual([])
    expect(ui.tenantDeleteNameError).toBe(tConsole('en', 'settings.deleteNameRequired'))
  })

  it('deletes, busy while it runs, then closes, says so and goes to the organization picker', async () => {
    /** UI state with the typed name. */
    const ui: Record<string, unknown> = { dangerConfirmOpen: true, tenantDeleteName: 'Acme' }
    /** Session state. */
    const s: Record<string, unknown> = { locale: 'en', activeTenant: 'acme' }
    /** Catalog double. */
    const cat = catalog(ui, { ok: true, output: { ok: true } })
    await runDeleteTenant({
      stores: { session: store(s), ui: store(ui) },
      resources: { catalog: cat.resource }
    })
    expect(cat.sent).toEqual([
      { path: '/api/t/acme/cmd/org.deleteTenant', payload: { confirm: 'Acme' }, busy: true }
    ])
    expect(ui.tenantDeleting).toBe(false)
    expect(ui.dangerConfirmOpen).toBe(false)
    expect(s.statusMessage).toBe(tConsole('en', 'settings.deleted'))
    expect(s.activeTenant).toBe('')
    expect(pushed).toEqual(['/select-tenant'])
  })

  it('shows a name that does not match on the field', async () => {
    /** UI state with a wrong name. */
    const ui: Record<string, unknown> = { dangerConfirmOpen: true, tenantDeleteName: 'acme' }
    /** Catalog double answering the confirm issue. */
    const cat = catalog(ui, {
      ok: false,
      error: { code: 'COMMAND_INPUT_INVALID', message: 'confirm must equal the tenant name' },
      issues: [{ path: 'confirm' }]
    })
    await runDeleteTenant({
      stores: { session: store({ locale: 'en', activeTenant: 'acme' }), ui: store(ui) },
      resources: { catalog: cat.resource }
    })
    expect(ui.dangerConfirmOpen).toBe(true)
    expect(ui.tenantDeleteNameError).toBe(tConsole('en', 'settings.deleteNameMismatch'))
  })

  it('keeps an organization with projects and says why inside the dialog', async () => {
    /** UI state with the right name. */
    const ui: Record<string, unknown> = { dangerConfirmOpen: true, tenantDeleteName: 'Acme' }
    /** Catalog double answering that projects remain. */
    const cat = catalog(ui, {
      ok: false,
      error: { code: 'TENANT_NOT_EMPTY', message: 'the tenant still has projects' }
    })
    await runDeleteTenant({
      stores: { session: store({ locale: 'en', activeTenant: 'acme' }), ui: store(ui) },
      resources: { catalog: cat.resource }
    })
    expect(ui.dangerConfirmOpen).toBe(true)
    expect(ui.tenantDeleteError).toBe(tConsole('en', 'err.tenantNotEmpty'))
  })
})

describe('delete organization dialog structure', () => {
  it('submits the name form and resets it when opened', () => {
    /** Page root. */
    const root = (
      JSON.parse(
        readFileSync(new URL('../metadata/pages/tenant-settings.json', import.meta.url), 'utf8')
      ) as { readonly root: INode }
    ).root
    expect(findNode(root, 'settings-danger-form')?.on?.submit?.steps).toEqual([
      { effect: 'delete-tenant' }
    ])
    expect(findNode(root, 'settings-danger-btn')?.on?.press?.steps).toEqual([
      { set: { store: 'ui', select: 'tenantDeleteName' }, value: '' },
      { set: { store: 'ui', select: 'tenantDeleteNameError' }, value: '' },
      { set: { store: 'ui', select: 'tenantDeleteError' }, value: '' },
      { effect: 'open-dialog', args: { dialog: 'dangerConfirmOpen' } }
    ])
    expect(findNode(root, 'settings-danger-submit')?.bind?.disabled).toEqual({
      store: 'ui',
      select: 'tenantDeleting'
    })
    expect(JSON.stringify(findNode(root, 'settings-danger-error'))).toContain(
      'console:common.alertLead'
    )
  })
})

describe('who sees the danger zone', () => {
  it('shows it only to an owner of a team organization', async () => {
    const { computeHomeView } = await import('../metadata/derives/home-view.ts')
    /** View for the user `u1` on tenant `t` with the given membership. */
    const view = (tenant: string, entry: Record<string, unknown>) =>
      computeHomeView({
        session: { locale: 'en', activeTenant: tenant, userId: 'u1' },
        ui: {},
        forms: {},
        catalog: { me: { output: { tenants: [{ id: tenant, name: 'Acme', ...entry }] } } }
      })
    expect(view('t', { role: 'owner', personal: false }).canDeleteTenant).toBe(true)
    expect(view('t', { role: 'admin', personal: false }).canDeleteTenant).toBe(false)
    expect(view('u1', { role: 'owner', personal: true }).canDeleteTenant).toBe(false)
    // A personal space promoted to a team keeps the user's id and cannot be deleted either.
    expect(view('u1', { role: 'owner', personal: false }).canDeleteTenant).toBe(false)
    // After a reload the session has no user id; the loaded user record still names `u1`.
    expect(
      computeHomeView({
        session: { locale: 'en', activeTenant: 'u1', userId: '' },
        ui: {},
        forms: {},
        catalog: {
          me: {
            output: { user: { id: 'u1' }, tenants: [{ id: 'u1', name: 'Me', role: 'owner' }] }
          }
        }
      }).canDeleteTenant
    ).toBe(false)
  })

  it('binds the danger zone to that flag', () => {
    /** Page root. */
    const root = (
      JSON.parse(
        readFileSync(new URL('../metadata/pages/tenant-settings.json', import.meta.url), 'utf8')
      ) as { readonly root: INode & { readonly when?: unknown } }
    ).root
    expect((findNode(root, 'settings-danger-zone') as { readonly when?: unknown }).when).toEqual({
      derive: 'home-view',
      select: 'canDeleteTenant'
    })
  })
})

describe('after the delete', () => {
  it('says so on the organization picker, which has no toast area', () => {
    /** Picker root. */
    const root = (
      JSON.parse(
        readFileSync(new URL('../metadata/pages/select-tenant.json', import.meta.url), 'utf8')
      ) as { readonly root: INode }
    ).root
    /** Status line. */
    const status = findNode(root, 'select-tenant-status') as INode & {
      readonly when?: unknown
      readonly aria?: { readonly role?: string }
    }
    expect(status?.bind?.text).toEqual({ store: 'session', select: 'statusMessage' })
    expect(status?.when).toEqual({ store: 'session', select: 'statusMessage' })
    expect(status?.aria?.role).toBe('status')
  })
})
