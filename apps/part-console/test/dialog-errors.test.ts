/**
 * Form dialogs keep their feedback inside the dialog:
 *
 * - Each dialog's send is busy while it runs, and a refusal is shown inside the open dialog instead
 *   of in a toast hidden behind it;
 * - Missing input is named for what the dialog asks (an organization name, a workspace to grant);
 * - The grant dialog picks the workspace from the organization's workspaces;
 * - The dialogs show the refusal and disable their submit button while busy.
 */
import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { computeMembersOutboxView } from '../metadata/derives/members-outbox-view.ts'
import { runCopyProject } from '../metadata/effects/copy-project.ts'
import { runCreatePreset } from '../metadata/effects/create-preset.ts'
import { runCreateProject } from '../metadata/effects/create-project.ts'
import { runCreateTenant } from '../metadata/effects/create-tenant.ts'
import { runCreateWorkspace } from '../metadata/effects/create-workspace.ts'
import { runGrantWorkspace } from '../metadata/effects/grant-workspace.ts'
import { runSetMemberRole } from '../metadata/effects/set-member-role.ts'
import { tConsole } from '../metadata/messages/console.ts'

vi.mock('../metadata/helpers/nav.ts', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  navigateTo: () => undefined,
  saveLastTenant: () => undefined
}))

/** Store handle over a plain record. */
function store(state: Record<string, unknown>) {
  return {
    get: () => state,
    setField: (key: string, value: unknown) => {
      state[key] = value
    }
  }
}

/** Effect entry taking the shared console context. */
type IRun = (ctx: never) => Promise<void>

/** Dialog effect, with the ui and forms state of a filled dialog. */
type ICase = {
  readonly name: string
  readonly run: IRun
  readonly ui: Record<string, unknown>
  readonly forms: Record<string, unknown>
  /** Event detail, for effects that take the submitted form values. */
  readonly detail?: Readonly<Record<string, unknown>>
}

/** Every form dialog whose send goes through the shared dialog step. */
const CASES: readonly ICase[] = [
  {
    name: 'change member role',
    run: runSetMemberRole as IRun,
    ui: { selectedMemberId: 'u2', selectedMemberRole: 'admin' },
    forms: {}
  },
  {
    name: 'grant workspace',
    run: runGrantWorkspace as IRun,
    ui: { selectedMemberId: 'u2', grantWorkspaceId: 'shop', grantAccess: 'write' },
    forms: {}
  },
  {
    name: 'create preset',
    run: runCreatePreset as IRun,
    ui: {},
    forms: { presetName: 'Brand', presetId: 'brand' }
  },
  {
    name: 'create workspace',
    run: runCreateWorkspace as IRun,
    ui: {},
    forms: { newWorkspaceId: 'shop' }
  },
  {
    name: 'create organization',
    run: runCreateTenant as IRun,
    ui: {},
    forms: { newTenantName: 'Acme' }
  },
  {
    name: 'create project',
    run: runCreateProject as IRun,
    ui: {},
    forms: {},
    detail: { values: { newProjectId: 'site', newProjectWorkspace: 'shop' } }
  },
  {
    name: 'copy project',
    run: runCopyProject as IRun,
    ui: {},
    forms: { copyTargetProject: 'site2' }
  }
]

/** Runs `c` against a catalog answering `answer`; returns the stores and the busy flag at send. */
async function runCase(c: ICase, answer: unknown) {
  /** UI state. */
  const ui: Record<string, unknown> = { ...c.ui }
  /** Session state. */
  const s: Record<string, unknown> = {
    locale: 'en',
    activeTenant: 'acme',
    activeWorkspace: 'shop',
    activeProject: 'site'
  }
  /** Busy flag seen by each send. */
  const busy: unknown[] = []
  await c.run({
    detail: c.detail,
    stores: {
      session: store(s),
      ui: store(ui),
      forms: store({ ...c.forms }),
      catalog: store({ workspaces: [{ id: 'shop' }] })
    },
    resources: {
      catalog: {
        mutate: async () => {
          busy.push(ui.dialogBusy)
          return answer
        },
        refetch: async () => undefined
      }
    }
  } as never)
  return { ui, s, busy }
}

