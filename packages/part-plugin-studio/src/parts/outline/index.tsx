/** Reusable hierarchical node outline part (`studio:outline`) for Tianshu Studio editors. */
import { definePart, type IRootProps } from '@migaia/part-host'
import type { ReactElement } from 'react'

/** Minimal tree node shape accepted by `StudioOutline`. */
export type IStudioOutlineNode = {
  readonly id: string
  readonly part?: string
  readonly children?: readonly IStudioOutlineNode[]
}

/** Props accepted by `StudioOutline`. */
export type IStudioOutlineProps = IRootProps & {
  /** Root node of the edited page tree. */
  readonly root?: IStudioOutlineNode
  /** Currently selected node id. */
  readonly selectedNodeId?: string
  /** Callback fired when a node row is selected. */
  readonly onSelect?: (detail: { readonly nodeId: string }) => void
}

/** Flattens a tree iteratively into `(node, depth)` rows in O(n). */
function flattenOutline(
  root: IStudioOutlineNode | undefined
): readonly { readonly node: IStudioOutlineNode; readonly depth: number }[] {
  if (root === undefined) return []
  /** Collected flattened outline rows. */
  const rows: { readonly node: IStudioOutlineNode; readonly depth: number }[] = []
  /** Explicit DFS stack holding pending `(node, depth)` pairs. */
  const stack: { readonly node: IStudioOutlineNode; readonly depth: number }[] = [
    { node: root, depth: 0 }
  ]
  while (stack.length > 0) {
    /** Current entry popped from DFS stack. */
    const current = stack.pop()!
    rows.push(current)
    /** Child nodes pushed in reverse to preserve document order. */
    const children = current.node.children ?? []
    for (let i = children.length - 1; i >= 0; i -= 1) {
      stack.push({ node: children[i]!, depth: current.depth + 1 })
    }
  }
  return rows
}

/** Renders an interactive flat-indented node tree outline. */
export function StudioOutline({
  root,
  selectedNodeId,
  onSelect,
  className,
  style,
  ...rest
}: IStudioOutlineProps): ReactElement {
  /** Flattened rows rendered in document order. */
  const rows = flattenOutline(root)
  return (
    <div {...rest} className={className} style={style} role="tree">
      {rows.map(({ node, depth }) => {
        /** Whether this outline row is currently selected. */
        const active = node.id === selectedNodeId
        return (
          <button
            key={node.id}
            type="button"
            role="treeitem"
            aria-selected={active}
            onClick={() => onSelect?.({ nodeId: node.id })}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              width: '100%',
              textAlign: 'left',
              paddingLeft: 8 + depth * 12,
              paddingTop: 4,
              paddingBottom: 4,
              background: active ? '#e2e8f0' : 'transparent',
              border: 'none',
              cursor: 'pointer'
            }}
          >
            <span>{node.id}</span>
            {node.part ? <small style={{ opacity: 0.65 }}>{node.part}</small> : null}
          </button>
        )
      })}
    </div>
  )
}

export default definePart({
  component: 'StudioOutline',
  props: {
    root: 'object',
    selectedNodeId: 'string'
  },
  events: ['select']
})
