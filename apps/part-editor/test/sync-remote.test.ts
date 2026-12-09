/**
 * Another author (an agent through the catalog MCP) edits the project while a human has the editor
 * open. The editor checks the catalog revision; on a new one it reloads the state and the open
 * page, and drops a selection the change removed. It leaves the state alone when the revision is
 * unchanged, when the project has no catalog revision (local dev), and while the human's own page
 * write is still pending, so a remote reload never replaces a draft not yet saved. The revision the
 * open page was reloaded at becomes the base of later page writes, so the server can refuse a write
 * based on a page another author changed since. An open layout tree is reloaded from its layout
 * unit, and the code panel is read again for the node the inspector now shows.
 */
import { describe, expect, it } from 'vitest'
import { syncRemote } from '../metadata/effects/sync-remote.ts'
import { draftWriteOrder } from '../metadata/helpers/draft-write-order.ts'

/** Minimal store holding `value`. */
class Box<T> {
  /** Current value. */
  value: T
  /** Creates a store holding `value`. */
  constructor(value: T) {
    this.value = value
  }
  /** Current value. */
  get(): T {
    return this.value
  }
  /** Replaces the value with `fn(value)`. */
  update(fn: (value: T) => T): void {
    this.value = fn(this.value)
  }
}

/** Page as loaded before the remote edit: the human selected `old-text`. */
const PAGE = {
  id: 'home',
  route: '/',
  root: { id: 'root', part: 'stack', children: [{ id: 'old-text', part: 'text' }] }
}

/** Same page after the agent replaced `old-text` with `agent-text`. */
const AGENT_PAGE = {
  id: 'home',
  route: '/',
  root: { id: 'root', part: 'stack', children: [{ id: 'agent-text', part: 'text' }] }
}

/** Runs `syncRemote` against stub stores and a stub dev server. */
async function run(options: {
  readonly stateRev?: number
  readonly remoteRev?: number
  readonly writing?: boolean
  /** Revision the open page was adopted at; the state revision when unset. */
  readonly adopted?: number
  /** Page the server reports; the agent-edited page when unset. */
  readonly serverPage?: unknown
  /** Page open in the draft; the home page when unset. */
  readonly openPage?: { readonly id: string; readonly root: unknown }
  /** Units the server reports. */
  readonly units?: readonly unknown[]
  /**
   * Page the human's own edit puts in the draft while the state is being read; its write also
   * finishes before the read answers.
   */
  readonly editDuringReload?: unknown
}) {
  /** Dev-server calls in order. */
  const calls: string[] = []
  /** Project store. */
  const project = new Box({
    projectId: 'acme/shop',
    state: { rev: options.stateRev, pages: [PAGE] } as Record<string, unknown>,
    codeData: { code: 'old code' } as unknown
  })
  /** Draft store: the home page open with `old-text` selected. */
  const draft = new Box({
    page: (options.openPage ?? PAGE) as unknown,
    selected: 'old-text' as string | undefined,
    selectedIds: ['old-text'] as readonly string[],
    past: [{ id: 'home' }] as readonly unknown[],
    future: [] as readonly unknown[],
    i18nPast: [null] as readonly unknown[],
    i18nFuture: [] as readonly unknown[]
  })
  await syncRemote({
    stores: { project, draft },
    resources: {
      'dev-server': {
        adoptedRevision: async () => (
          calls.push('adoptedRevision'),
          { rev: 'adopted' in options ? options.adopted : options.stateRev }
        ),
        adoptRevision: async (args: { readonly rev: number }) => {
          calls.push(`adopt:${args.rev}`)
        },
        remoteRevision: async () => (calls.push('remoteRevision'), { rev: options.remoteRev }),
        isWriting: () => (calls.push('isWriting'), options.writing === true),
        getState: async () => (
          calls.push('getState'),
          options.editDuringReload !== undefined &&
            draft.update((d) => ({ ...d, page: options.editDuringReload })),
          {
            rev: options.remoteRev,
            pages: [options.serverPage ?? AGENT_PAGE],
            ...(options.units === undefined ? {} : { units: options.units })
          }
        ),
        getNodeCode: async (args: { readonly pageId: string; readonly nodeId: string }) => (
          calls.push(`code:${args.pageId}/${args.nodeId}`),
          { code: `code of ${args.nodeId}` }
        )
      }
    }
  } as never)
  return { calls, project: project.value, draft: draft.value }
}

