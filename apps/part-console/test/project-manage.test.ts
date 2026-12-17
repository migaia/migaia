/**
 * Archiving, deleting and restoring projects from the workspace page:
 *
 * - Each project card has a Manage action that opens one dialog for that project;
 * - Archive and unarchive run at once; delete asks for the project id first, is busy while it runs
 *   and keeps failures inside the dialog;
 * - Archived projects and projects waiting for purge are listed apart, each with the action that
 *   brings it back.
 */
import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { computeHomeView } from '../metadata/derives/home-view.ts'
import { computeWorkspaceView } from '../metadata/derives/workspace-view.ts'
import { runProjectArchive } from '../metadata/effects/project-archive.ts'
import { runProjectDelete } from '../metadata/effects/project-delete.ts'
import { runProjectOpenManage } from '../metadata/effects/project-open-manage.ts'
import { runProjectRestore } from '../metadata/effects/project-restore.ts'
import { tConsole } from '../metadata/messages/console.ts'
import {
  fetchShelvedProjects,
  fetchWeekActivity,
  fetchWeekBuilds
} from '../metadata/resources/catalog.ts'

/** Store handle over a plain record. */
function store(state: Record<string, unknown>) {
  return {
    get: () => state,
    setField: (key: string, value: unknown) => {
      state[key] = value
    }
  }
}

/** Session inside workspace `shop` of tenant `acme`. */
function session(): Record<string, unknown> {
  return { locale: 'en', activeTenant: 'acme', activeWorkspace: 'shop' }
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
        sent.push({ ...args, busy: ui.projectManageBusy })
        return answer
      }
    }
  }
}

/** Node of a page document with the fields the structure checks read. */
type INode = {
  readonly id: string
  readonly when?: unknown
  readonly on?: Readonly<Record<string, { readonly steps?: readonly unknown[] }>>
  readonly bind?: Readonly<Record<string, unknown>>
  readonly template?: { readonly rows?: unknown }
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

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('shelved projects', () => {
  it('reads archived projects and projects waiting for purge, tagged by shelf', async () => {
    /** Requests the relay received. */
    const bodies: unknown[] = []
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
      /** Request body. */
      const body = (JSON.parse(String(init.body)) as { readonly input: Record<string, unknown> })
        .input
      bodies.push(body)
      /** Items of the answer. */
      const items =
        body.deleted === true
          ? [{ id: 'old', title: 'Old', deleted: true, purgeInSeconds: 3 * 86400 }]
          : [
              { id: 'site', title: 'Site', archived: false },
              { id: 'blog', title: 'Blog', archived: true }
            ]
      return new Response(JSON.stringify({ ok: true, output: { items } }), { status: 200 })
    })
    /** Shelved projects. */
    const shelved = await fetchShelvedProjects({ tenant: 'acme', workspace: 'shop' })
    expect(bodies).toEqual([{ includeArchived: true }, { deleted: true }])
    expect(shelved).toEqual([
      { id: 'blog', title: 'Blog', archived: true, shelf: 'archived' },
      { id: 'old', title: 'Old', deleted: true, purgeInSeconds: 3 * 86400, shelf: 'deleted' }
    ])
  })

  it('lists them with what brings each back', () => {
    /** View over one archived and one deleted project. */
    const view = computeWorkspaceView({
      session: session(),
      ui: {},
      catalog: {
        projects: [],
        shelvedProjects: [
          { id: 'blog', title: 'Blog', shelf: 'archived' },
          { id: 'old', title: 'Old', shelf: 'deleted', purgeInSeconds: 3 * 86400 }
        ]
      }
    })
    expect(view.hasShelved).toBe(true)
    expect(view.shelvedRows).toEqual([
      {
        id: 'blog',
        title: 'Blog',
        shelf: 'archived',
        status: tConsole('en', 'project.shelfArchived'),
        actionLabel: tConsole('en', 'project.unarchive'),
        canRestore: false
      },
      {
        id: 'old',
        title: 'Old',
        shelf: 'deleted',
        status: tConsole('en', 'project.shelfDeleted').replace('{days}', '3'),
        actionLabel: tConsole('en', 'project.restore'),
        canRestore: false
      }
    ])
  })
})

