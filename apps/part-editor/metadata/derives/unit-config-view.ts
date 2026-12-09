/**
 * Data tab unit config editor projection: the editable unit kinds, the units of the chosen kind,
 * the chosen unit's config or the text typed for it, and the config the save button writes.
 */
import { defineDerive, normalizeUiLocale, resolvePartDisplayInfo } from '@migaia/part-host'
import { localizeGraphKind } from '../helpers/graph-projection.ts'
import { readJsonObject } from '../helpers/json-object.ts'
import { isProjectReadOnly } from '../helpers/project-access.ts'
import { chooseUnitConfig, unitTextFor } from '../helpers/unit-config-text.ts'
import { EDITABLE_UNIT_KINDS } from '../helpers/unit-kinds.ts'
import { studioMessages } from '../messages/studio.ts'
import type { IUnitConfigDraft, IUnitText } from '../stores/ui.ts'
import type { IProjectSummary, IState } from '../types.ts'

/** Message catalog of one UI locale. */
type ICatalog = (typeof studioMessages)[keyof typeof studioMessages]

/** Reads `text` into the config to save, with `kind` dropped, or the refusal text. */
function readConfig(text: string, catalog: ICatalog) {
  /** Text as read. */
  const reading = readJsonObject(text)
  if (reading.problem === 'invalid') return { error: catalog.unitConfigInvalid, config: undefined }
  if (reading.problem === 'notObject') {
    return { error: catalog.unitConfigNotObject, config: undefined }
  }
  /** Config fields; the kind comes from the unit, not the text. */
  const { kind: _kind, ...config } = reading.value ?? {}
  return { error: '', config }
}

/** Unit config editor view model. */
export function computeUnitConfigView(stores: {
  readonly project: {
    readonly projectId: string
    readonly projects: readonly IProjectSummary[]
    readonly state: IState | undefined
  }
  readonly ui: {
    readonly locale: 'en' | 'zh'
    readonly unitConfigKind: string
    readonly unitConfigId: string
    readonly unitConfigDraft: IUnitConfigDraft
    readonly unitConfigMsg?: IUnitText
  }
}) {
  const locale = normalizeUiLocale(stores.ui.locale)
  const catalog = studioMessages[locale]
  const kind = stores.ui.unitConfigKind
  /** Chosen unit, the units of its kind, and the text shown for it. */
  const {
    units,
    unit,
    text: configText
  } = chooseUnitConfig(
    stores.project.state?.units ?? [],
    kind,
    stores.ui.unitConfigId,
    stores.ui.unitConfigDraft
  )
  const { error, config } = readConfig(configText, catalog)
  const readOnly = isProjectReadOnly(stores.project)
  /** Localized kind name. */
  const kindLabel = localizeGraphKind(kind, locale)
  return {
    // Bounded: EDITABLE_UNIT_KINDS is an 11-entry `as const` list.
    kindOptions: EDITABLE_UNIT_KINDS.map((k) => ({
      value: k,
      label: localizeGraphKind(k, locale)
    })),
    unitOptions: units.map((u) => ({
      value: u.id,
      label: resolvePartDisplayInfo({ id: u.id, config: u.config }, locale).label
    })),
    kind,
    unitId: unit?.id ?? '',
    hasUnit: unit !== undefined,
    noUnits: unit === undefined,
    unitPlaceholder: `${catalog.unitConfigNone} ${kindLabel}`,
    emptyText: `${catalog.unitConfigNone} ${kindLabel}`,
    path: unit?.path ?? '',
    configText,
    // A messages unit names its texts by export; the messages table writes them instead.
    hasConfigText: kind !== 'messages',
    hasConfigError: unit !== undefined && error !== '',
    statusText:
      unit === undefined
        ? ''
        : error || unitTextFor(stores.ui.unitConfigMsg, kind, unit.id) || `${kind}:${unit.id}`,
    parsedConfig: config,
    readOnly,
    saveDisabled: readOnly || error !== '',
    saveTitle: readOnly ? catalog.readOnlyHint : ''
  }
}

export default defineDerive({
  reads: [
    'project.projectId',
    'project.projects',
    'project.state',
    'ui.locale',
    'ui.unitConfigKind',
    'ui.unitConfigId',
    'ui.unitConfigDraft',
    'ui.unitConfigMsg'
  ],
  compute: 'computeUnitConfigView'
})
