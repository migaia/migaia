/** Pure graph traversal and contract-row helpers for studio graph projections. */
import { DEFAULT_UI_LOCALE, normalizeUiLocale, type IUiLocale } from '@migaia/part-host'
import type { IEdge, IGraphTargetOption, IState } from '../helpers/types.ts'
import { studioMessages } from './messages.ts'
import type { IAgentActivityItem } from './types-ext.ts'

/** Node entry matching `graphics:graph-map-3d`'s `IGraph3dNode` contract. */
export type IMapNode = {
  readonly id: string
  readonly kind: string
  readonly label: string
}

/** Edge entry matching `graphics:graph-map-3d`'s `IGraph3dEdge` contract. */
export type IMapEdge = {
  readonly from: string
  readonly to: string
  readonly kind: string
}

/** One related node listed in the graph inspector, from one edge of the inspected node. */
export type IInspectorRelation = {
  /** Template key: edge kind, node key and edge position, unique even for parallel edges. */
  readonly key: string
  readonly id: string
  readonly label: string
  readonly edgeKind: string
  readonly mono?: boolean
}

/** One contract summary row listed in the graph inspector. */
export type IContractRow = {
  readonly id: string
  readonly label: string
  readonly value: string
}

/** Kind chip matching `TianshuGraphToolbar`'s `ITianshuGraphKindChip`. */
export type IKindChip = {
  readonly id: string
  readonly label: string
  readonly count: number
  readonly active: boolean
  /** Text the chip's button shows: the kind name, then how many nodes have it. */
  readonly buttonLabel: string
}

/** Fixed depth options for Obsidian-like local graph depth (`1 | 2 | 3`). */
export const STUDIO_GRAPH_DEPTH_OPTIONS = [
  { id: '1', label: '1' },
  { id: '2', label: '2' },
  { id: '3', label: '3' }
] as const

/** Message catalog keys mapping graph/unit kind ids to localized display labels. */
type IKindMessageKey =
  | 'kindStore'
  | 'kindDerive'
  | 'kindResource'
  | 'kindResourceOp'
  | 'kindEffect'
  | 'kindErrors'
  | 'kindErrorCode'
  | 'kindContext'
  | 'kindModel'
  | 'kindMessages'
  | 'kindTheme'
  | 'kindStyle'
  | 'kindRules'
  | 'kindPart'
  | 'kindFragment'
  | 'kindSlot'
  | 'kindNode'
  | 'kindPage'
  | 'kindLayout'
  | 'kindHook'
  | 'kindHelper'
  | 'kindFlow'

/** Lookup table from canonical graph/unit kind token to its `studioMessages` key. */
const KIND_MESSAGE_KEY: Readonly<Record<string, IKindMessageKey>> = {
  store: 'kindStore',
  derive: 'kindDerive',
  resource: 'kindResource',
  'resource-op': 'kindResourceOp',
  effect: 'kindEffect',
  errors: 'kindErrors',
  'error-code': 'kindErrorCode',
  context: 'kindContext',
  model: 'kindModel',
  messages: 'kindMessages',
  theme: 'kindTheme',
  style: 'kindStyle',
  rules: 'kindRules',
  part: 'kindPart',
  fragment: 'kindFragment',
  slot: 'kindSlot',
  node: 'kindNode',
  page: 'kindPage',
  layout: 'kindLayout',
  hook: 'kindHook',
  helper: 'kindHelper',
  flow: 'kindFlow'
}

/** Resolves a canonical graph or unit kind token into its localized label via `studioMessages`. */
export function localizeGraphKind(kind: string, locale: string = DEFAULT_UI_LOCALE): string {
  /** Message key for `kind` when it is a known platform kind token. */
  const key = KIND_MESSAGE_KEY[kind]
  if (key === undefined) return kind
  return studioMessages[normalizeUiLocale(locale)][key]
}

/** Iterative BFS along `adj` from `seed`, inserting reachable keys into `visited` in O(V + E). */
function walkDirection(
  seed: string,
  adj: ReadonlyMap<string, readonly string[]>,
  visited: Set<string>
): void {
  const queue: string[] = [seed]
  const seen = new Set<string>([seed])
  let cursor = 0
  while (cursor < queue.length) {
    const current = queue[cursor] as string
    cursor += 1
    const neighbors = adj.get(current)
    if (neighbors === undefined) continue
    for (const next of neighbors) {
      if (seen.has(next)) continue
      seen.add(next)
      visited.add(next)
      queue.push(next)
    }
  }
}