describe('manage dialog', () => {
  it('opens for the chosen project with a clean form', async () => {
    /** UI state with leftovers of an earlier dialog. */
    const ui: Record<string, unknown> = {
      projectDeleteConfirm: 'x',
      projectDeleteConfirmError: 'e',
      projectManageError: 'e'
    }
    await runProjectOpenManage({
      detail: { value: 'site', name: 'Site' },
      stores: { ui: store(ui) }
    })
    expect(ui).toMatchObject({
      projectManageId: 'site',
      projectManageTitle: 'Site',
      projectDeleteConfirm: '',
      projectDeleteConfirmError: '',
      projectManageError: '',
      projectManageOpen: true
    })
  })

  it('archives the project, busy while it runs, then closes and says so', async () => {
    /** UI state of an open dialog. */
    const ui: Record<string, unknown> = { projectManageId: 'site', projectManageOpen: true }
    /** Session state. */
    const s = session()
    /** Catalog double. */
    const cat = catalog(ui, { ok: true, output: { project: { id: 'site' } } })
    await runProjectArchive({
      stores: { session: store(s), ui: store(ui) },
      resources: { catalog: cat.resource }
    })
    expect(cat.sent).toEqual([
      {
        path: '/api/t/acme/w/shop/cmd/org.archiveProject',
        payload: { project: 'site' },
        busy: true
      }
    ])
    expect(ui.projectManageBusy).toBe(false)
    expect(ui.projectManageOpen).toBe(false)
    expect(s.statusMessage).toBe(tConsole('en', 'project.archived'))
  })

  it('asks for the project id before deleting and refuses another one on the field', async () => {
    for (const typed of ['', 'Site']) {
      /** UI state with the typed confirmation. */
      const ui: Record<string, unknown> = {
        projectManageId: 'site',
        projectManageOpen: true,
        projectDeleteConfirm: typed
      }
      /** Catalog double. */
      const cat = catalog(ui, { ok: true })
      await runProjectDelete({
        stores: { session: store(session()), ui: store(ui) },
        resources: { catalog: cat.resource }
      })
      expect(cat.sent).toEqual([])
      expect(String(ui.projectDeleteConfirmError)).not.toBe('')
    }
  })

  it('deletes, then closes and says when the project is purged', async () => {
    /** UI state with the right id typed. */
    const ui: Record<string, unknown> = {
      projectManageId: 'site',
      projectManageOpen: true,
      projectDeleteConfirm: 'site'
    }
    /** Session state. */
    const s = session()
    /** Catalog double. */
    const cat = catalog(ui, {
      ok: true,
      output: { project: { id: 'site' }, purgeInSeconds: 30 * 86400 }
    })
    await runProjectDelete({
      stores: { session: store(s), ui: store(ui) },
      resources: { catalog: cat.resource }
    })
    expect(cat.sent).toEqual([
      {
        path: '/api/t/acme/w/shop/cmd/org.deleteProject',
        payload: { project: 'site', confirm: 'site' },
        busy: true
      }
    ])
    expect(ui.projectManageOpen).toBe(false)
    expect(s.statusMessage).toBe(tConsole('en', 'project.deleted').replace('{days}', '30'))
  })

  it('keeps a failure inside the dialog', async () => {
    /** UI state with the right id typed. */
    const ui: Record<string, unknown> = {
      projectManageId: 'site',
      projectManageOpen: true,
      projectDeleteConfirm: 'site'
    }
    /** Catalog double answering a refusal. */
    const cat = catalog(ui, { ok: false, error: { code: 'AUTH_FORBIDDEN', message: 'no' } })
    await runProjectDelete({
      stores: { session: store(session()), ui: store(ui) },
      resources: { catalog: cat.resource }
    })
    expect(ui.projectManageOpen).toBe(true)
    expect(ui.projectManageError).toBe(tConsole('en', 'err.forbidden'))
  })
})

describe('bring back', () => {
  it('unarchives an archived project and restores a deleted one', async () => {
    for (const [shelf, command, message] of [
      ['archived', 'org.unarchiveProject', 'project.unarchived'],
      ['deleted', 'org.restoreProject', 'project.restored']
    ] as const) {
      /** UI state. */
      const ui: Record<string, unknown> = {}
      /** Session state. */
      const s = session()
      /** Catalog double. */
      const cat = catalog(ui, { ok: true, output: { project: { id: 'old' } } })
      await runProjectRestore({
        detail: { value: 'old', shelf },
        stores: { session: store(s) },
        resources: { catalog: cat.resource }
      })
      expect(cat.sent.map((m) => [m.path, m.payload])).toEqual([
        [`/api/t/acme/w/shop/cmd/${command}`, { project: 'old' }]
      ])
      expect(s.statusMessage).toBe(tConsole('en', message))
    }
  })
})

