/**
 * Interaction states editor projection for the inspector appearance section: the states the
 * selected part supports as tabs, the active state with its style tokens and prop override, the
 * localized token choices, and the canvas preview toggle.
 */
import {
  defineDerive,
  normalizeUiLocale,
  type INodeStateSpec,
  type NodeStateName
} from '@migaia/part-host'
import { resolveSupportedStates } from '../helpers/e4-ops.ts'
import { isProjectReadOnly } from '../helpers/project-access.ts'
import { buildPartLookup, locate, lookupPart } from '../helpers/tree.ts'
import { studioMessages } from '../messages/studio.ts'
import type { IStateTab } from '../stores/ui.ts'
import type { IPage, IProjectSummary, IState } from '../types.ts'

/** Select value of an unset style token; choosing it clears the token. */
const UNSET = '__unset__'

/** Message catalog of one UI locale. */
type ICatalog = (typeof studioMessages)[keyof typeof studioMessages]

/** Message key naming each state tab. */
const STATE_LABEL_KEYS = {
  hover: 'stateHover',
  focus: 'stateFocus',
  disabled: 'stateDisabled',
  loading: 'stateLoading',
  empty: 'stateEmpty'
} as const satisfies Record<NodeStateName, keyof ICatalog>

/** Opacity token values with the message key of their label, in picker order. */
const OPACITY_TOKENS = [
  ['1', 'stateOpacity100'],
  ['0.8', 'stateOpacity80'],
  ['0.6', 'stateOpacity60'],
  ['0.5', 'stateOpacity50'],
  ['0.3', 'stateOpacity30']
] as const

/** Background token values with the message key of their label, in picker order. */
const BACKGROUND_TOKENS = [
  ['var(--surface-2)', 'stateBgMuted'],
  ['var(--accent-soft)', 'stateBgAccent']
] as const

/** Outline token values with the message key of their label, in picker order. */
const OUTLINE_TOKENS = [
  ['2px solid var(--accent)', 'stateRingPrimary'],
  ['1px solid var(--danger)', 'stateBorderDestructive']
] as const

/** One choice of a style token select. */
type IStateChoice = { readonly value: string; readonly label: string }

/** Token pairs of one style select. */
type ITokenList = readonly (readonly [string, keyof ICatalog])[]

/** Choices of one style select: unset first, then `tokens` with localized labels. */
function tokenOptions(tokens: ITokenList, catalog: ICatalog): readonly IStateChoice[] {
  /** Choices in picker order. */
  const options: IStateChoice[] = [{ value: UNSET, label: catalog.layoutUnset }]
  // Bounded: every token list is a fixed `as const` list of at most 5 entries.
  for (const [value, key] of tokens) options.push({ value, label: catalog[key] })
  return options
}

/** Selected node's supported states and per-state specs, or undefined without a node. */
function readNodeStates(page: IPage | undefined, selected: string | undefined, state?: IState) {
  if (!page || !state || !selected) return undefined
  /** Selected node. */
  const node = locate(page.root, selected)?.node
  if (!node) return undefined
  /** Registered unit of the node's part. */
  const unit = lookupPart(buildPartLookup(state.units), node.part)
  return {
    supported: resolveSupportedStates(unit?.config),
    specs: (node.states ?? {}) as Partial<Readonly<Record<NodeStateName, INodeStateSpec>>>
  }
}

/** Interaction states editor view model. */
export function computeStateView(stores: {
  readonly draft: { readonly page: IPage | undefined; readonly selected: string | undefined }
  readonly project: {
    readonly projectId: string
    readonly projects: readonly IProjectSummary[]
    readonly state: IState | undefined
  }
  readonly ui: {
    readonly locale: 'en' | 'zh'
    readonly previewState: string
    readonly stateTab: IStateTab
  }
}) {
  const catalog = studioMessages[normalizeUiLocale(stores.ui.locale)]
  const nodeId = stores.draft.selected ?? ''
  const read = readNodeStates(stores.draft.page, stores.draft.selected, stores.project.state)
  const supported = read?.supported ?? []
  const picked = stores.ui.stateTab
  /** Picked tab when it belongs to this node and the part supports it, else the first state. */
  const activeState =
    picked.nodeId === nodeId && supported.includes(picked.state as NodeStateName)
      ? (picked.state as NodeStateName)
      : supported[0]
  const spec = activeState === undefined ? undefined : read?.specs[activeState]
  const previewing = activeState !== undefined && stores.ui.previewState === activeState
  return {
    hasStates: supported.length > 0,
    nodeId,
    tabs: supported.map((st) => ({
      key: st,
      value: st,
      label: catalog[STATE_LABEL_KEYS[st]],
      testId: `state-tab-${st}`,
      selected: st === activeState,
      variant: st === activeState ? 'secondary' : 'outline'
    })),
    activeState: activeState ?? '',
    opacity: spec?.style?.opacity ?? UNSET,
    background: spec?.style?.backgroundColor ?? UNSET,
    outline: spec?.style?.outline ?? UNSET,
    opacityOptions: tokenOptions(OPACITY_TOKENS, catalog),
    backgroundOptions: tokenOptions(BACKGROUND_TOKENS, catalog),
    outlineOptions: tokenOptions(OUTLINE_TOKENS, catalog),
    showDisabledProp: activeState === 'disabled',
    disabledChecked: spec?.props?.disabled === true,
    previewing,
    previewVariant: previewing ? 'default' : 'outline',
    previewLabel: previewing ? catalog.statePreviewOn : catalog.statePreviewOff,
    previewNext: previewing ? '' : (activeState ?? ''),
    readOnly: isProjectReadOnly(stores.project)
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
    'ui.previewState',
    'ui.stateTab'
  ],
  compute: 'computeStateView'
})
