/** Reactive derivation for Governance structured asset editor tabs and Ship release options. */
import { defineDerive, normalizeUiLocale } from '@migaia/part-host'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import type { ITianshuSegmentOption } from '@migaia/part-plugin-shadcn'
import { channelLabel, govKindLabel } from '../helpers/gov-labels.ts'
import { buildGovStructuredModel } from '../helpers/gov-structured.ts'
import type { IGovListDraft } from '../helpers/gov-json-draft.ts'
import { tConsole } from '../messages/console.ts'

/** Release channels offered in the Ship dialog: the delivery environment names, in order. */
const SHIP_CHANNELS: readonly string[] = ['dev', 'staging', 'prod']

/** Name of a theme map: the two built-in modes in the reader's language, any other as written. */
function themeName(name: string, locale: string): string {
  if (name === 'dark') return tConsole(locale, 'materials.colDark')
  return name === 'light' ? tConsole(locale, 'materials.colLight') : name
}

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
    (u.govDraftMeta ?? {}) as Readonly<Record<string, unknown>>,
    String(u.govDraftKind ?? 'theme'),
    u.govListDraft as IGovListDraft | undefined,
    locale
  )
  /** Whether the form was opened for a saved or inherited material. */
  const isEdit = u.govEditMode === 'edit'
  return {
    ...structured,
    themePreview: structured.themePreview.map((theme) => ({
      ...theme,
      name: themeName(theme.name, locale)
    })),
    isEdit,
    editorTitle: `${tConsole(locale, isEdit ? 'gov.editPrefix' : 'gov.createPrefix')}${govKindLabel(locale, String(u.govDraftKind ?? 'theme'))}`,
    detailTab,
    detailTabOptions,
    isStructuredTab: detailTab === 'structured',
    isSourceTab: detailTab === 'source',
    bumpOptions: [
      { id: 'patch', label: tConsole(locale, 'gov.bumpPatch') },
      { id: 'minor', label: tConsole(locale, 'gov.bumpMinor') },
      { id: 'major', label: tConsole(locale, 'gov.bumpMajor') }
    ],
    channelOptions: SHIP_CHANNELS.map((id): ITianshuSegmentOption => ({
      id,
      label: channelLabel(locale, id)
    }))
  }
}

export default defineDerive({
  reads: ['session', 'ui'],
  compute: 'computeGovernanceEditorView'
})
