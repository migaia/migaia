/**
 * Page outline tree primitive (`studio:outline`): shows every node and DataTable column template
 * subtree, supporting bidirectional hover/select highlights, drag-drop onto containers/leaves, and
 * right-click node context menu for structure operations.
 */
import { useState } from 'react'
import { definePart, normalizeUiLocale, type IRootProps } from '@migaia/part-host'
import { getSiblingBounds } from '../../helpers/structure-ops.ts'
import { studioMessages } from '../../studio-helpers/messages.ts'
import { NodeContextMenu } from '../../studio-helpers/node-context-menu.tsx'
import { buildPartLookup } from '../../studio-helpers/tree.ts'
import type { INode, IPage, IUnit } from '../../studio-helpers/types.ts'
import type { IStructureAction } from '../../studio-helpers/types-ext.ts'
import { OutlineBranch } from './outline-branch.tsx'

/** Active right-click context menu anchor inside `StudioOutline`. */
type IOutlineMenuState = {
  readonly nodeId: string
  readonly x: number
  readonly y: number
}

export default definePart({
  examples: [{ page: {} }],
  library: 'studio',
  component: 'StudioOutline',
  props: {
    page: 'object',
    units: 'array',
    selected: 'string',
    hovered: 'string',
    dragPart: 'string',
    readOnly: 'boolean',
    multiSelectMode: 'boolean',
    locale: 'string'
  },
  events: ['select', 'hover', 'dropPart', 'structureAction', 'removeNode'],
  eventPayloads: {
    select: 'studio-action',
    hover: 'studio-action',
    dropPart: 'studio-action',
    structureAction: 'studio-action',
    removeNode: 'studio-action'
  }
})

/** Page node tree outline with bidirectional highlight, drag-drop insertion, and context menu. */
export function StudioOutline(
  props: {
    readonly page?: IPage
    readonly root?: INode
    readonly units?: readonly IUnit[]
    readonly selected?: string
    readonly selectedNodeId?: string
    readonly hovered?: string
    readonly dragPart?: string
    readonly readOnly?: boolean
    readonly multiSelectMode?: boolean
    readonly locale?: string
    readonly onSelect?: (detail: { id: string; scroll: boolean }) => void
    readonly onHover?: (id: string) => void
    readonly onDropPart?: (detail: { partId: string; parentId: string; slot?: string }) => void
    readonly onStructureAction?: (action: IStructureAction) => void
    readonly onRemoveNode?: () => void
  } & IRootProps
) {
  /** Open context menu coordinates and target node id, or null when closed. */
  const [menu, setMenu] = useState<IOutlineMenuState | null>(null)
  const rootNode = props.page?.root ?? props.root
  const locale = normalizeUiLocale(props.locale)
  if (!rootNode) {
    return (
      <div className="text-xs text-muted-foreground">{studioMessages[locale].noNodesLoaded}</div>
    )
  }
  const partLookup = buildPartLookup(props.units)
  const syntheticPage: IPage = props.page ?? { id: 'page', root: rootNode }
  const bounds = menu
    ? getSiblingBounds(syntheticPage, menu.nodeId)
    : { canMoveUp: false, canMoveDown: false }

  return (
    <div {...(props.attrs as object)} style={props.style} className="flex flex-col gap-0.5">
      <OutlineBranch
        node={rootNode}
        depth={0}
        selected={props.selected ?? props.selectedNodeId}
        hovered={props.hovered}
        dragPart={props.dragPart}
        partLookup={partLookup}
        locale={locale}
        onSelect={props.onSelect}
        onHover={props.onHover}
        onDropPart={props.onDropPart}
        onNodeContextMenu={(detail) => {
          props.onSelect?.({ id: detail.nodeId, scroll: false })
          setMenu(detail)
        }}
      />
      <NodeContextMenu
        open={menu !== null}
        x={menu?.x ?? 0}
        y={menu?.y ?? 0}
        canMoveUp={bounds.canMoveUp}
        canMoveDown={bounds.canMoveDown}
        isRoot={menu?.nodeId === rootNode.id}
        readOnly={Boolean(props.readOnly)}
        multiSelectMode={props.multiSelectMode}
        locale={locale}
        onAction={props.onStructureAction}
        onDelete={props.onRemoveNode}
        onClose={() => setMenu(null)}
      />
    </div>
  )
}

/** Exported node & props type aliases for StudioOutline. */
export type IStudioOutlineNode = import('../../studio-helpers/types.ts').INode
export type IStudioOutlineProps = Parameters<typeof StudioOutline>[0]
