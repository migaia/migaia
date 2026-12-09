/**
 * A messages unit holds the texts of the app in each language. The Data tab shows it as a table:
 * one row per key with its Chinese and English text. Editing a text writes that key, adding a row
 * writes a new key, and the table refuses a key that is empty, malformed or already there.
 */
import { describe, expect, it } from 'vitest'
import { computeMessagesView } from '../metadata/derives/messages-view.ts'
import { computeToastView } from '../metadata/derives/toast-view.ts'
import { messageEdit } from '../metadata/effects/message-edit.ts'
import { initial as uiInitial } from '../metadata/stores/ui.ts'
import type { IUiState } from '../metadata/stores/ui.ts'
import type { IState } from '../metadata/types.ts'

/** Project with one messages unit of two keys. */
const STATE = {
  units: [
    {
      kind: 'messages',
      id: 'common',
      path: 'messages/common.ts',
      config: {
        kind: 'messages',
        defaultLocale: 'zh',
        catalogs: {
          zh: { 'hero.title': '欢迎', 'hero.cta': '开始' },
          en: { 'hero.title': 'Welcome' }
        }
      }
    },
    { kind: 'store', id: 'cart', path: 'stores/cart.ts', config: { kind: 'store' } }
  ],
  storeShapes: {}
} as unknown as IState

/** Table view of unit `kind`:`id`. */
function viewOf(kind: string, id: string, ui: Partial<IUiState> = {}) {
  return computeMessagesView({
    project: { projectId: 'p', projects: [], state: STATE },
    ui: { ...(uiInitial as IUiState), locale: 'en', unitConfigKind: kind, unitConfigId: id, ...ui }
  })
}

/** Runs the effect; returns the edit commands sent and the UI state after it. */
async function run(detail: unknown, start: Partial<IUiState> = {}, ok = true) {
  /** Commands sent. */
  const sent: Record<string, unknown>[] = []
  let ui: IUiState = { ...(uiInitial as IUiState), locale: 'en', ...start }
  await messageEdit({
    detail,
    stores: {
      ui: {
        get: () => ui,
        update: (change: (s: IUiState) => IUiState) => {
          ui = change(ui)
        }
      },
      project: {
        get: () => ({ projectId: 'p', state: STATE }),
        update: () => undefined
      }
    },
    resources: {
      'dev-server': {
        runEditCommand: async (args: Record<string, unknown>) => {
          sent.push(args)
          return ok ? { ok: true } : { ok: false, error: 'disk full' }
        },
        getState: async () => STATE
      }
    }
  } as never)
  return { sent, ui }
}

describe('messages table view', () => {
  it('lists every key with its texts, a missing text shown empty', () => {
    const view = viewOf('messages', 'common')
    expect(view.hasTable).toBe(true)
    expect(view.rows.map((r) => [r.key, r.zh, r.en])).toEqual([
      ['hero.title', '欢迎', 'Welcome'],
      ['hero.cta', '开始', '']
    ])
    expect(view.rows[1]?.enLabel).toBe('English hero.cta')
  })

  it('shows no table for other unit kinds', () => {
    expect(viewOf('store', 'cart').hasTable).toBe(false)
  })

  it('narrows the rows to keys or texts matching the filter', () => {
    expect(viewOf('messages', 'common', { messageFilter: 'welc' }).rows.map((r) => r.key)).toEqual([
      'hero.title'
    ])
  })
})

describe('messages table edits', () => {
  it('writes the texts of one key to its unit', async () => {
    const { sent, ui } = await run({
      op: 'set',
      unitId: 'common',
      key: 'hero.cta',
      zh: '开始',
      en: 'Start'
    })
    expect(sent).toEqual([
      {
        project: 'p',
        command: 'set-i18n-text',
        payload: { unitId: 'common', key: 'hero.cta', values: { zh: '开始', en: 'Start' } }
      }
    ])
    expect(ui.toast.tone).toBe('ok')
  })

  it('adds the typed key with empty texts and clears the typed key', async () => {
    const { sent, ui } = await run(
      { op: 'add', unitId: 'common' },
      { messageNewKey: ' cart.empty ' }
    )
    expect(sent[0]?.payload).toEqual({
      unitId: 'common',
      key: 'cart.empty',
      values: { zh: '', en: '' }
    })
    expect(ui.messageNewKey).toBe('')
  })

  it('refuses an empty, malformed or existing key without writing', async () => {
    for (const key of ['', 'has space', 'hero.title']) {
      const { sent, ui } = await run({ op: 'add', unitId: 'common' }, { messageNewKey: key })
      expect(sent).toEqual([])
      expect(ui.messageError).not.toBe('')
    }
  })

  it('says why a write failed', async () => {
    const { ui } = await run(
      { op: 'set', unitId: 'common', key: 'hero.cta', zh: 'a', en: 'b' },
      {},
      false
    )
    // A refusal toast uses the toast stack's refusal tone, so it is styled and timed like others.
    expect(ui.toast.tone).toBe('danger')
    expect(computeToastView({ ui }).toasts[0]?.durationMs).toBeGreaterThan(0)
    expect(ui.toast.message).toContain('disk full')
  })

  it('keeps the typed text of a failed write so it can be saved again', async () => {
    /** Text typed into the English cell of `hero.cta`. */
    const typed = { unitId: 'common', key: 'hero.cta', lang: 'en', text: 'Buy now' }
    const { ui } = await run(
      { op: 'set', unitId: 'common', key: 'hero.cta', zh: 'a', en: 'Buy now' },
      { messageDraft: typed },
      false
    )
    expect(ui.messageDraft).toEqual(typed)
  })
})

describe('messages unit config', () => {
  it('hides the raw config text and its save, since the table writes the texts', async () => {
    const { computeUnitConfigView } = await import('../metadata/derives/unit-config-view.ts')
    /** Config view with `kind` open. */
    const viewOfKind = (kind: string) =>
      computeUnitConfigView({
        project: { projectId: 'p', projects: [], state: STATE },
        ui: {
          locale: 'en',
          unitConfigKind: kind,
          unitConfigId: '',
          unitConfigDraft: { kind: '', id: '', text: '' }
        }
      })
    expect(viewOfKind('messages').hasConfigText).toBe(false)
    expect(viewOfKind('store').hasConfigText).toBe(true)
  })
})
