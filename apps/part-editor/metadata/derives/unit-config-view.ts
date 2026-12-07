/**
 * Data tab unit config editor projection: the editable unit kinds, the units of the chosen kind,
 * the chosen unit's config or the text typed for it, and the config the save button writes.
 */
import { defineDerive, normalizeUiLocale, resolvePartDisplayInfo } from '@migaia/part-host'
import { localizeGraphKind } from '../helpers/graph-projection.ts'
import { readJsonObject } from '../helpers/json-object.ts'
import { isProjectReadOnly } from '../helpers/project-access.ts'
import { studioMessages } from '../messages/studio.ts'
import type { IUnitConfigDraft } from '../stores/ui.ts'
import type { IProjectSummary, IState, IUnit } from '../types.ts'

/** Unit kinds the editor edits, in picker order. */
const EDITABLE_UNIT_KINDS = [
  'store',
  'derive',
  'resource',
  'effect',
  'errors',
  'context',
  'model',
  'hook',
  'layout',
  'flow'
] as const

/** Message catalog of one UI locale. */
type ICatalog = (typeof studioMessages)[keyof typeof studioMessages]

/** Config of `unit` as the editor shows it: formatted JSON without the `kind` field. */
function formatUnitConfig(unit: IUnit): string {
  /** Config fields the author edits. */
  const { kind: _kind, ...config } = (unit.config ?? {}) as Record<string, unknown>
  return JSON.stringify(config, null, 2)
}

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
    readonly storeMsg: string
  }
  readonly ui: {
    readonly locale: 'en' | 'zh'
    readonly unitConfigKind: string
    readonly unitConfigId: string
    readonly unitConfigDraft: IUnitConfigDraft
  }
}) {
  const locale = normalizeUiLocale(stores.ui.locale)
  const catalog = studioMessages[locale]
  const kind = stores.ui.unitConfigKind
  /** Units of the chosen kind, in scan order. */
  const units = (stores.project.state?.units ?? []).filter((unit) => unit.kind === kind)
  /** Chosen unit, else the first of the kind. */
  const unit = units.find((u) => u.id === stores.ui.unitConfigId) ?? units[0]
  const draft = stores.ui.unitConfigDraft
  /** Text shown: typed text of this unit, else its saved config. */
  const configText =
    unit === undefined
      ? ''
      : draft.kind === kind && draft.id === unit.id
        ? draft.text
        : formatUnitConfig(unit)
  const { error, config } = readConfig(configText, catalog)
  const readOnly = isProjectReadOnly(stores.project)
  /** Localized kind name. */
  const kindLabel = localizeGraphKind(kind, locale)
  return {
    // Bounded: EDITABLE_UNIT_KINDS is a 10-entry `as const` list.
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
    hasConfigError: unit !== undefined && error !== '',
    statusText: unit === undefined ? '' : error || stores.project.storeMsg || `${kind}:${unit.id}`,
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
    'project.storeMsg',
    'ui.locale',
    'ui.unitConfigKind',
    'ui.unitConfigId',
    'ui.unitConfigDraft'
  ],
  compute: 'computeUnitConfigView'
})