describe('workspace page structure', () => {
  it('adds Manage to each card, the manage dialog and the shelved list', () => {
    /** Page root. */
    const root = (
      JSON.parse(
        readFileSync(new URL('../metadata/pages/workspace.json', import.meta.url), 'utf8')
      ) as { readonly root: INode }
    ).root
    expect(findNode(root, 'workspace-project-manage-btn')?.on?.press?.steps).toEqual([
      {
        effect: 'project-open-manage',
        args: { value: { $item: 'id' }, name: { $item: 'title' } }
      }
    ])
    expect(findNode(root, 'workspace-manage-archive')?.on?.press?.steps).toEqual([
      { effect: 'project-archive' }
    ])
    expect(findNode(root, 'workspace-manage-delete-form')?.on?.submit?.steps).toEqual([
      { effect: 'project-delete' }
    ])
    expect(findNode(root, 'workspace-manage-delete-submit')?.bind?.disabled).toEqual({
      store: 'ui',
      select: 'projectManageBusy'
    })
    expect(JSON.stringify(findNode(root, 'workspace-manage-error'))).toContain(
      'console:common.alertLead'
    )
    expect(findNode(root, 'workspace-shelved-list')?.template?.rows).toEqual({
      derive: 'workspace-view',
      select: 'shelvedRows'
    })
    expect(findNode(root, 'workspace-shelved-action')?.on?.press?.steps).toEqual([
      { effect: 'project-restore', args: { value: { $item: 'id' }, shelf: { $item: 'shelf' } } }
    ])
  })
})

describe('project card status', () => {
  it('names the preset the project was made from instead of a made-up health', () => {
    /** View over one project with a preset and one without. */
    const view = computeWorkspaceView({
      session: session(),
      ui: {},
      catalog: {
        projects: [
          { id: 'site', title: 'Site', preset: { id: 'starter', version: 2 } },
          { id: 'blank', title: 'Blank' }
        ]
      }
    })
    expect(view.projectRows.map((row) => [row.statusLabel, row.statusTone])).toEqual([
      ['starter · v2', 'neutral'],
      [tConsole('en', 'project.presetNone'), 'neutral']
    ])
  })
})

describe('organization overview workspace table', () => {
  it('counts the projects of every workspace and claims no health', async () => {
    const { buildWsHealth } = await import('../metadata/helpers/ws-health.ts')
    /** Table over three workspaces, with the organization's projects of all of them. */
    const table = buildWsHealth(
      [
        { id: 'shop', title: 'Shop' },
        { id: 'ops', title: 'Ops' },
        { id: 'lab', title: 'Lab' }
      ],
      [{ workspace: 'shop' }, { workspace: 'ops' }, { workspace: 'shop' }],
      'acme',
      'en'
    )
    expect(table.rows.map((row) => [row.id, row.projectCount])).toEqual([
      ['shop', '2'],
      ['ops', '1'],
      ['lab', '0']
    ])
    expect(table.columns.map((col) => col.id)).not.toContain('statusLabel')
  })
})

describe('who may manage', () => {
  it('offers Manage and the shelf action only where the project allows them', () => {
    /** View over projects with and without archive or delete rights. */
    const view = computeWorkspaceView({
      session: session(),
      ui: {},
      catalog: {
        projects: [
          { id: 'a', title: 'A', can: { archive: true, delete: false } },
          { id: 'b', title: 'B', can: { archive: false, delete: false } }
        ],
        shelvedProjects: [
          { id: 'c', title: 'C', shelf: 'archived', can: { archive: true, delete: false } },
          { id: 'd', title: 'D', shelf: 'deleted', can: { archive: true, delete: false } }
        ]
      }
    })
    expect(view.projectRows.map((row) => row.canManage)).toEqual([true, false])
    expect(view.shelvedRows.map((row) => row.canRestore)).toEqual([true, false])
    /** Page root. */
    const root = (
      JSON.parse(
        readFileSync(new URL('../metadata/pages/workspace.json', import.meta.url), 'utf8')
      ) as { readonly root: INode }
    ).root
    expect(findNode(root, 'workspace-project-manage-btn')?.when).toEqual({ $item: 'canManage' })
    expect(findNode(root, 'workspace-shelved-action')?.when).toEqual({ $item: 'canRestore' })
  })
})