describe('form dialog sends', () => {
  it.each(CASES)('$name: busy while sending, refusal inside the dialog', async (c) => {
    const { ui, s, busy } = await runCase(c, {
      ok: false,
      status: 403,
      error: { code: 'MEMBER_EXISTS', message: 'x' }
    })
    expect(busy).toEqual([true])
    expect(ui.dialogBusy).toBe(false)
    expect(ui.dialogError).toBe(tConsole('en', 'err.memberExists'))
    expect(s.errorMessage ?? '').toBe('')
  })

  it.each(CASES)('$name: success clears the dialog error', async (c) => {
    const { ui } = await runCase(c, { ok: true, output: {} })
    expect(ui.dialogError).toBe('')
  })

  it('clears the organization name error once a name is sent', async () => {
    const { ui } = await runCase(
      { ...CASES[4]!, ui: { dialogNameError: 'old' } },
      { ok: true, output: {} }
    )
    expect(ui.dialogNameError).toBe('')
  })

  it('names the missing organization name', async () => {
    const { ui, busy } = await runCase(
      { ...CASES[4]!, forms: { newTenantName: ' ' } },
      { ok: true }
    )
    expect(busy).toEqual([])
    expect(ui.dialogNameError).toBe(tConsole('en', 'tenant.nameRequired'))
  })

  it('checks the preset name and id on their fields before sending', async () => {
    const empty = await runCase(
      { ...CASES[2]!, forms: { presetName: ' ', presetId: 'brand' } },
      { ok: true }
    )
    expect(empty.busy).toEqual([])
    expect(empty.ui.dialogNameError).toBe(tConsole('en', 'presets.nameRequired'))
    const bad = await runCase(
      { ...CASES[2]!, forms: { presetName: 'Brand', presetId: 'Brand Kit' } },
      { ok: true }
    )
    expect(bad.busy).toEqual([])
    expect(bad.ui.dialogSlugError).toBe(tConsole('en', 'presets.idInvalid'))
  })

  it('names the missing workspace of a grant', async () => {
    const { ui, busy } = await runCase(
      { ...CASES[1]!, ui: { selectedMemberId: 'u2', grantWorkspaceId: '' } },
      { ok: true }
    )
    expect(busy).toEqual([])
    expect(ui.dialogError).toBe(tConsole('en', 'member.grantWorkspaceRequired'))
  })
})

describe('grant dialog', () => {
  it('offers the organization workspaces by title', () => {
    expect(
      computeMembersOutboxView({
        session: { locale: 'en' },
        ui: {},
        catalog: { workspaces: [{ id: 'shop', title: 'Shop' }, { id: 'ops' }] }
      }).grantWorkspaceOptions
    ).toEqual([
      { id: 'shop', label: 'Shop' },
      { id: 'ops', label: 'ops' }
    ])
  })
})

/** Node of a page document with the fields the structure checks read. */
type INode = {
  readonly id: string
  readonly part?: string
  readonly on?: Readonly<Record<string, { readonly steps?: readonly unknown[] }>>
  readonly bind?: Readonly<Record<string, unknown>>
  readonly children?: readonly INode[]
}

/** Every node under `node`, depth first. */
function allNodes(node: INode, out: INode[] = []): INode[] {
  out.push(node)
  for (const child of node.children ?? []) allNodes(child, out)
  return out
}

/** Root node of metadata document `file`. */
function rootOf(file: string): INode {
  /** Parsed document. */
  const doc = JSON.parse(readFileSync(new URL(`../metadata/${file}`, import.meta.url), 'utf8')) as {
    readonly root: INode
  }
  return doc.root
}

/** Form dialogs: document, form node submitting the effect, and the submit button. */
const DIALOGS = [
  { file: 'pages/members.json', form: 'members-role-form', submit: 'members-role-submit' },
  { file: 'pages/members.json', form: 'members-grant-form', submit: 'members-grant-submit' },
  { file: 'pages/presets.json', form: 'presets-create-form', submit: 'preset-submit-btn' },
  {
    file: 'fragments/create-project-dialog.json',
    form: 'create-proj-form',
    submit: 'create-proj-submit'
  },
  { file: 'pages/workspaces-projects.json', form: 'copy-proj-form', submit: 'copy-proj-submit' },
  {
    file: 'pages/tenant-settings.json',
    form: 'settings-team-form',
    submit: 'settings-create-team-btn'
  },
  { file: 'pages/governance.json', form: 'gov-ship-form', submit: 'gov-ship-submit' },
  {
    file: 'fragments/create-tenant-dialog.json',
    form: 'create-tenant-form',
    submit: 'create-tenant-submit'
  },
  {
    file: 'fragments/console-shell.json',
    form: 'shell-create-ws-form',
    submit: 'shell-create-ws-submit'
  }
] as const

describe('form dialog structure', () => {
  it('the grant dialog picks the workspace from a list', () => {
    /** Workspace select. */
    const select = allNodes(rootOf('pages/members.json')).find(
      (n) => n.id === 'members-grant-ws-select'
    )
    expect(select?.part).toBe('shadcn:select')
    expect(select?.bind?.value).toEqual({ store: 'ui', select: 'grantWorkspaceId' })
  })

  it.each(DIALOGS)(
    '$form shows the refusal and is disabled while busy',
    ({ file, form, submit }) => {
      /** Nodes of the document. */
      const nodes = allNodes(rootOf(file))
      /** Form node. */
      const formNode = nodes.find((n) => n.id === form)
      expect(formNode).toBeDefined()
      /** Nodes inside the form. */
      const inside = allNodes(formNode!)
      expect(JSON.stringify(inside)).toContain('"select":"dialogError"')
      expect(inside.find((n) => n.id === submit)?.bind?.disabled).toEqual({
        store: 'ui',
        select: 'dialogBusy'
      })
    }
  )
})

