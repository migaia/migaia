/**
 * Selection path of the canvas: the nodes from the page root down to the selected node, passing
 * through the owners of slot nodes. The canvas shows them as breadcrumbs; the palette opens the
 * inner parts of the parts they use.
 */
import { defineHelper } from '@migaia/part-host'
import { slotNodesOf } from '@migaia/part-plugin-studio'
import type { INode } from '../types.ts'

/** Classes of every crumb button; the selected one adds the strong mark. */
const CRUMB_CLASS = 'h-5 px-1.5 font-mono text-[11px]'

/** Mark of the selected crumb. */
const CRUMB_SELECTED = 'bg-accent font-semibold text-foreground'

/** Mark drawn between two crumbs. */
const CRUMB_SEPARATOR = '›'

/**
 * Parent of every node below `root`, through children and slot nodes, in one walk. When `nodes` is
 * given, every visited node is also indexed there by id.
 */
function parentsOf(root: INode, nodes?: Map<string, INode>): Map<string, INode> {
  /** Parent by node id. */
  const parents = new Map<string, INode>()
  /** Nodes still to visit. */
  const stack: INode[] = [root]
  while (stack.length > 0) {
    /** Node being visited. */
    const node = stack.pop()!
    nodes?.set(node.id, node)
    for (const child of [...slotNodesOf(node), ...(node.children ?? [])]) {
      parents.set(child.id, node)
      stack.push(child)
    }
  }
  return parents
}

/**
 * Ids from `root` down to `targetId`, or empty when it is not on the page. When `nodes` is given,
 * every node of the page is indexed there by id.
 */
export function pathTo(root: INode, targetId: string, nodes?: Map<string, INode>): string[] {
  /** Parent of every node. */
  const parents = parentsOf(root, nodes)
  if (targetId !== root.id && !parents.has(targetId)) return []
  /** Ids collected from the target upward. */
  const path: string[] = []
  /** Id being climbed from; undefined above the root. */
  let id: string | undefined = targetId
  while (id !== undefined) {
    path.push(id)
    id = parents.get(id)?.id
  }
  return path.reverse()
}

/** Crumb rows from the page root to `selected`; empty when nothing on the page is selected. */
export function breadcrumbRows(root: INode | undefined, selected: string | undefined) {
  if (!root || !selected) return []
  return pathTo(root, selected).map((id, index) => ({
    key: id,
    id,
    showSeparator: index > 0,
    separator: CRUMB_SEPARATOR,
    className: id === selected ? `${CRUMB_CLASS} ${CRUMB_SELECTED}` : CRUMB_CLASS
  }))
}

/**
 * Parts used by the nodes from the page root down to `selected`; empty when nothing on the page is
 * selected. One walk of the page: O(n).
 */
export function partsOnPath(root: INode | undefined, selected: string | undefined): string[] {
  if (!root || !selected) return []
  /** Every node of the page by id. */
  const nodes = new Map<string, INode>()
  return pathTo(root, selected, nodes).map((id) => nodes.get(id)?.part ?? '')
}

export default defineHelper({})
