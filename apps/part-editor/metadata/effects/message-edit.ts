/**
 * Writes one key of a messages unit from the Data tab messages table: the texts of a key, or a new
 * key with empty texts. The dev server writes `messages/<unit>.ts`; the project state is read again
 * so the table shows what was written, and a toast says how the write ended.
 */
import { defineEffect, normalizeUiLocale } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import { withToast } from '../helpers/editor-toast.ts'
import { MESSAGE_KEY_PATTERN, messageRows } from '../helpers/message-table.ts'
import { studioMessages } from '../messages/studio.ts'
import type { IEditCommandHttpResult } from '../resources/dev-server.ts'
import type { IProjectState } from '../stores/project.ts'
import type { IUiState } from '../stores/ui.ts'
import type { IState } from '../types.ts'

export default defineEffect({
  run: 'messageEdit',
  writes: ['project', 'ui'],
  resources: ['dev-server'],
  input: 'studio-action',
  result: 'studio-void'
})

/** Table edit: set the texts of `key`, or add the key typed into `ui.messageNewKey`. */
type IMessageEditDetail =
  | {
      readonly op: 'set'
      readonly unitId: string
      readonly key: string
      readonly zh: string
      readonly en: string
    }
  | { readonly op: 'add'; readonly unitId: string }

/** No typed cell text. */
const NO_DRAFT = { unitId: '', key: '', lang: '', text: '' } as const

/** Message catalog of one UI locale. */
type ICatalog = (typeof studioMessages)[keyof typeof studioMessages]

/** Why `key` cannot be added to `unitId`, or `''` when it can. */
function addRefusal(key: string, unitId: string, state: IState | undefined, catalog: ICatalog) {
  if (key === '') return catalog.messagesKeyEmpty
  if (!MESSAGE_KEY_PATTERN.test(key)) return catalog.messagesKeyInvalid
  /** Unit the key goes to. */
  const unit = state?.units.find((u) => u.kind === 'messages' && u.id === unitId)
  if (unit !== undefined && messageRows(unit).some((row) => row.key === key)) {
    return catalog.messagesKeyTaken
  }
  return ''
}

/** Key and texts `detail` writes, or the refusal of an add. */
function writeOf(
  detail: IMessageEditDetail,
  ctx: IProjectEffectContext<'message-edit'>,
  catalog: ICatalog
) {
  if (detail.op === 'set') return { key: detail.key, zh: detail.zh, en: detail.en, refusal: '' }
  /** Key typed for the new row. */
  const key = (ctx.stores.ui.get() as IUiState).messageNewKey.trim()
  /** Project state the key is checked against. */
  const state = (ctx.stores.project.get() as IProjectState).state
  return { key, zh: '', en: '', refusal: addRefusal(key, detail.unitId, state, catalog) }
}

/** Writes the edit, then reads the project state again; a refusal or failure is said, not thrown. */
export async function messageEdit(ctx: IProjectEffectContext<'message-edit'>): Promise<void> {
  /** Edit asked for. */
  const detail = ctx.detail as IMessageEditDetail | undefined
  if (!detail || !detail.unitId) return
  /** Texts in the UI language. */
  const catalog = studioMessages[normalizeUiLocale((ctx.stores.ui.get() as IUiState).locale)]
  /** What to write. */
  const write = writeOf(detail, ctx, catalog)
  if (write.refusal !== '') {
    ctx.stores.ui.update((u) => ({ ...u, messageError: write.refusal }))
    return
  }
  /** Project the unit belongs to. */
  const projectId = (ctx.stores.project.get() as IProjectState).projectId
  /** Answer of the write; a failure keeps the typed text so it can be saved again. */
  const res = (await ctx.resources['dev-server'].runEditCommand({
    project: projectId,
    command: 'set-i18n-text',
    payload: { unitId: detail.unitId, key: write.key, values: { zh: write.zh, en: write.en } }
  })) as IEditCommandHttpResult
  if (!res.ok) {
    ctx.stores.ui.update((u) =>
      withToast(u, 'danger', `${catalog.messagesFailed} ${res.error ?? ''}`)
    )
    return
  }
  /** Project state after the write. */
  const next = (await ctx.resources['dev-server'].getState({ project: projectId })) as IState
  ctx.stores.project.update((s) => ({ ...s, state: next }))
  /** Toast text of the edit. */
  const done = detail.op === 'add' ? catalog.messagesAdded : catalog.messagesSaved
  ctx.stores.ui.update((u) =>
    withToast(
      {
        ...u,
        messageDraft: NO_DRAFT,
        messageError: '',
        messageNewKey: detail.op === 'add' ? '' : (u as IUiState).messageNewKey
      },
      'ok',
      `${done} ${write.key}`
    )
  )
}
