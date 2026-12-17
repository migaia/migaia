/** Creates a preset of the open workspace, or of the tenant outside one, via `preset.create`. */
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

/** Submits `preset.create` using the preset dialog fields. */
export async function runCreatePreset(ctx: ICtx): Promise<void> {
  const s = ctx.stores.session.get()
  const f = ctx.stores.forms.get()
  const locale = normalizeUiLocale(s.locale, CONSOLE_DEFAULT_LOCALE)
  const tenant = String(routeCoordsFromLocation().tenant || s.activeTenant || '')
  /** Preset display name. */
  const name = String(f.presetName ?? '').trim()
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
    `${presetScopePath(tenant, routeCoordsFromLocation().workspace)}/preset.create`,
    {
      id,
      name,
      style: String(f.presetStyle ?? ''),
      baseColor: String(f.presetBaseColor ?? ''),
      radius: String(f.presetRadius ?? ''),
      tokens: Array.isArray(f.presetFields) ? f.presetFields : []
    },
    locale
  )
  if (res === undefined) return
  succeedAction(ctx.stores.session, tConsole(locale, 'preset.created'))
}

export default defineEffect({
  run: 'runCreatePreset',
  reads: ['session', 'forms', 'ui'],
  writes: ['session', 'ui'],
  resources: ['catalog'],
  input: 'console-action-input',
  result: 'action-result'
})
