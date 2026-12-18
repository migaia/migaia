/** Saves the preset form to the open workspace, or to the organization outside one. */
import { defineEffect, normalizeUiLocale } from '@migaia/part-host'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import {
  routeCoordsFromLocation,
  succeedAction,
  type IMutableStore
} from '../helpers/action-utils.ts'
import { sendInDialog } from '../helpers/dialog-send.ts'
import { SLUG_PATTERN } from '../helpers/nav.ts'
import { tConsole } from '../messages/console.ts'
import { presetScopePath } from '../helpers/scope-paths.ts'

type ICtx = {
  readonly stores: {
    readonly session: IMutableStore
    readonly ui: IMutableStore
    readonly forms: IMutableStore
  }
  readonly resources: {
    readonly catalog: {
      mutate(a: {
        readonly path: string
        readonly payload: Readonly<Record<string, unknown>>
      }): Promise<unknown>
    }
  }
  readonly detail?: Readonly<Record<string, unknown>>
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/** Creates the preset, or edits the one the form was opened for; the saved colors stay. */
export async function runSavePreset(ctx: ICtx): Promise<void> {
  const s = ctx.stores.session.get()
  const f = ctx.stores.forms.get()
  const locale = normalizeUiLocale(s.locale, CONSOLE_DEFAULT_LOCALE)
  const tenant = String(routeCoordsFromLocation().tenant || s.activeTenant || '')
  /** Preset display name. */
  const name = String(f.presetName ?? '').trim()
  /** Whether the form was opened for a saved preset. */
  const editing = String(f.presetEditing ?? '') !== ''
  /** Preset identifier. */
  const id = String(f.presetId ?? '').trim()
  ctx.stores.ui.setField(
    'dialogNameError',
    name === '' ? tConsole(locale, 'presets.nameRequired') : ''
  )
  ctx.stores.ui.setField(
    'dialogSlugError',
    SLUG_PATTERN.test(id) ? '' : tConsole(locale, 'presets.idInvalid')
  )
  if (name === '' || !SLUG_PATTERN.test(id)) return
  /** Service answer; `undefined` when refused (shown inside the dialog). */
  const res = await sendInDialog(
    ctx.stores.ui,
    ctx.resources.catalog,
    `${presetScopePath(tenant, routeCoordsFromLocation().workspace)}/preset.${editing ? 'update' : 'create'}`,
    {
      id,
      name,
      defaultPlugins: Array.isArray(f.presetPlugins) ? f.presetPlugins : []
    },
    locale
  )
  if (res === undefined) return
  succeedAction(ctx.stores.session, tConsole(locale, editing ? 'preset.saved' : 'preset.created'))
}

export default defineEffect({
  run: 'runSavePreset',
  reads: ['session', 'forms', 'ui'],
  writes: ['session', 'ui'],
  resources: ['catalog'],
  input: 'console-action-input',
  result: 'action-result'
})
