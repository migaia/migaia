/**
 * Inspector event chains projection: one chain per event row of the selected node (the part's
 * events, the handled ones and the ones just added), each with its trigger title, its modifiers,
 * the modifiers it can still take, its top step list and its steps flattened into rows with their
 * argument controls; plus the read-only lock and the button marks.
 */
import { defineDerive, normalizeUiLocale } from '@migaia/part-host'
import { collectProjectMaterials } from '../helpers/selection-rows.ts'
import { handledEvents } from '../helpers/event-options.ts'
import { isProjectReadOnly } from '../helpers/project-access.ts'
import { stepListView } from '../helpers/step-lists.ts'
import type { IStepRowContext } from '../helpers/step-row.ts'
import { stepRows } from '../helpers/step-rows.ts'
import { chainOf, locate, lookupPart } from '../helpers/tree.ts'
import { studioMessages } from '../messages/studio.ts'
import type { IStepInputDraft, ITextDraft } from '../stores/ui.ts'
import type { IChain, IPage, IProjectSummary, IState } from '../types.ts'

/** Message catalog of one UI locale. */
type ICatalog = (typeof studioMessages)[keyof typeof studioMessages]

/** Message key of the localized name of each well-known event; other events show their name. */
const EVENT_LABEL_KEYS = {
  press: 'eventPress',
  click: 'eventClick',
  change: 'eventChange',
  submit: 'eventSubmit',
  rowClick: 'eventRowClick',
  openChange: 'eventOpenChange',
  select: 'eventSelect',
  close: 'eventClose',
  blur: 'eventBlur',
  focus: 'eventFocus',
  input: 'eventInput',
  search: 'eventSearch'
} as const satisfies Record<string, keyof ICatalog>

/** Message key of each modifier name. */
const MODIFIER_LABEL_KEYS = {
  debounce: 'modifierDebounce',
  throttle: 'modifierThrottle',
  once: 'modifierOnce'
} as const satisfies Record<string, keyof ICatalog>

/** Marks of the step remove buttons and drag handles. */
const MARKS = { removeMark: '×', dragMark: '⋮⋮' } as const

/** Trigger heading of `event`: the trigger prefix and the event name in the UI language. */
function triggerTitle(event: string, catalog: ICatalog): string {
  /** Localized event name. */
  const name = Object.hasOwn(EVENT_LABEL_KEYS, event)
    ? catalog[EVENT_LABEL_KEYS[event as keyof typeof EVENT_LABEL_KEYS]]
    : event
  return `${catalog.eventTriggerPrefix} · ${name}`
}

/** Modifier chips of `chain`: name, and the delay of a timed modifier. */
function modifierRows(event: string, chain: IChain, catalog: ICatalog) {
  return (chain.modifiers ?? []).map((modifier, index) => {
    /** True for a modifier that waits a delay. */
    const hasMs = modifier.use === 'debounce' || modifier.use === 'throttle'
    return {
      key: String(index),
      event,
      index,
      label: Object.hasOwn(MODIFIER_LABEL_KEYS, modifier.use)
        ? catalog[MODIFIER_LABEL_KEYS[modifier.use as keyof typeof MODIFIER_LABEL_KEYS]]
        : modifier.use,
      hasMs,
      ms: hasMs ? String(modifier.ms ?? 300) : ''
    }
  })
}

/** View of the chain of `event` (undefined while the event has none). */
function chainView(event: string, stored: IChain | undefined, ctx: IStepRowContext) {
  /** Catalog of the UI language. */
  const catalog = studioMessages[ctx.locale]
  /** Chain shown; an event without one has no steps. */
  const chain: IChain = stored ?? { steps: [] }
  /** Context of this chain's rows. */
  const rowCtx = { ...ctx, event }
  return {
    key: event,
    event,
    testId: `chain-${event}`,
    title: triggerTitle(event, catalog),
    modifiers: modifierRows(event, chain, catalog),
    canAddModifier: chain.steps.length > 0,
    // Bounded: MODIFIER_LABEL_KEYS is a 3-entry `as const` object.
    modifierChoices: Object.entries(MODIFIER_LABEL_KEYS).map(([value, key]) => ({
      value,
      label: catalog[key]
    })),
    lists: [stepListView(['steps'], rowCtx)],
    rows: stepRows(chain.steps as never, rowCtx)
  }
}

/** Event chains view model. */
export function computeEventChainsView(stores: {
  readonly draft: { readonly page: IPage | undefined; readonly selected: string | undefined }
  readonly project: {
    readonly projectId: string
    readonly projects: readonly IProjectSummary[]
    readonly state: IState | undefined
  }
  readonly ui: {
    readonly locale: 'en' | 'zh'
    readonly addedEvents: readonly string[]
    readonly stepMore: readonly string[]
    readonly stepPalette: string | null
    readonly stepTextDraft: ITextDraft
    readonly stepInputDraft: IStepInputDraft
  }
}) {
  /** Read-only lock of the opened project. */
  const readOnly = isProjectReadOnly(stores.project)
  const { page, selected } = stores.draft
  /** Scanned project state. */
  const state = stores.project.state
  /** Selected node. */
  const node = page && state && selected ? locate(page.root, selected)?.node : undefined
  if (!page || !state || !selected || !node) return { readOnly, ...MARKS, chains: [] }
  /** Units in scope of the node. */
  const materials = collectProjectMaterials(state, page, selected)
  /** Events with a chain row. */
  const events = handledEvents(
    lookupPart(materials.partLookup, node.part)?.config?.events ?? [],
    node.on,
    node.id,
    stores.ui.addedEvents
  )
  /** Shared inputs of every chain. */
  const ctx: IStepRowContext = {
    event: '',
    locale: normalizeUiLocale(stores.ui.locale),
    palette: stores.ui.stepPalette,
    nodeId: node.id,
    effects: materials.effects,
    stores: materials.storeUnits,
    resources: materials.resources,
    messageUnits: materials.messageUnits,
    storeShapes: state.storeShapes,
    textDraft: stores.ui.stepTextDraft,
    inputDraft: stores.ui.stepInputDraft,
    more: new Set(stores.ui.stepMore),
    effectSources: new Map(materials.effects.map((unit) => [unit.id, unit.sourceUrl ?? '']))
  }
  return {
    readOnly,
    ...MARKS,
    chains: events.map((event) =>
      chainView(event, node.on?.[event] ? chainOf(node.on[event]) : undefined, ctx)
    )
  }
}

export default defineDerive({
  reads: [
    'draft.page',
    'draft.selected',
    'project.projectId',
    'project.projects',
    'project.state',
    'ui.locale',
    'ui.addedEvents',
    'ui.stepMore',
    'ui.stepPalette',
    'ui.stepTextDraft',
    'ui.stepInputDraft'
  ],
  compute: 'computeEventChainsView'
})
