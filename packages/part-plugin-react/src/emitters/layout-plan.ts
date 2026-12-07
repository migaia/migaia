/**
 * Layout plan of one page tree, computed before its nodes are emitted: grid regions in reading
 * order, the track template of a grid holding resizable regions, the props the generator passes to
 * those regions, and the owners of nodes a layout tree owns.
 */
import { gridTrackPlan, readingOrder, type IPageNode, type IProject } from '@migaia/part-host'
import type { IEmittedNodeOwner, ILayoutEmitPlan } from '@migaia/part-host/emit'
import { requirePart } from '../layer-emitter.ts'

/** Maps filled while walking one page tree. */
class LayoutPlanBuilder {
  /** Project the parts resolve in. */
  readonly #project: IProject
  /** Page id owning the nodes that have no recorded owner. */
  readonly #pageId: string
  /** Owners of layout-owned nodes, by emitted node id. */
  readonly #owners: ReadonlyMap<string, IEmittedNodeOwner>
  /** Extra container classes by node id. */
  readonly #containerClasses = new Map<string, readonly string[]>()
  /** Generator-provided region props by node id. */
  readonly #regionProps = new Map<string, Record<string, string>>()

  /** Starts a plan for `pageId`, with the owners of the layout tree nodes it renders. */
  constructor(project: IProject, pageId: string, owners: ReadonlyMap<string, IEmittedNodeOwner>) {
    this.#project = project
    this.#pageId = pageId
    this.#owners = owners
  }

  /** The collected plan. */
  plan(): ILayoutEmitPlan {
    return {
      owners: this.#owners,
      containerClasses: this.#containerClasses,
      regionProps: this.#regionProps
    }
  }

  /**
   * Returns `node` with its grid children in reading order, recording track templates and region
   * props on the way. A node rendered per list item (`template`) keeps its children as they are.
   */
  visit(node: IPageNode): IPageNode {
    if (this.#isResizable(node) || this.#isMovable(node))
      this.#addRegionProps(node.id, { storageKey: this.#ownerKey(node) })
    /** Source children. */
    const children = node.children
    if (children === undefined || children.length === 0) return node
    /** Children in emission order. */
    const ordered =
      node.template === undefined && node.layout?.display === 'grid'
        ? readingOrder(children)
        : children
    /** Track template of a grid with resizable regions. */
    const tracks = gridTrackPlan(
      { layout: node.layout, children: ordered },
      (child) => this.#isResizable(child),
      (child) => this.#localId(child)
    )
    if (tracks !== undefined) {
      this.#containerClasses.set(node.id, tracks.containerClasses)
      /** Children by id, to read each region's own props. */
      const byId = new Map(ordered.map((child) => [child.id, child]))
      for (const [id, region] of tracks.regions) this.#addTrackProps(byId.get(id), id, region)
    }
    /** Visited children. */
    const visited: IPageNode[] = []
    /** True when any child object changed. */
    let changed = ordered !== children
    for (const child of ordered) {
      /** Visited child. */
      const next = this.visit(child)
      if (next !== child) changed = true
      visited.push(next)
    }
    return changed ? { ...node, children: visited } : node
  }

  /** True when the node's part is a resizable region. */
  #isResizable(node: IPageNode): boolean {
    if (typeof node.part !== 'string' || node.part.length === 0) return false
    /** Resolved part unit. */
    const part = requirePart(this.#project, node.part)
    return part.config.kind === 'part' && part.config.resizableRegion === true
  }

  /** True when the node's part is a region the end user moves to another cell. */
  #isMovable(node: IPageNode): boolean {
    if (typeof node.part !== 'string' || node.part.length === 0) return false
    /** Resolved part unit. */
    const part = requirePart(this.#project, node.part)
    return part.config.kind === 'part' && part.config.movableRegion === true
  }

  /** Id of a node inside its owner (the metadata id, not the id it was expanded under). */
  #localId(node: IPageNode): string {
    return this.#owners.get(node.id)?.node ?? node.id
  }

  /** Storage key of a node: `<owner page>/<id inside it>`. */
  #ownerKey(node: IPageNode): string {
    /** Recorded owner of a layout-owned node. */
    const owner = this.#owners.get(node.id)
    return owner === undefined ? `${this.#pageId}/${node.id}` : `${owner.page}/${owner.node}`
  }

  /** Records the track props of one region; a prop the metadata sets itself wins. */
  #addTrackProps(
    child: IPageNode | undefined,
    id: string,
    region: { readonly trackVar: string; readonly edge?: string }
  ): void {
    /** Props the metadata sets on the region. */
    const own = child?.props ?? {}
    this.#addRegionProps(id, {
      trackVar: region.trackVar,
      ...(region.edge === undefined || own.edge !== undefined ? {} : { edge: region.edge })
    })
  }

  /** Merges generator-provided props of one region. */
  #addRegionProps(id: string, props: Readonly<Record<string, string>>): void {
    this.#regionProps.set(id, { ...this.#regionProps.get(id), ...props })
  }
}

/**
 * Plans the layout of one page tree. `owners` holds the owners of nodes a layout tree owns; every
 * other node is owned by `pageId`.
 */
export function planLayoutTree(
  project: IProject,
  pageId: string,
  root: IPageNode,
  owners: ReadonlyMap<string, IEmittedNodeOwner>
): { readonly root: IPageNode; readonly plan: ILayoutEmitPlan } {
  /** Plan builder for this page. */
  const builder = new LayoutPlanBuilder(project, pageId, owners)
  /** Root with grid children in reading order. */
  const planned = builder.visit(root)
  return { root: planned, plan: builder.plan() }
}
