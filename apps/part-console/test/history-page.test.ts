/**
 * Project version history journeys:
 *
 * - The page lists the project timeline (named versions, releases, restores) newest first, with a
 *   loading and an empty state;
 * - Saving a named version checks the name, sends it against the current draft version, is busy while
 *   it runs, and keeps failures inside the dialog;
 * - Restoring an entry asks first, then restores against the current draft version.
 */
import { describe, expect, it, vi } from 'vitest'
import { computeHistoryView } from '../metadata/derives/history-view.ts'
import { runHistoryOpenRestore } from '../metadata/effects/history-open-restore.ts'
import { runHistoryRestore } from '../metadata/effects/history-restore.ts'
import { runHistorySave } from '../metadata/effects/history-save.ts'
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

/** Session of a writer inside project `site` of workspace `shop` in tenant `acme`. */
function session(): Record<string, unknown> {
  return { locale: 'en', activeTenant: 'acme', activeWorkspace: 'shop', activeProject: 'site' }
}

/** Mutation request an effect sends. */
type IMutation = { readonly path: string; readonly payload: Readonly<Record<string, unknown>> }

/** Catalog double whose draft is at version 7; records mutations and the busy flag of each. */
function catalog(ui: Record<string, unknown>, busyField: string, answer: unknown) {
  /** Sent mutations with the busy flag at send time. */
  const sent: (IMutation & { readonly busy: unknown })[] = []
  return {
    sent,
    resource: {
      draftVersion: vi.fn(async () => ({ version: 7 })),
      mutate: async (args: IMutation) => {
        sent.push({ ...args, busy: ui[busyField] })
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

describe('history list', () => {
  it('shows each timeline entry with its kind, name and note', () => {
    /** View over two entries. */
    const view = computeHistoryView({
      session: { locale: 'en' },
      ui: {},
      catalog: {
        history: [
          {
            ref: 'checkpoint:cp1',
            kind: 'checkpoint',
            label: 'v1.2',
            note: { title: 'v1.2', description: 'Spring sale', author: 'u1' },
            tags: [],
            annotations: [],
            createdAt: new Date().toISOString()
          },
          {
            ref: 'release:staging#3',
            kind: 'publish',
            env: 'staging',
            note: { author: 'u1' },
            tags: [],
            annotations: [],
            createdAt: new Date().toISOString()
          }
        ],
        historyStatus: 'ready'
      }
    })
    expect(view.rows.map((row) => row.ref)).toEqual(['checkpoint:cp1', 'release:staging#3'])
    expect(view.rows[0]).toMatchObject({
      name: 'v1.2',
      title: 'Spring sale',
      kind: tConsole('en', 'history.kindCheckpoint')
    })
    expect(view.rows[1]).toMatchObject({ kind: tConsole('en', 'history.kindPublish') })
    expect(view.hasHistory).toBe(true)
  })

  it('names unnamed checkpoints by where they came from', () => {
    /** Entry of a restore checkpoint. */
    const entry = (origin: string) => ({
      ref: `checkpoint:${origin}`,
      kind: 'checkpoint',
      origin,
      note: { author: 'u1' },
      tags: [],
      annotations: [],
      createdAt: new Date().toISOString()
    })
    /** View over checkpoints of every origin. */
    const view = computeHistoryView({
      session: { locale: 'en' },
      ui: {},
      catalog: { history: ['named', 'save', 'backup', 'restore', 'merge', 'revise'].map(entry) }
    })
    expect(view.rows.map((row) => row.kind)).toEqual([
      tConsole('en', 'history.kindCheckpoint'),
      tConsole('en', 'history.originSave'),
      tConsole('en', 'history.originBackup'),
      tConsole('en', 'history.kindRestore'),
      tConsole('en', 'history.originMerge'),
      tConsole('en', 'history.originRevise')
    ])
  })

  it('says it is loading before the first answer and empty after one', () => {
    expect(
      computeHistoryView({
        session: {},
        ui: {},
        catalog: { history: [], historyStatus: 'loading' }
      })
    ).toMatchObject({ loading: true, isEmpty: false })
    expect(
      computeHistoryView({ session: {}, ui: {}, catalog: { history: [], historyStatus: 'ready' } })
    ).toMatchObject({ loading: false, isEmpty: true })
  })
})

describe('save named version', () => {
  it('refuses an empty name or one with spaces, on the field, without sending', async () => {
    for (const name of ['', 'spring sale']) {
      /** UI state with the typed name. */
      const ui: Record<string, unknown> = { saveVersionOpen: true, versionNameDraft: name }
      /** Catalog double. */
      const cat = catalog(ui, 'historySaving', { ok: true })
      await runHistorySave({
        stores: { session: store(session()), ui: store(ui) },
        resources: { catalog: cat.resource }
      })
      expect(cat.sent).toEqual([])
      expect(String(ui.versionNameError)).not.toBe('')
    }
  })

  it('saves against the current draft version, busy while it runs, then closes and says so', async () => {
    /** UI state with a valid name and a description. */
    const ui: Record<string, unknown> = {
      saveVersionOpen: true,
      versionNameDraft: 'v1.2',
      versionNoteDraft: 'Spring sale'
    }
    /** Session state. */
    const s = session()
    /** Catalog double. */
    const cat = catalog(ui, 'historySaving', { ok: true, output: { checkpoint: 'checkpoint:x' } })
    await runHistorySave({
      stores: { session: store(s), ui: store(ui) },
      resources: { catalog: cat.resource }
    })
    expect(cat.resource.draftVersion).toHaveBeenCalledWith({
      tenant: 'acme',
      workspace: 'shop',
      project: 'site'
    })
    expect(cat.sent).toEqual([
      {
        path: '/api/t/acme/w/shop/cmd/draft.checkpoint',
        payload: {
          project: 'site',
          expectedVersion: 7,
          label: 'v1.2',
          note: { title: 'v1.2', description: 'Spring sale' }
        },
        busy: true
      }
    ])
    expect(ui.historySaving).toBe(false)
    expect(ui.saveVersionOpen).toBe(false)
    expect(s.statusMessage).toBe(tConsole('en', 'history.saved'))
  })

  it('keeps the dialog open and shows a failure inside it', async () => {
    /** UI state with a valid name. */
    const ui: Record<string, unknown> = { saveVersionOpen: true, versionNameDraft: 'v1' }
    /** Catalog double answering a conflict. */
    const cat = catalog(ui, 'historySaving', {
      ok: false,
      error: { code: 'VERSION_CONFLICT', message: 'stale' }
    })
    await runHistorySave({
      stores: { session: store(session()), ui: store(ui) },
      resources: { catalog: cat.resource }
    })
    expect(ui.saveVersionOpen).toBe(true)
    expect(String(ui.historyDialogError)).not.toBe('')
  })
})

describe('restore', () => {
  it('asks first, then restores against the current draft version', async () => {
    /** UI state. */
    const ui: Record<string, unknown> = {}
    await runHistoryOpenRestore({
      detail: { value: 'checkpoint:cp1', name: 'v1.2' },
      stores: { ui: store(ui) }
    })
    expect(ui).toMatchObject({
      historyRestoreRef: 'checkpoint:cp1',
      historyRestoreName: 'v1.2',
      historyRestoreOpen: true
    })
    /** Session state. */
    const s = session()
    /** Catalog double. */
    const cat = catalog(ui, 'historyRestoring', { ok: true, output: { restore: 'checkpoint:r' } })
    await runHistoryRestore({
      stores: { session: store(s), ui: store(ui) },
      resources: { catalog: cat.resource }
    })
    expect(cat.sent).toEqual([
      {
        path: '/api/t/acme/w/shop/cmd/draft.restore',
        payload: {
          project: 'site',
          expectedVersion: 7,
          ref: 'checkpoint:cp1',
          note: { title: tConsole('en', 'history.restoreNoteTitle').replace('{name}', 'v1.2') }
        },
        busy: true
      }
    ])
    expect(ui.historyRestoreOpen).toBe(false)
    expect(s.statusMessage).toBe(tConsole('en', 'history.restored'))
  })
})

describe('history page structure', () => {
  it('submits the save dialog and confirms restores in a dialog of its own', () => {
    /** Page root. */
    const root = (
      JSON.parse(readComposed(new URL('../metadata/pages/history.json', import.meta.url))) as {
        readonly root: INode
      }
    ).root
    expect(findNode(root, 'history-save-form')?.on?.submit?.steps).toEqual([
      { effect: 'history-save' }
    ])
    expect(findNode(root, 'history-restore-confirm')?.on?.press?.steps).toEqual([
      { effect: 'history-restore' }
    ])
    // Opening the dialog forgets a name, note or error left from an earlier, cancelled save.
    expect(findNode(root, 'history-save-btn')?.on?.press?.steps).toEqual([
      { set: { store: 'ui', select: 'versionNameDraft' }, value: '' },
      { set: { store: 'ui', select: 'versionNoteDraft' }, value: '' },
      { set: { store: 'ui', select: 'versionNameError' }, value: '' },
      { set: { store: 'ui', select: 'historyDialogError' }, value: '' },
      { effect: 'open-dialog', args: { dialog: 'saveVersionOpen' } }
    ])
    // Failures inside the dialogs lead with a neutral word, not the sign-in one.
    expect(JSON.stringify(findNode(root, 'history-save-error'))).toContain(
      'console:common.alertLead'
    )
    expect(findNode(root, 'history-empty')?.when).toEqual({
      derive: 'history-view',
      select: 'isEmpty'
    })
  })
})
