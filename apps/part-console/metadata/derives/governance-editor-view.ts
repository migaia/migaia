/** Reactive derivation for Governance structured asset editor tabs and Ship release options. */
import { defineDerive, normalizeUiLocale } from '@migaia/part-host'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import type { ITianshuSegmentOption } from '@migaia/part-plugin-shadcn'
import { buildGovStructuredModel } from '../helpers/gov-structured.ts'
import { tConsole } from '../messages/console.ts'

/** Release channel choices offered in the Governance Ship dialog. */
const SHIP_CHANNEL_OPTIONS: readonly ITianshuSegmentOption[] = [
  { id: 'dev', label: 'dev' },
  { id: 'staging', label: 'staging' },
  { id: 'prod', label: 'prod' }
]

/** Computes structured asset editor tables, detail tab options, and Ship bump/channel options. */
export function computeGovernanceEditorView(stores: {
  readonly session: Record<string, unknown>
  readonly ui: Record<string, unknown>
}) {
  const locale = normalizeUiLocale(stores.session.locale, CONSOLE_DEFAULT_LOCALE)
  const u = stores.ui
  const detailTab = u.govDetailTab === 'source' ? 'source' : 'structured'
  const detailTabOptions: readonly ITianshuSegmentOption[] = [
    { id: 'structured', label: tConsole(locale, 'gov.tabStructured') },
    { id: 'source', label: tConsole(locale, 'gov.tabSource') }
  ]
  const structured = buildGovStructuredModel(
    String(u.govDraftKind ?? 'theme'),
    String(u.govActiveAssetName ?? u.govDraftName ?? ''),
    String(u.govActiveAssetMeta ?? u.govDraftVersion ?? '0.1.0'),
    String(u.govShipBump ?? 'patch'),
    String(u.govShipChannel ?? 'staging'),
    String(u.govShipChangelog ?? ''),
    locale
  )
  return {
    ...structured,
    detailTab,
    detailTabOptions,
    isStructuredTab: detailTab === 'structured',
    isSourceTab: detailTab === 'source',
    bumpOptions: [
      { id: 'patch', label: tConsole(locale, 'gov.bumpPatch') },
      { id: 'minor', label: tConsole(locale, 'gov.bumpMinor') },
      { id: 'major', label: tConsole(locale, 'gov.bumpMajor') }
    ],
    channelOptions: SHIP_CHANNEL_OPTIONS
  }
}

export default defineDerive({
  reads: ['session', 'ui'],
  compute: 'computeGovernanceEditorView'
})
