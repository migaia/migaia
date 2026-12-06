/**
 * Asks the service what shipping the open asset would do (`governance.ship` with `dryRun`) and
 * writes the answer into the ship dialog: the line diff against the previous release and a summary
 * of the version change and the downstream projects offered the upgrade.
 */
import { defineEffect, normalizeUiLocale } from '@migaia/part-host'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import { type IMutableStore } from '../helpers/action-utils.ts'
import { govTarget } from '../helpers/gov-target.ts'
import { readLastTenant } from '../helpers/nav.ts'
import { localizeCatalogError } from '../helpers/error-messages.ts'
import { channelSuffix } from '../helpers/gov-labels.ts'
import { tConsole } from '../messages/console.ts'

type ICtx = {
  readonly detail?: unknown
  readonly stores: { readonly session: IMutableStore; readonly ui: IMutableStore }
  readonly resources: {
    readonly catalog: {
      mutate(a: {
        readonly path: string
        readonly payload: Readonly<Record<string, unknown>>
      }): Promise<unknown>
    }
  }
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/** Dry-run answer of `governance.ship`, as far as the dialog reads it. */
type IShipPreview = {
  readonly ok?: boolean
  readonly fromVersion?: string
  readonly asset?: { readonly version?: string }
  readonly diff?: readonly { readonly op?: string; readonly text?: string }[]
  readonly consumers?: readonly { readonly workspace?: string; readonly project?: string }[]
}

/** Line prefix per diff operation, as in a unified diff. */
const DIFF_PREFIX: Readonly<Record<string, string>> = { same: '  ', removed: '- ', added: '+ ' }

/** Diff lines as unified-diff text, or the "same as before" text when nothing changed. */
function diffText(preview: IShipPreview, locale: string): string {
  /** Diff lines. */
  const lines = preview.diff ?? []
  if (lines.length === 0) return tConsole(locale, 'gov.shipNoChanges')
  return lines
    .map((line) => `${DIFF_PREFIX[line.op ?? 'same'] ?? '  '}${line.text ?? ''}`)
    .join('\n')
}

/** Version change on the first line and the projects offered the upgrade on the second. */
function summaryText(preview: IShipPreview, channel: string, locale: string): string {
  /** Version the release replaces, or the first-release text. */
  const from = preview.fromVersion ?? tConsole(locale, 'gov.shipFirstRelease')
  /** Channel name in parentheses of the UI language. */
  const env = channelSuffix(locale, channel)
  /** Projects offered the upgrade, as `workspace/project`. */
  const consumers = (preview.consumers ?? []).map((c) => `${c.workspace}/${c.project}`)
  /** Consumer line. */
  const offer =
    consumers.length === 0
      ? tConsole(locale, 'gov.shipConsumersNone')
      : tConsole(locale, 'gov.shipConsumersSome')
          .replace('{count}', String(consumers.length))
          .replace('{list}', consumers.join(tConsole(locale, 'gov.listSeparator')))
  return `${from} → ${preview.asset?.version ?? ''}${env}\n${offer}`
}

/** Dialog choice a preview answers: asset, scope, bump, channel and changelog. */
function previewChoice(u: Readonly<Record<string, unknown>>): string {
  return JSON.stringify([
    u.govActiveAssetKey,
    u.govActiveAssetScope,
    u.govShipBump,
    u.govShipChannel,
    String(u.govShipChangelog ?? '').trim()
  ])
}

/**
 * Previews the release of the dialog's asset with the chosen bump, channel and changelog. The
 * previous preview is cleared first, so a refused preview never leaves an old diff on screen; a
 * refusal is shown as the dialog error. An answer that arrives after the choice changed is dropped,
 * so a slow preview of an older choice never replaces the current one.
 */
export async function runGovPreviewShip(ctx: ICtx): Promise<void> {
  /** Session fields. */
  const s = ctx.stores.session.get()
  /** Dialog fields. */
  const u = ctx.stores.ui.get()
  /** UI language. */
  const locale = normalizeUiLocale(s.locale, CONSOLE_DEFAULT_LOCALE)
  /** Kind and id of the asset. */
  const [kind, id] = String(u.govActiveAssetKey ?? '').split(':')
  /** Tenant the asset belongs to. */
  const tenant = String(s.activeTenant ?? '') || readLastTenant()
  /** Chosen channel. */
  const channel = String(u.govShipChannel ?? 'staging')
  ctx.stores.ui.setField('govShipDiff', '')
  ctx.stores.ui.setField('govShipSummary', '')
  if (!kind || !id || tenant === '') return
  /** Dry-run answer. */
  const preview = (await ctx.resources.catalog.mutate({
    path: `/api/t/${encodeURIComponent(tenant)}/cmd/governance.ship`,
    payload: {
      id,
      kind,
      ...govTarget(String(u.govActiveAssetScope ?? 'org'), s),
      bump: String(u.govShipBump ?? 'patch'),
      channel,
      changelog: String(u.govShipChangelog ?? '').trim(),
      dryRun: true
    }
  })) as IShipPreview | undefined
  if (previewChoice(ctx.stores.ui.get()) !== previewChoice(u)) return
  if (preview === undefined || preview.ok === false) {
    ctx.stores.ui.setField('dialogSlugError', localizeCatalogError(preview ?? {}, locale) ?? '')
    return
  }
  ctx.stores.ui.setField('dialogSlugError', '')
  ctx.stores.ui.setField('govShipDiff', diffText(preview, locale))
  ctx.stores.ui.setField('govShipSummary', summaryText(preview, channel, locale))
}

export default defineEffect({
  run: 'runGovPreviewShip',
  reads: ['session', 'ui'],
  writes: ['ui'],
  resources: ['catalog']
})