describe('closing and leftovers', () => {
  it('keeps a dialog open while it sends', async () => {
    const { runCloseDialog } = await import('../metadata/effects/close-dialog.ts')
    /** UI state of a sending dialog. */
    const ui: Record<string, unknown> = { createPresetOpen: true, dialogBusy: true }
    await runCloseDialog({ detail: { dialog: 'createPresetOpen' }, stores: { ui: store(ui) } })
    expect(ui.createPresetOpen).toBe(true)
    ui.dialogBusy = false
    await runCloseDialog({ detail: { dialog: 'createPresetOpen' }, stores: { ui: store(ui) } })
    expect(ui.createPresetOpen).toBe(false)
  })

  it('closes a dialog that succeeded even while an unrelated toast shows', async () => {
    const { runCloseDialogIfOk } = await import('../metadata/effects/close-dialog-if-ok.ts')
    /** UI state of a dialog whose send succeeded. */
    const ui: Record<string, unknown> = { editRoleOpen: true, dialogError: '' }
    await runCloseDialogIfOk({
      detail: { dialog: 'editRoleOpen' },
      stores: { session: store({ errorMessage: 'older toast' }), ui: store(ui) }
    } as never)
    expect(ui.editRoleOpen).toBe(false)
  })

  it('drops dialog errors when the page changes', async () => {
    const { runConsoleRouteSync } = await import('../metadata/helpers/client-sync-route.ts')
    /** UI state with leftovers of a closed dialog. */
    const ui: Record<string, unknown> = {
      dialogError: 'x',
      dialogNameError: 'y',
      dialogSlugError: 'z'
    }
    runConsoleRouteSync({ session: store({}), ui: store(ui), catalog: store({}) }, {}, {} as never)
    expect([ui.dialogError, ui.dialogNameError, ui.dialogSlugError]).toEqual(['', '', ''])
  })

  it('offers only workspaces that have an id', () => {
    expect(
      computeMembersOutboxView({
        session: { locale: 'en' },
        ui: {},
        catalog: { workspaces: [{ title: 'Broken' }, { id: 'ops' }] }
      }).grantWorkspaceOptions
    ).toEqual([{ id: 'ops', label: 'ops' }])
  })

  it('sends one resend at a time, and the button says so', async () => {
    const { runInviteResend } = await import('../metadata/effects/invite-resend.ts')
    /** UI state. */
    const ui: Record<string, unknown> = { inviteResending: true }
    /** Sent mutations. */
    const sent: unknown[] = []
    await runInviteResend({
      detail: { value: 'i1' },
      stores: { session: store({ locale: 'en' }), ui: store(ui) },
      resources: { catalog: { mutate: async (a: unknown) => (sent.push(a), { ok: true }) } }
    })
    expect(sent).toEqual([])
    expect(
      allNodes(rootOf('pages/members.json')).find((n) => n.id === 'invite-resend-btn')?.bind
        ?.disabled
    ).toEqual({ store: 'ui', select: 'inviteResending' })
  })
})

describe('create project scaffold', () => {
  it('says the starter files failed instead of a plain success', async () => {
    /** Session state. */
    const s: Record<string, unknown> = {
      locale: 'en',
      activeTenant: 'acme',
      activeWorkspace: 'shop'
    }
    /** Answers in call order: project created, scaffold refused. */
    const answers: unknown[] = [
      { ok: true },
      { ok: false, error: { code: 'X', message: 'disk full' } }
    ]
    await runCreateProject({
      detail: { values: { newProjectId: 'site', newProjectWorkspace: 'shop' } },
      stores: {
        session: store(s),
        ui: store({}),
        catalog: store({ workspaces: [{ id: 'shop' }] })
      },
      resources: {
        catalog: { mutate: async () => answers.shift(), refetch: async () => undefined }
      }
    } as never)
    expect(s.statusMessage).toBe('')
    expect(String(s.errorMessage)).toContain(tConsole('en', 'project.scaffoldFailed'))
    expect(s.activeProject).toBe('site')
  })
})

describe('page change after an action', () => {
  it('keeps the failure the action carries to the new page, and clears it otherwise', async () => {
    const { runConsoleRouteSync } = await import('../metadata/helpers/client-sync-route.ts')
    /** Session after a project was created but its starter files failed. */
    const carried: Record<string, unknown> = { statusMessage: '', errorMessage: 'no files' }
    runConsoleRouteSync(
      { session: store(carried), ui: store({}), catalog: store({}) },
      {},
      {} as never,
      { preserveStatus: true }
    )
    expect(carried.errorMessage).toBe('no files')
    /** Session with an error left from an earlier page. */
    const stale: Record<string, unknown> = { statusMessage: '', errorMessage: 'old' }
    runConsoleRouteSync(
      { session: store(stale), ui: store({}), catalog: store({}) },
      {},
      {} as never
    )
    expect(stale.errorMessage).toBe('')
  })
})

describe('workspace dialog', () => {
  it('drops a refusal about the old name once the name changes', async () => {
    const { runWsTitleChange } = await import('../metadata/effects/ws-title-change.ts')
    /** UI state after the service refused the name as taken. */
    const ui: Record<string, unknown> = { dialogError: 'taken', slugTouched: false }
    await runWsTitleChange({
      detail: { value: 'Shop 2' },
      stores: { ui: store(ui), forms: store({}) }
    })
    expect(ui.dialogError).toBe('')
  })
})
