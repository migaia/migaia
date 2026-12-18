/**
 * Deleting a workspace from the organization overview:
 *
 * - Only rows the service lets the reader administer offer it;
 * - The dialog asks for the workspace id and sends nothing until it matches;
 * - The dialog counts what goes along, leaving out what the workspace does not have;
 * - A refusal stays inside the dialog; success closes it and says so;
 * - Deleted workspaces are listed with their remaining days and can be restored.
 */
import { describe, expect, it } from 'vitest'
import { computeHomeView } from '../metadata/derives/home-view.ts'
import { runDeleteWorkspace } from '../metadata/effects/delete-workspace.ts'
import { runOpenWorkspaceDelete } from '../metadata/effects/open-workspace-delete.ts'
import { runRestoreWorkspace } from '../metadata/effects/restore-workspace.ts'
import { runConsoleRouteSync } from '../metadata/helpers/client-sync-route.ts'
import { resolveAuditVerbKey } from '../metadata/helpers/audit-verbs.ts'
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

/** Opens the dialog for `id`, with the service answering `contents`. */
function open(ui: Record<string, unknown>, id: string, contents: unknown): Promise<void> {
  return runOpenWorkspaceDelete({
    detail: { value: id },
    stores: { session: store({ locale: 'en', activeTenant: 'acme' }), ui: store(ui) },
    resources: { organization: { workspaceContents: () => Promise.resolve(contents) } }
  })
}

/** Runs the delete of workspace `shop` with `typed` as confirmation and `answer` from the service. */
async function submit(typed: string, answer: unknown = { ok: true, output: { ok: true } }) {
  /** Dialog state as the row's button leaves it, with leftovers of an earlier dialog. */
  const ui: Record<string, unknown> = { workspaceDeleteError: 'old', workspaceDeleteConfirm: 'old' }
  await open(ui, 'shop', { ok: true, output: {} })
  expect(ui).toMatchObject({
    workspaceDeleteOpen: true,
    workspaceDeleteId: 'shop',
    workspaceDeleteConfirm: '',
    workspaceDeleteError: ''
  })
  ui.workspaceDeleteConfirm = typed
  /** Session state. */
  const session: Record<string, unknown> = { locale: 'en', activeTenant: 'acme' }
  /** Sent mutations with the busy flag at send time. */
  const sent: unknown[] = []
  await runDeleteWorkspace({
    stores: { session: store(session), ui: store(ui) },
    resources: {
      catalog: {
        mutate: async (args: unknown) => {
          sent.push([args, ui.workspaceDeleting])
          return answer
        }
      }
    }
  })
  return { ui, session, sent }
}

describe('delete workspace', () => {
  it('is offered only on rows the reader administers, and never in a read-only organization', () => {
    /** Delete permission per row for a reader with `role`. */
    const rows = (role: string) =>
      computeHomeView({
        session: { activeTenant: 'acme' },
        catalog: {
          me: { tenants: [{ id: 'acme', name: 'Acme', role }] },
          workspaces: [
            { id: 'shop', title: 'Shop', can: { read: true, write: true, admin: true } },
            { id: 'ops', title: 'Ops', can: { read: true, write: true, admin: false } }
          ]
        },
        forms: {}
      }).workspaceRows.map((row) => row.canDelete)
    expect(rows('owner')).toEqual([true, false])
    expect(rows('viewer')).toEqual([false, false])
  })

  it('sends nothing until the typed id matches', async () => {
    for (const [typed, message] of [
      ['', 'workspace.deleteConfirmRequired'],
      ['Shop', 'workspace.deleteConfirmMismatch']
    ] as const) {
      const { ui, sent } = await submit(typed)
      expect(sent).toEqual([])
      expect(ui.workspaceDeleteConfirmError).toBe(tConsole('en', message))
      expect(ui.workspaceDeleteOpen).toBe(true)
    }
  })

  it('deletes, busy while it runs, then closes and says so', async () => {
    const { ui, session, sent } = await submit('shop')
    expect(sent).toEqual([
      [{ path: '/api/t/acme/w/shop/cmd/org.deleteWorkspace', payload: { confirm: 'shop' } }, true]
    ])
    expect([ui.workspaceDeleting, ui.workspaceDeleteOpen]).toEqual([false, false])
    expect(session.statusMessage).toBe(tConsole('en', 'workspace.deleted'))
  })

  it('keeps a workspace with projects and says why inside the dialog', async () => {
    const { ui } = await submit('shop', {
      ok: false,
      error: { code: 'WORKSPACE_NOT_EMPTY', message: 'the workspace still has projects' }
    })
    expect(ui.workspaceDeleteOpen).toBe(true)
    expect(ui.workspaceDeleteError).toBe(tConsole('en', 'err.workspaceNotEmpty'))
  })

  it('counts what goes along and leaves out what the workspace does not have', async () => {
    const ui: Record<string, unknown> = { workspaceDeleteContents: [{ id: 'old' }] }
    const opening = open(ui, 'shop', {
      ok: true,
      output: { keepDays: 14, deletedProjects: 2, materials: 0, presets: 1, members: 3, tokens: 0 }
    })
    expect(ui.workspaceDeleteContents).toEqual([])
    await opening
    expect(ui.workspaceDeleteKeep).toBe('You can restore it within 14 days')
    expect(ui.workspaceDeleteContents).toEqual([
      {
        id: 'deletedProjects',
        label: tConsole('en', 'workspace.holdsDeletedProjects'),
        count: '2'
      },
      { id: 'presets', label: tConsole('en', 'workspace.holdsPresets'), count: '1' },
      { id: 'members', label: tConsole('en', 'workspace.holdsMembers'), count: '3' }
    ])
  })

  it('shows no counts of another workspace when the first answer comes late', async () => {
    const ui: Record<string, unknown> = {}
    let answer: (value: unknown) => void = () => undefined
    const late = new Promise((resolve) => {
      answer = resolve
    })
    const first = open(ui, 'shop', late)
    await open(ui, 'ops', { ok: true, output: { members: 1 } })
    answer({ ok: true, output: { members: 9 } })
    await first
    expect(ui.workspaceDeleteContents).toMatchObject([{ id: 'members', count: '1' }])
  })

  it('reads as a deletion in recent activity', () => {
    /** Chinese wording of one audit command. */
    const verb = (command: string, project: boolean) =>
      tConsole('zh', resolveAuditVerbKey(command, project))
    expect(verb('org.deleteWorkspace', false)).toBe('删除了工作空间')
    expect(verb('org.updateWorkspace', false)).toBe('更新了工作空间')
    expect(verb('org.restoreWorkspace', false)).toBe('恢复了工作空间')
    expect(verb('org.deleteProject', true)).toBe('删除了项目')
  })

  it('has a named delete icon in the workspace row and a dialog submitting the delete', () => {
    /** Overview page source. */
    const page = readComposed(new URL('../metadata/pages/tenants.json', import.meta.url))
    for (const id of ['tenant-ws-delete', 'workspace-delete-dialog', 'workspace-delete-form'])
      expect(page).toContain(`"id": "${id}"`)
    expect(page).toContain('"effect": "delete-workspace"')
  })
})

