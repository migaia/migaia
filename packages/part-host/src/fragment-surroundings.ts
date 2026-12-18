/**
 * What surrounds every use of a fragment: whether it always renders inside a list row, and which
 * contexts are provided above it. A fragment may read `$item` and bind a context only when all of
 * its uses provide them, so a subtree moved out of a list or a provider keeps working.
 */
import { resolveFragmentUnit } from './fragments.ts'
import { slotNodesOf } from './page-tree.ts'
import type { IPageNode, IProject } from './scan.ts'

/** Surroundings shared by all uses of one fragment. */
export type IFragmentSurroundings = {
  /** True when every use stands inside a list template. */
  readonly inRow: boolean
  /** Contexts provided above every use. */
  readonly contexts: ReadonlySet<string>
}

/** One use of a fragment, with what its own tree provides there. */
type IFragmentUse = IFragmentSurroundings & {
  /** Fragment whose tree holds the use; undefined for a page. */
  readonly owner?: string
}

/** Surroundings of a fragment nothing uses. */
const NOTHING: IFragmentSurroundings = { inRow: false, contexts: new Set() }

/** Names in both sets. */
function commonOf(left: ReadonlySet<string>, right: ReadonlySet<string>): ReadonlySet<string> {
  return new Set([...left].filter((name) => right.has(name)))
}

/** Collects the uses of every fragment and resolves their surroundings through nested fragments. */
export class FragmentSurroundings {
  /** Project whose fragments are resolved. */
  readonly #project: IProject
  /** Uses per fragment id. */
  readonly #uses = new Map<string, IFragmentUse[]>()
  /** Resolved surroundings per fragment id. */
  readonly #resolved = new Map<string, IFragmentSurroundings>()
  /** Fragments being resolved, so a fragment that uses itself does not loop. */
  readonly #resolving = new Set<string>()

  /** Reads the trees of `project`; `pageContexts` holds the contexts a page's layout provides. */
  constructor(project: IProject, pageContexts: ReadonlyMap<string, ReadonlySet<string>>) {
    this.#project = project
    for (const page of project.pages)
      this.#walk(page.root, undefined, false, pageContexts.get(page.id) ?? NOTHING.contexts)
    for (const fragment of project.fragments?.values() ?? [])
      if (fragment.definition.root !== undefined)
        this.#walk(fragment.definition.root, fragment.id, false, NOTHING.contexts)
  }

  /** Surroundings of fragment `id`. */
  of(id: string): IFragmentSurroundings {
    /** Earlier answer. */
    const known = this.#resolved.get(id)
    if (known !== undefined) return known
    this.#resolving.add(id)
    /** Surroundings shared by the uses seen so far; undefined before the first. */
    let shared: IFragmentSurroundings | undefined
    for (const use of this.#uses.get(id) ?? []) {
      if (use.owner !== undefined && this.#resolving.has(use.owner)) continue
      /** What the fragment holding the use stands in itself. */
      const outer = use.owner === undefined ? NOTHING : this.of(use.owner)
      const inRow = use.inRow || outer.inRow
      const contexts = new Set([...use.contexts, ...outer.contexts])
      shared =
        shared === undefined
          ? { inRow, contexts }
          : { inRow: shared.inRow && inRow, contexts: commonOf(shared.contexts, contexts) }
    }
    this.#resolving.delete(id)
    this.#resolved.set(id, shared ?? NOTHING)
    return shared ?? NOTHING
  }

  /** Records the fragment uses at and below `node`. */
  #walk(
    node: IPageNode,
    owner: string | undefined,
    inRow: boolean,
    above: ReadonlySet<string>
  ): void {
    /** Contexts in scope at the node. */
    const contexts = node.context === undefined ? above : new Set([...above, node.context])
    /** Fragment the node uses. */
    const used =
      node.fragment === undefined ? undefined : resolveFragmentUnit(this.#project, node.fragment)
    if (used !== undefined) {
      const use = { inRow, contexts, ...(owner === undefined ? {} : { owner }) }
      const known = this.#uses.get(used.id)
      if (known === undefined) this.#uses.set(used.id, [use])
      else known.push(use)
    }
    for (const child of node.children ?? [])
      this.#walk(child, owner, inRow || node.template !== undefined, contexts)
    // A slotted node renders once with its part, not once per template row.
    for (const slotted of slotNodesOf(node)) this.#walk(slotted, owner, inRow, contexts)
  }
}
