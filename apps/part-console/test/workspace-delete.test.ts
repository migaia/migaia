/**
 * Deleting a workspace from the organization overview:
 *
 * - Only rows the service lets the reader administer offer it;
 * - The dialog asks for the workspace id and sends nothing until it matches;
 * - A refusal stays inside the dialog; success closes it and says so.
 */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { computeHomeView } from '../metadata/derives/home-view.ts'
import { runDeleteWorkspace } from '../metadata/effects/delete-workspace.ts'
import { runOpenWorkspaceDelete } from '../metadata/effects/open-workspace-delete.ts'
import { runConsoleRouteSync } from '../metadata/helpers/client-sync-route.ts'
import { resolveAuditVerbKey } from '../metadata/helpers/audit-verbs.ts'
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

/** Runs the delete of workspace `shop` with `typed` as confirmation and `answer` from the service. */
async function submit(typed: string, answer: unknown = { ok: true, output: { ok: true } }) {
  /** Dialog state as the row's button leaves it, with leftovers of an earlier dialog. */
  const ui: Record<string, unknown> = { workspaceDeleteError: 'old', workspaceDeleteConfirm: 'old' }
  await runOpenWorkspaceDelete({ detail: { value: 'shop' }, stores: { ui: store(ui) } })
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

  it('reads as a deletion in recent activity', () => {
    /** Chinese wording of one audit command. */
    const verb = (command: string, project: boolean) =>
      tConsole('zh', resolveAuditVerbKey(command, project))
    expect(verb('org.deleteWorkspace', false)).toBe('删除了工作空间')
    expect(verb('org.updateWorkspace', false)).toBe('更新了工作空间')
    expect(verb('org.deleteProject', true)).toBe('删除了项目')
  })

  it('has a named delete icon in the workspace row and a dialog submitting the delete', () => {
    /** Overview page source. */
    const page = readFileSync(new URL('../metadata/pages/tenants.json', import.meta.url), 'utf8')
    for (const id of ['tenant-ws-delete', 'workspace-delete-dialog', 'workspace-delete-form'])
      expect(page).toContain(`"id": "${id}"`)
    expect(page).toContain('"effect": "delete-workspace"')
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
    const shell = readFileSync(
      new URL('../metadata/fragments/console-shell.json', import.meta.url),
      'utf8'
    )
    expect(shell).toContain('"id": "shell-missing-workspace"')
    expect(shell).toMatch(/"shell-content"[^]*"\$not"[^]*workspaceMissing[^]*"slot": "content"/)
  })
})
