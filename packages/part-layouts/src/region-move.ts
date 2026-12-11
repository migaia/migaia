/**
 * Cell trading of movable layout regions (`layout:drag-region`, `layout:drag-scale-region`). The
 * regions of one grid form a `RegionMoveGroup`: each registers the generated cell classes it was
 * placed with, and the group keeps which region holds which region's cell. A move trades the cells
 * of two regions, so regions never overlap. The group has no DOM; the parts wire events to it.
 *
 * The stored mapping is a permutation over region ids (`IPersistedLayoutState.cells`, kept under
 * the grid's storage key). Regions that are not mounted are skipped along its cycles, so the
 * mounted regions always hold distinct cells.
 */
import { readPersistedLayout, storageKeyForLayout, writePersistedLayout } from './storage.ts'

/** Matches a generated cell class (`col-start-*`, `col-span-*`, `row-start-*`, `row-span-*`). */
const CELL_CLASS = /^(?:[\w-]+:)*(?:col|row)-(?:start|span)-\S+$/

/** A mounted movable region as its group sees it. */
export type IMoveMember = {
  /** Storage key of the region, reported as `regionId` in `move` events. */
  readonly regionId: string
  /** Generated cell classes the region was placed with. */
  readonly cellClass: string
  /** Opaque container of the region; only regions of the same container trade cells. */
  readonly scope: unknown
  /** Reports that the region now holds the cell of region `cell`. */
  readonly moved: (cell: string) => void
}

/** `className` split into its generated cell classes and the rest. */
export function splitCellClasses(className: string | undefined): {
  readonly cell: string
  readonly rest: string
} {
  /** Cell class tokens. */
  const cell: string[] = []
  /** Other tokens. */
  const rest: string[] = []
  for (const token of (className ?? '').split(/\s+/)) {
    if (token.length === 0) continue
    if (CELL_CLASS.test(token)) cell.push(token)
    else rest.push(token)
  }
  return { cell: cell.join(' '), rest: rest.join(' ') }
}

/** Grid key and region id of `storageKey` (`<grid>/<region>`), or undefined without a `/`. */
export function moveKeyParts(
  storageKey: string | undefined
): { readonly group: string; readonly id: string } | undefined {
  if (storageKey === undefined) return undefined
  /** Last separator. */
  const at = storageKey.lastIndexOf('/')
  if (at <= 0 || at === storageKey.length - 1) return undefined
  return { group: storageKey.slice(0, at), id: storageKey.slice(at + 1) }
}

/** Movable regions of one grid and the cells they hold. */
export class RegionMoveGroup {
  /** Browser storage key of the grid's cells. */
  readonly #storageKey: string
  /** Mounted regions by id, in mount (reading) order. */
  readonly #members = new Map<string, IMoveMember>()
  /** Stored permutation: region id to the id of the region whose cell it holds (others: own). */
  readonly #cells = new Map<string, string>()
  /** Listeners told about every change. */
  readonly #listeners = new Set<() => void>()
  /** Mounted region id to the mounted region whose cell it holds; rebuilt after each change. */
  #held = new Map<string, string>()
  /** Region whose handle is being dragged. */
  #dragging: string | undefined
  /** Region the pointer last passed over during a drag. */
  #over: string | undefined
  /** Change counter, read as the external-store snapshot. */
  #version = 0