/** Computes connected trace (outgoing) and impact (incoming) node ids in O(V + E) from `seed`. */
export function collectTraceAndImpact(seed: string, edges: readonly IEdge[]): string[] {
  if (seed === '') return []
  const outgoing = new Map<string, string[]>()
  const incoming = new Map<string, string[]>()
  for (const edge of edges) {
    let outList = outgoing.get(edge.from)
    if (outList === undefined) {
      outList = []
      outgoing.set(edge.from, outList)
    }
    outList.push(edge.to)
    let inList = incoming.get(edge.to)
    if (inList === undefined) {
      inList = []
      incoming.set(edge.to, inList)
    }
    inList.push(edge.from)
  }
  const visited = new Set<string>([seed])
  walkDirection(seed, outgoing, visited)
  walkDirection(seed, incoming, visited)
  return [...visited]
}

/** Builds localized contract summary rows from the scanned unit matching `selected`. */
export function buildContractRows(
  selected: {
    readonly kind: string
    readonly id: string
    readonly path: string
    readonly material?: string
    /** Whether the flow is enabled (flow nodes only). */
    readonly flowEnabled?: boolean
    /** Step and Feature pairs no plugin provides (flow nodes only). */
    readonly flowMissing?: readonly { readonly step: string; readonly feature: string }[]
  },
  state: IState,
  locale: string = DEFAULT_UI_LOCALE
): IContractRow[] {
  /** Normalized UI locale for contract field labels. */
  const loc = normalizeUiLocale(locale)
  /** Localized studio messages for contract field labels. */
  const msg = studioMessages[loc]
  /** Summary rows matching `ITianshuContractRow` (`id`, `label`, `value`). */
  const rows: IContractRow[] = [
    { id: 'kind', label: msg.contractKind, value: localizeGraphKind(selected.kind, loc) },
    { id: 'path', label: msg.contractPath, value: selected.path }
  ]
  if (selected.material) {
    rows.push({ id: 'material', label: msg.contractMaterial, value: selected.material })
  }
  const unit = state.units.find((u) => u.kind === selected.kind && u.id === selected.id)
  if (unit?.origin) rows.push({ id: 'origin', label: msg.contractOrigin, value: unit.origin })
  if (unit?.source) rows.push({ id: 'source', label: msg.contractSource, value: unit.source })
  if (selected.flowEnabled !== undefined) pushFlowRows(rows, selected, msg)
  return rows
}

/** Appends a flow node's status row and, when it lacks Features, the missing capabilities row. */
function pushFlowRows(
  rows: IContractRow[],
  flow: {
    readonly flowEnabled?: boolean
    readonly flowMissing?: readonly { readonly step: string; readonly feature: string }[]
  },
  msg: (typeof studioMessages)[IUiLocale]
): void {
  rows.push({
    id: 'flowStatus',
    label: msg.contractFlowStatus,
    value: flow.flowEnabled === true ? msg.flowEnabled : msg.flowDisabled
  })
  /** Missing capabilities, each with the step that needs it. */
  const items: string[] = []
  for (const entry of flow.flowMissing ?? [])
    items.push(`${entry.feature}${msg.flowStepOpen}${entry.step}${msg.flowStepClose}`)
  if (items.length > 0)
    rows.push({
      id: 'flowMissing',
      label: msg.contractFlowMissing,
      value: items.join(msg.flowListSeparator)
    })
}

/** Empty graph projection returned while project state is loading. */
export function emptyGraphView(ui: {
  readonly graphDepth: number
  readonly agentTrail: readonly string[]
  readonly agentPulse: readonly string[]
  readonly agentFocus: readonly string[]
  readonly agentActivity: readonly IAgentActivityItem[]
  readonly resolvedTheme: 'dark' | 'light'
  readonly locale?: IUiLocale
}) {
  /** Active locale for loading placeholder text. */
  const loc = normalizeUiLocale(ui.locale)
  return {
    targets: [] as IGraphTargetOption[],
    selectedValue: '',
    outputText: studioMessages[loc].graphLoading,
    mapGraph: { nodes: [] as IMapNode[], edges: [] as IMapEdge[] },
    mapSelection: '',
    mapPointDisabled: true,
    mapHighlight: [] as string[],
    mapFocus: ui.agentFocus,
    mapTrail: ui.agentTrail,
    mapPulse: ui.agentPulse,
    mapTheme: ui.resolvedTheme,
    agentActivity: ui.agentActivity,
    toolbarKinds: [] as IKindChip[],
    hasToolbarKinds: false,
    toolbarCountLabel: '0 · 0',
    depthStr: String(ui.graphDepth),
    depthOptions: STUDIO_GRAPH_DEPTH_OPTIONS,
    inspectorKind: '',
    inspectorTitle: '',
    inspectorTitleMono: false,
    inspectorAddress: '',
    inspectorLocation: '',
    inspectorContractRows: [] as IContractRow[],
    inspectorIncoming: [] as IInspectorRelation[],
    inspectorOutgoing: [] as IInspectorRelation[],
    inspectorUsedBy: [] as IInspectorRelation[],
    inspectorHasContract: false,
    inspectorHasIncoming: false,
    inspectorHasOutgoing: false,
    inspectorHasUsedBy: false
  }
}