describe('remote edits reach an open editor', () => {
  it('reloads state and the open page on a new catalog revision', async () => {
    /** Result of one sync. */
    const out = await run({ stateRev: 3, remoteRev: 4 })
    expect(out.project.state).toMatchObject({ rev: 4, pages: [AGENT_PAGE] })
    expect(out.draft.page).toEqual(AGENT_PAGE)
    expect(out.draft.selected).toBeUndefined()
    expect(out.draft.selectedIds).toEqual([])
  })

  it('adopts the reloaded revision as the base of later page writes', async () => {
    expect((await run({ stateRev: 3, remoteRev: 4 })).calls).toContain('adopt:4')
  })

  it('reloads the open page when only the state, not the page, moved to the new revision', async () => {
    /** Result of one sync after another effect reloaded the state without the page. */
    const out = await run({ stateRev: 4, adopted: 3, remoteRev: 4 })
    expect(out.draft.page).toEqual(AGENT_PAGE)
    expect(out.calls).toContain('adopt:4')
  })

  it('drops undo history the agent edit made stale, so undo cannot write it back', async () => {
    /** Result of one sync. */
    const out = await run({ stateRev: 3, remoteRev: 4 })
    expect([out.draft.past, out.draft.i18nPast]).toEqual([[], []])
  })

  it('keeps undo history when the open page is unchanged (a write of the human)', async () => {
    /** Result of one sync where the server page equals the draft. */
    const out = await run({ stateRev: 3, remoteRev: 4, serverPage: structuredClone(PAGE) })
    expect(out.draft.past).toEqual([{ id: 'home' }])
    expect(out.draft.selected).toBe('old-text')
  })

  it('reads the code panel again for the node the inspector shows after the reload', async () => {
    /** Result of one sync that removed the selected node. */
    const out = await run({ stateRev: 3, remoteRev: 4 })
    expect(out.calls).toContain('code:home/root')
    expect(out.project.codeData).toEqual({ code: 'code of root' })
  })

  it('reloads an open layout tree from its layout unit', async () => {
    /** Layout tree after the agent added a region. */
    const root = { id: 'grid', part: 'layout-grid', children: [{ id: 'side', part: 'region' }] }
    /** Result of one sync with the layout designer open. */
    const out = await run({
      stateRev: 3,
      remoteRev: 4,
      openPage: { id: 'layout:main', root: { id: 'grid', part: 'layout-grid' } },
      units: [{ kind: 'layout', id: 'main', config: { root } }]
    })
    expect(out.draft.page).toEqual({ id: 'layout:main', root })
  })

  it('does nothing when the revision is unchanged', async () => {
    /** Result of one sync. */
    const out = await run({ stateRev: 3, remoteRev: 3 })
    expect(out.calls).toEqual(['adoptedRevision', 'remoteRevision'])
    expect(out.draft.page).toBe(PAGE)
  })

  it('does not check a project without a catalog revision', async () => {
    expect((await run({ remoteRev: 4 })).calls).toEqual([])
  })

  it('keeps a human edit made while the state was being read', async () => {
    /** Draft page holding the human's edit. */
    const edited = {
      ...PAGE,
      root: { ...PAGE.root, children: [{ id: 'old-text', part: 'text', props: { text: 'hi' } }] }
    }
    /** Result of a sync whose read answers with the page from before the edit. */
    const out = await run({ stateRev: 3, remoteRev: 4, serverPage: PAGE, editDuringReload: edited })
    expect(out.draft.page).toBe(edited)
    expect(out.calls).not.toContain('adopt:4')
  })

  it('keeps a pending human draft', async () => {
    /** Result of one sync while a page write is pending. */
    const out = await run({ stateRev: 3, remoteRev: 4, writing: true })
    expect(out.calls).not.toContain('getState')
    expect(out.draft.page).toBe(PAGE)
    expect(out.draft.selected).toBe('old-text')
  })

  it('leaves the page to a server edit still landing in the write order', async () => {
    // An inserted node lands with its selection; a reload in between would show the node while
    // the previous node is still selected.
    /** Lets the queued edit finish. */
    const landing = Promise.withResolvers<void>()
    /** Server edit that is still landing. */
    const edit = draftWriteOrder.run(() => landing.promise)
    /** Result of one sync while the edit lands. */
    const out = await run({ stateRev: 3, remoteRev: 4 })
    landing.resolve()
    await edit
    expect(out.calls).not.toContain('getState')
    expect(out.draft.page).toBe(PAGE)
  })
})
