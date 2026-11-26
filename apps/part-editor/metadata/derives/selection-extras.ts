/**
 * Selection extras & structure-toolbar projection: builds `INodeExtrasView` (`motion`, `hooks`,
 * `form`, `when`, `template`, chain `when`) and `IStructureToolbarView`
 * (move/copy/wrap/multi-select state) for the selected node.
 */
import { defineDerive } from '@migaia/part-host'
import { getSiblingBounds } from '../helpers/structure-ops.ts'
import { buildPartLookup, chainOf, locate, lookupPart } from '../helpers/tree.ts'
import type { IPage, IState } from '../types.ts'
import type { INodeExtrasView, IStructureToolbarView } from '../types-ext.ts'

/** Empty extras view returned when no node is selected. */
const EMPTY_EXTRAS: INodeExtrasView = {
  nodeId: '',
  motionJson: '',
  hooksJson: '',
  formModel: '',
  formEngine: '',
  formDiscriminator: '',
  formLeavePrompt: '',
  whenJson: '',
  templateRowsJson: '',
  templateItemKey: '',
  templateRowSubscribe: false,
  templateVirtualItemHeight: '',
  templateVirtualOverscan: '',
  templateVirtualHeight: '',
  chainWhenEvent: '',
  chainWhenJson: '',
  eventNames: [],
  modelIds: []
}

/** Empty structure toolbar view returned when no node is selected. */
const EMPTY_STRUCTURE: IStructureToolbarView = {
  nodeId: '',
  canMoveUp: false,
  canMoveDown: false,
  canCopy: false,
  canWrap: false,
  multiSelectMode: false,
  selectedIds: [],
  selectedCount: 0
}

/** Projects `extras` and `structure` inspector view models for the active draft selection. */
export function computeSelectionExtras(stores: {
  readonly draft: {
    readonly page: IPage | undefined
    readonly selected: string | undefined
    readonly multiSelectMode: boolean
    readonly selectedIds: readonly string[]
  }
  readonly project: { readonly state: IState | undefined }
}) {
  const { page, selected, multiSelectMode, selectedIds } = stores.draft
  const state = stores.project.state
  if (!page || !state || !selected) {
    return { extras: EMPTY_EXTRAS, structure: EMPTY_STRUCTURE }
  }

  /** Located selected node inside the current page tree. */
  const hit = locate(page.root, selected)
  if (!hit) return { extras: EMPTY_EXTRAS, structure: EMPTY_STRUCTURE }

  /** Selected node metadata. */
  const node = hit.node
  /** O(1) part lookup for event names. */
  const partLookup = buildPartLookup(state.units)
  /** Part unit descriptor for `node.part`. */
  const partUnit = lookupPart(partLookup, node.part)
  /** Declared event names on the selected part. */
  const eventNames: readonly string[] = Array.isArray(partUnit?.config?.events)
    ? partUnit.config.events
    : []
  /** Model unit ids discovered in the target project. */
  const modelIds: string[] = []
  for (const unit of state.units) {
    if (unit.kind === 'model') modelIds.push(unit.id)
  }

  /** First wired event name or first declared part event for chain `when` editing. */
  const wiredEvents = Object.keys(node.on ?? {})
  const chainWhenEvent = wiredEvents[0] ?? eventNames[0] ?? 'press'
  /** Existing `when` condition on `chainWhenEvent`, if any. */
  const activeChain = node.on?.[chainWhenEvent] ? chainOf(node.on[chainWhenEvent]) : undefined
  /** Sibling move enablement bounds. */
  const bounds = getSiblingBounds(page, node.id)
  /** True when the node is not the page root and has a direct parent container. */
  const isChildNode = page.root.id !== node.id && hit.parent !== undefined

  /** Derived layer-extras view model for `StudioLayerExtrasSection`. */
  const extras: INodeExtrasView = {
    nodeId: node.id,
    motionJson: node.motion ? JSON.stringify(node.motion) : '',
    hooksJson: node.hooks && node.hooks.length > 0 ? JSON.stringify(node.hooks) : '',
    formModel: typeof node.form?.model === 'string' ? node.form.model : '',
    formEngine: typeof node.form?.engine === 'string' ? node.form.engine : '',
    formDiscriminator: typeof node.form?.discriminator === 'string' ? node.form.discriminator : '',
    formLeavePrompt: node.form?.leavePrompt !== undefined ? String(node.form.leavePrompt) : '',
    whenJson: node.when !== undefined ? JSON.stringify(node.when) : '',
    templateRowsJson: node.template?.rows ? JSON.stringify(node.template.rows) : '',
    templateItemKey: node.template?.itemKey ?? '',
    templateRowSubscribe: node.template?.rowSubscribe === true,
    templateVirtualItemHeight:
      node.template?.virtual?.itemHeight !== undefined
        ? String(node.template.virtual.itemHeight)
        : '',
    templateVirtualOverscan:
      node.template?.virtual?.overscan !== undefined ? String(node.template.virtual.overscan) : '',
    templateVirtualHeight:
      node.template?.virtual?.height !== undefined ? String(node.template.virtual.height) : '',
    chainWhenEvent,
    chainWhenJson: activeChain?.when !== undefined ? JSON.stringify(activeChain.when) : '',
    eventNames,
    modelIds
  }

  /** Derived structure toolbar view model for `StudioStructureToolbar`. */
  const structure: IStructureToolbarView = {
    nodeId: node.id,
    canMoveUp: bounds.canMoveUp,
    canMoveDown: bounds.canMoveDown,
    canCopy: isChildNode,
    canWrap: isChildNode,
    multiSelectMode,
    selectedIds,
    selectedCount: selectedIds.length
  }

  return { extras, structure }
}

export default defineDerive({
  reads: [
    'draft.page',
    'draft.selected',
    'draft.multiSelectMode',
    'draft.selectedIds',
    'project.state'
  ],
  compute: 'computeSelectionExtras'
})