describe('workspace activity', () => {
  it("lists only the workspace's own audit entries", () => {
    /** View of workspace `shop` over audit entries of two workspaces. */
    const view = computeWorkspaceView({
      session: session(),
      ui: {},
      catalog: {
        projects: [],
        audit: [
          { id: 'a1', action: 'create', workspace: 'platform', target: 'editor' },
          { id: 'a2', action: 'create', workspace: 'shop', target: 'site' }
        ]
      }
    })
    expect(view.recentActivity.map((item) => item.id)).toEqual(['a2'])
  })
})

describe('organization builds this week', () => {
  it("reads the organization's builds of the last seven days from its audit log", async () => {
    /** Requests the stubbed service received. */
    const calls: { readonly url: string; readonly body: Record<string, unknown> }[] = []
    vi.stubGlobal('fetch', async (url: string, init: { readonly body: string }) => {
      calls.push({ url, body: JSON.parse(init.body) as Record<string, unknown> })
      return new Response(JSON.stringify({ ok: true, output: { items: [{ id: 'b1' }] } }), {
        status: 200
      })
    })
    /** Fixed clock: seven days before it is the window start. */
    const now = Date.parse('2026-12-10T12:00:00.000Z')
    expect(await fetchWeekBuilds({ tenant: 'acme' }, now)).toEqual([{ id: 'b1' }])
    expect(calls).toHaveLength(1)
    expect(calls[0]?.url).toBe('/api/t/acme/cmd/audit.list')
    expect(calls[0]?.body).toMatchObject({
      input: { command: 'delivery.build', from: '2026-12-03T12:00:00.000Z', limit: 200 }
    })
  })

  it('counts accepted builds, and shows a full page as a lower bound', () => {
    /** Overview stat value for a list of week builds. */
    const stat = (weekBuilds: readonly unknown[]): string | number | undefined =>
      computeHomeView({ session: {}, ui: {}, catalog: { weekBuilds }, forms: {} }).stats.find(
        (item) => item.id === 'builds'
      )?.value
    expect(stat([{ outcome: 'ok' }, { outcome: 'rejected' }, { outcome: 'ok' }])).toBe('2')
    expect(stat(Array.from({ length: 200 }, () => ({ outcome: 'ok' })))).toBe('200+')
  })
})

describe('organization activity this week', () => {
  it("reads the organization's audit entries of the last seven days", async () => {
    /** Requests the stubbed service received. */
    const calls: { readonly url: string; readonly body: Record<string, unknown> }[] = []
    vi.stubGlobal('fetch', async (url: string, init: { readonly body: string }) => {
      calls.push({ url, body: JSON.parse(init.body) as Record<string, unknown> })
      return new Response(JSON.stringify({ ok: true, output: { items: [{ id: 'e1' }] } }), {
        status: 200
      })
    })
    /** Fixed clock: seven days before it is the window start. */
    const now = Date.parse('2026-12-10T12:00:00.000Z')
    expect(await fetchWeekActivity({ tenant: 'acme' }, now)).toEqual([{ id: 'e1' }])
    expect(calls).toHaveLength(1)
    expect(calls[0]?.url).toBe('/api/t/acme/cmd/audit.list')
    expect(calls[0]?.body).toEqual({ input: { from: '2026-12-03T12:00:00.000Z', limit: 200 } })
  })

  it('counts every shown activity of the week, not the length of the recent list', () => {
    /** Overview stats for a week of audit entries; the recent list shows at most six. */
    const stats = (weekActivity: readonly unknown[]) =>
      computeHomeView({ session: { locale: 'en' }, ui: {}, catalog: { weekActivity }, forms: {} })
        .stats
    /** Stat of the week's activity. */
    const stat = (weekActivity: readonly unknown[]) =>
      stats(weekActivity).find((item) => item.id === 'activity')
    /** Nine accepted creations, one rejected and one quiet editor ticket redemption. */
    const week = [
      ...Array.from({ length: 9 }, (_, i) => ({
        id: `c${i}`,
        command: 'org.createProject',
        outcome: 'ok'
      })),
      { id: 'r', command: 'org.createProject', outcome: 'rejected' },
      { id: 'q', command: 'editor.redeem', outcome: 'ok' }
    ]
    expect(stat(week)?.value).toBe('9')
    expect(stat(week)?.label).toBe('Activity this week')
    expect(stat(Array.from({ length: 200 }, () => ({ outcome: 'ok' })))?.value).toBe('200+')
  })
})