describe('deleted workspaces', () => {
  it('are listed with the days left, and not in a read-only organization', () => {
    const rows = (role: string) =>
      computeHomeView({
        session: { activeTenant: 'acme', locale: 'en' },
        catalog: {
          me: { tenants: [{ id: 'acme', name: 'Acme', role }] },
          deletedWorkspaces: [{ id: 'shop', title: 'Shop', purgeInSeconds: 29 * 86400 - 5 }]
        },
        forms: {}
      }).deletedWorkspaceRows
    expect(rows('owner')).toEqual([
      {
        id: 'shop',
        title: 'Shop',
        status: tConsole('en', 'workspace.purgeIn').replace('{days}', '29')
      }
    ])
    expect(rows('viewer')).toEqual([])
  })

  it('come back through the service; a refusal shows on the page', async () => {
    const sent: unknown[] = []
    const run = async (answer: unknown) => {
      const session: Record<string, unknown> = { locale: 'en', activeTenant: 'acme' }
      await runRestoreWorkspace({
        detail: { value: 'shop' },
        stores: { session: store(session) },
        resources: {
          catalog: {
            mutate: async (args: unknown) => {
              sent.push(args)
              return answer
            }
          }
        }
      })
      return session
    }
    expect((await run({ ok: true, output: {} })).statusMessage).toBe(
      tConsole('en', 'workspace.restored')
    )
    expect(sent).toEqual([
      { path: '/api/t/acme/cmd/org.restoreWorkspace', payload: { id: 'shop' } }
    ])
    const refused = await run({ ok: false, error: { code: 'SCOPE_NOT_FOUND', message: 'x' } })
    expect(refused.errorMessage).toBe(tConsole('en', 'err.scopeNotFound'))
  })

  it('have their own card on the overview', () => {
    const page = readComposed(new URL('../metadata/pages/tenants.json', import.meta.url))
    for (const id of ['tenant-deleted-ws-panel', 'tenant-deleted-ws-restore'])
      expect(page).toContain(`"id": "${id}"`)
    expect(page).toContain('"effect": "restore-workspace"')
    expect(page).toContain('"select": "workspaceDeleteContents"')
  })
})

/** Catalog state after the route sync of `path`, with the service answering `missing`. */
async function enter(path: string, missing: boolean, catalog: Record<string, unknown> = {}) {
  /** Location of the test runtime, put back afterwards. */
  const before = Object.getOwnPropertyDescriptor(globalThis, 'location')
  Object.defineProperty(globalThis, 'location', {
    configurable: true,
    value: { pathname: path, search: '' }
  })
  try {
    runConsoleRouteSync({ session: store({}), ui: store({}), catalog: store(catalog) }, {}, {
      orgSummary: () => Promise.resolve(null),
      platformIntegrations: () => Promise.resolve(undefined),
      workspaceMissing: () => Promise.resolve(missing)
    } as never)
    await new Promise((resolve) => setTimeout(resolve, 0))
  } finally {
    if (before === undefined) Reflect.deleteProperty(globalThis, 'location')
    else Object.defineProperty(globalThis, 'location', before)
  }
  return catalog
}

describe('address of a deleted workspace', () => {
  it('is marked missing, and the mark goes when another page opens', async () => {
    const catalog = await enter('/t/acme/w/shop', true)
    expect(catalog.missingWorkspace).toBe('/t/acme/w/shop')
    await enter('/t/acme/w/ops', false, catalog)
    expect(catalog.missingWorkspace).toBe('')
    expect((await enter('/t/acme', true)).missingWorkspace).toBe('')
  })

  it('shows a notice with the way back in place of the page', () => {
    /** Shell source. */
    const shell = readComposed(new URL('../metadata/fragments/console-shell.json', import.meta.url))
    expect(shell).toContain('"id": "shell-missing-workspace"')
    expect(shell).toMatch(/"shell-content"[^]*"\$not"[^]*workspaceMissing[^]*"slot": "content"/)
  })
})