  /** Opens the group of grid `group` with the cells remembered for it. */
  constructor(group: string) {
    this.#storageKey = storageKeyForLayout(group)
    for (const [region, cell] of Object.entries(readPersistedLayout(this.#storageKey).cells ?? {}))
      this.#cells.set(region, cell)
  }

  /** Change counter; changes whenever a region mounts, unmounts or moves. */
  get version(): number {
    return this.#version
  }

  /** True when no region is mounted and nobody listens. */
  get idle(): boolean {
    return this.#members.size === 0 && this.#listeners.size === 0
  }

  /** Adds a change listener; returns the function that removes it. */
  subscribe(listener: () => void): () => void {
    this.#listeners.add(listener)
    return () => this.#listeners.delete(listener)
  }

  /** Mounts region `id` (replacing an earlier entry) and recomputes the cells. */
  register(id: string, member: IMoveMember): void {
    this.#members.set(id, member)
    this.#changed()
  }

  /** Unmounts region `id` when `member` is still its entry. */
  unregister(id: string, member: IMoveMember): void {
    if (this.#members.get(id) !== member) return
    this.#members.delete(id)
    if (this.#dragging === id) this.#dragging = undefined
    this.#changed()
  }

  /** Cell classes region `id` renders with now, or undefined when it is not mounted. */
  cellClassOf(id: string): string | undefined {
    /** Region whose cell `id` holds. */
    const cell = this.#held.get(id)
    return cell === undefined ? undefined : this.#members.get(cell)?.cellClass
  }

  /**
   * Trades the cells of `a` and `b` when both are mounted in the same container, then stores the
   * cells and reports the move to both. Returns true when they traded.
   */
  swap(a: string, b: string): boolean {
    /** The two regions. */
    const first = this.#members.get(a)
    /** The other region. */
    const second = this.#members.get(b)
    if (a === b || first === undefined || second === undefined || first.scope !== second.scope)
      return false
    /** Cell `a` holds in the stored permutation. */
    const cellA = this.#cells.get(a) ?? a
    this.#setCell(a, this.#cells.get(b) ?? b)
    this.#setCell(b, cellA)
    writePersistedLayout(this.#storageKey, { cells: Object.fromEntries(this.#cells) })
    this.#changed()
    first.moved(this.#held.get(a) ?? a)
    second.moved(this.#held.get(b) ?? b)
    return true
  }

  /**
   * Trades region `id` with the region holding the cell `step` places before (-1) or after (+1) its
   * own in reading order among the regions of its container. Returns true when it moved.
   */
  moveBy(id: string, step: -1 | 1): boolean {
    /** The region. */
    const member = this.#members.get(id)
    /** Cell the region holds. */
    const cell = this.#held.get(id)
    if (member === undefined || cell === undefined) return false
    /** Cells of the container in reading order. */
    const order: string[] = []
    for (const [other, entry] of this.#members) if (entry.scope === member.scope) order.push(other)
    /** Cell `step` away. */
    const target = order[order.indexOf(cell) + step]
    if (target === undefined) return false
    /** Region holding `target`; `#held` maps mounted regions one-to-one onto mounted cells. */
    let holder = target
    for (const [other, held] of this.#held) if (held === target) holder = other
    return this.swap(id, holder)
  }

  /** Starts dragging region `id`. */
  beginDrag(id: string): void {
    this.#dragging = id
    this.#over = undefined
  }

  /** Records that the pointer passed over region `id` during a drag. */
  dragOver(id: string): void {
    if (this.#dragging !== undefined) this.#over = id
  }

  /** Records that the pointer left region `id`; it is no longer the drop target. */
  dragLeave(id: string): void {
    if (this.#over === id) this.#over = undefined
  }

  /** Ends the drag without moving anything. */
  cancelDrag(): void {
    this.#dragging = undefined
    this.#over = undefined
  }

  /** Ends the drag: trades with the region under the pointer, when there is one. */
  endDrag(): void {
    /** Dragged region. */
    const dragging = this.#dragging
    /** Drop target. */
    const over = this.#over
    this.#dragging = undefined
    this.#over = undefined
    if (dragging !== undefined && over !== undefined) this.swap(dragging, over)
  }

  /** Stores `cell` for `region`, leaving own cells out. */
  #setCell(region: string, cell: string): void {
    if (cell === region) this.#cells.delete(region)
    else this.#cells.set(region, cell)
  }

  /** Recomputes the cells of the mounted regions and tells the listeners. */
  #changed(): void {
    this.#held = mountedCells(this.#cells, this.#members)
    this.#version += 1
    for (const listener of this.#listeners) listener()
  }
}

/**
 * Cells of the mounted regions induced by the stored permutation: each mounted region holds the
 * cell of the next mounted region along its cycle. Linear in the stored and mounted regions.
 */
function mountedCells(
  cells: ReadonlyMap<string, string>,
  members: ReadonlyMap<string, unknown>
): Map<string, string> {
  /** Result. */
  const held = new Map<string, string>()
  /** Regions already walked. */
  const seen = new Set<string>()
  for (const start of [...members.keys(), ...cells.keys()]) {
    if (seen.has(start)) continue
    /** Mounted regions of this cycle, in cycle order. */
    const cycle: string[] = []
    /** Region being walked. */
    let at = start
    while (!seen.has(at)) {
      seen.add(at)
      if (members.has(at)) cycle.push(at)
      at = cells.get(at) ?? at
    }
    for (let i = 0; i < cycle.length; i += 1)
      held.set(cycle[i] as string, cycle[(i + 1) % cycle.length] as string)
  }
  return held
}

/** Groups by grid key; private module state shared by every movable region of the page. */
const groups = new Map<string, RegionMoveGroup>()

/** Group of grid `group`, opened on first use. */
export function moveGroupFor(group: string): RegionMoveGroup {
  /** Open group. */
  let found = groups.get(group)
  if (found === undefined) {
    found = new RegionMoveGroup(group)
    groups.set(group, found)
  }
  return found
}

/** Forgets group `group` when nothing uses it, so it rereads storage when used again. */
export function releaseMoveGroup(group: string): void {
  if (groups.get(group)?.idle === true) groups.delete(group)
}
