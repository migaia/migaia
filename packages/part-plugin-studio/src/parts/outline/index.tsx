/**
 * Page outline tree primitive (`studio:outline`): shows every node and DataTable column template
 * subtree, supporting bidirectional hover/select highlights and drag-drop onto containers.
 */
import { definePart, type IRootProps } from '@migaia/part-host'
import { studioMessages } from '../../studio-helpers/messages.ts'
import { buildPartLookup } from '../../studio-helpers/tree.ts'
import type { INode, IPage, IUnit } from '../../studio-helpers/types.ts'
import { OutlineBranch } from './outline-branch.tsx'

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
    locale: 'string'
  },
  events: ['select', 'hover', 'dropPart'],
  eventPayloads: { select: 'studio-action', hover: 'studio-action', dropPart: 'studio-action' }
})

/** Page node tree outline with bidirectional highlight and drag-drop insertion. */
export function StudioOutline(
  props: {
    readonly page?: IPage
    readonly root?: INode
    readonly units?: readonly IUnit[]
    readonly selected?: string
    readonly selectedNodeId?: string
    readonly hovered?: string
    readonly dragPart?: string
    readonly locale?: string
    readonly onSelect?: (detail: { id: string; scroll: boolean }) => void
    readonly onHover?: (id: string) => void
    readonly onDropPart?: (detail: { partId: string; parentId: string }) => void
  } & IRootProps
) {
  const rootNode = props.page?.root ?? props.root
  const locale: 'en' | 'zh' = props.locale === 'zh' ? 'zh' : 'en'
  if (!rootNode) {
    return (
      <div className="text-xs text-muted-foreground">{studioMessages[locale].noNodesLoaded}</div>
    )
  }
  const partLookup = buildPartLookup(props.units)
  return (
    <div {...(props.attrs as object)} style={props.style} className="flex flex-col gap-0.5">
      <OutlineBranch
        node={rootNode}
        depth={0}
        selected={props.selected ?? props.selectedNodeId}
        hovered={props.hovered}
        dragPart={props.dragPart}
        partLookup={partLookup}
        locale={props.locale === 'zh' ? 'zh' : 'en'}
        onSelect={props.onSelect}
        onHover={props.onHover}
        onDropPart={props.onDropPart}
      />
    </div>
  )
}

/** Exported node & props type aliases for StudioOutline. */
export type IStudioOutlineNode = import('../../studio-helpers/types.ts').INode
export type IStudioOutlineProps = Parameters<typeof StudioOutline>[0]
