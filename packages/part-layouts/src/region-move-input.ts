/**
 * React wiring of movable regions: `useRegionMove` mounts a region in its grid's `RegionMoveGroup`
 * and returns the class name with the cell it holds now; the key and pointer handlers of the move
 * handle; and `RegionMoveSession`, which ends a handle drag on `pointerup`.
 */
import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type KeyboardEvent as ReactKeyboardEvent,
  type MutableRefObject,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  type SetStateAction
} from 'react'
import {
  moveGroupFor,
  moveKeyParts,
  releaseMoveGroup,
  splitCellClasses,
  type IMoveMember,
  type RegionMoveGroup
} from './region-move.ts'

/** Detail of a `move` event: the region's storage key and the id of the region whose cell it holds. */
export type IRegionMoveDetail = {
  readonly regionId: string
  readonly cell: string
}

/** Event-chain handler of `move`. */
export type IRegionMoveHandler = (detail: IRegionMoveDetail) => void

/**
 * A movable region's place in its grid: the grid key and its id. The group object is looked up by
 * key on each use, because an idle group is forgotten and reopened (React may unmount and remount
 * effects).
 */
export type IMoveTarget = {
  /** Grid key of the group. */
  readonly groupKey: string
  /** Region id inside the grid. */
  readonly id: string
}

/** Props a movable region reads to move. */
export type IRegionMoveProps = {
  readonly storageKey?: string
  readonly className?: string
  readonly onMove?: IRegionMoveHandler
}

/** Arrow keys of the move handle and the reading-order step each takes. */
const MOVE_KEYS: Readonly<Record<string, -1 | 1>> = {
  ArrowLeft: -1,
  ArrowUp: -1,
  ArrowRight: 1,
  ArrowDown: 1
}

/** A mounted region as its group sees it; reports moves through the latest `onMove`. */
class RegionMoveMember implements IMoveMember {
  /** Storage key of the region. */
  readonly regionId: string
  /** Generated cell classes the region was placed with. */
  readonly cellClass: string
  /** Container element of the region. */
  readonly scope: unknown
  /** Holder of the region's latest `onMove`. */
  readonly #handler: RefObject<IRegionMoveHandler | undefined>

  /** Records the region's key, cell, container and `onMove` holder. */
  constructor(
    regionId: string,
    cellClass: string,
    scope: unknown,
    handler: RefObject<IRegionMoveHandler | undefined>
  ) {
    this.regionId = regionId
    this.cellClass = cellClass
    this.scope = scope
    this.#handler = handler
  }

  /** Reports through `onMove` that the region holds the cell of region `cell`. */
  moved(cell: string): void {
    this.#handler.current?.({ regionId: this.regionId, cell })
  }
}

/** Group target of `storageKey`, or undefined when the region cannot move (no grid key). */
export function moveTargetOf(storageKey: string | undefined): IMoveTarget | undefined {
  /** Grid key and region id. */
  const parts = moveKeyParts(storageKey)
  return parts === undefined ? undefined : { groupKey: parts.group, id: parts.id }
}

/** Open group of `target`'s grid. */
export function groupOf(target: IMoveTarget): RegionMoveGroup {
  return moveGroupFor(target.groupKey)
}

/**
 * Mounts the region in its group and listens for changes; returns the cleanup that unmounts it and
 * forgets the group when nothing else uses it.
 */
function connectMoveRegion(
  target: IMoveTarget,
  member: RegionMoveMember,
  setVersion: Dispatch<SetStateAction<number>>
): () => void {
  /** Group the region mounts in. */
  const group = groupOf(target)
  /** Removes the change listener. */
  const unsubscribe = group.subscribe(() => setVersion(group.version))
  group.register(target.id, member)
  return () => {
    group.unregister(target.id, member)
    unsubscribe()
    releaseMoveGroup(target.groupKey)
  }
}

/**
 * Mounts a movable region in its grid group while it is mounted and returns its group target and
 * its class name with the generated cell classes replaced by those of the cell it holds now.
 */
export function useRegionMove(
  props: IRegionMoveProps,
  regionRef: RefObject<HTMLElement | null>
): { readonly target: IMoveTarget | undefined; readonly className: string } {
  /** Group target of the region. */
  const target = useMemo(() => moveTargetOf(props.storageKey), [props.storageKey])
  /** Group change counter; a change re-renders the region. */
  const [, setVersion] = useState(0)
  /** Latest `onMove`. */
  const handler = useRef<IRegionMoveHandler | undefined>(props.onMove)
  /** Generated cell classes and the other classes. */
  const split = splitCellClasses(props.className)
  useLayoutEffect(() => {
    handler.current = props.onMove
  })
  useLayoutEffect(
    () =>
      target === undefined
        ? undefined
        : connectMoveRegion(
            target,
            new RegionMoveMember(
              props.storageKey ?? '',
              split.cell,
              regionRef.current?.parentElement ?? null,
              handler
            ),
            setVersion
          ),
    [target, split.cell, props.storageKey, regionRef]
  )
  /** Cell classes of the cell the region holds. */
  const cell =
    (target === undefined ? undefined : groupOf(target).cellClassOf(target.id)) ?? split.cell
  return { target, className: [split.rest, cell].filter((part) => part.length > 0).join(' ') }
}

/** Ends a handle drag on `pointerup` (trade) or `pointercancel` (no trade), then stops listening. */
export class RegionMoveSession implements EventListenerObject {
  /** Group of the dragged region. */
  readonly #group: RegionMoveGroup
  /** Window the listeners are on. */
  readonly #view: Window

  /** Starts listening on `view` for the end of the drag. */
  constructor(group: RegionMoveGroup, view: Window) {
    this.#group = group
    this.#view = view
    view.addEventListener('pointerup', this)
    view.addEventListener('pointercancel', this)
  }

  /** Ends the drag and stops listening. */
  handleEvent(event: Event): void {
    if (event.type === 'pointerup') this.#group.endDrag()
    else this.#group.cancelDrag()
    this.dispose()
  }

  /** Stops listening. */
  dispose(): void {
    this.#view.removeEventListener('pointerup', this)
    this.#view.removeEventListener('pointercancel', this)
  }
}

/** Arrow keys on the move handle: trade with the previous or next region in reading order. */
export function handleMoveKeyDown(event: ReactKeyboardEvent, target: IMoveTarget): void {
  /** Reading-order step of the key. */
  const step = MOVE_KEYS[event.key]
  if (step === undefined) return
  event.preventDefault()
  groupOf(target).moveBy(target.id, step)
}

/** Primary-button press on the move handle: starts a drag that ends on `pointerup`. */
export function startMoveDrag(
  event: ReactPointerEvent,
  target: IMoveTarget,
  sessionRef: MutableRefObject<RegionMoveSession | null>
): void {
  if (event.button !== 0) return
  event.preventDefault()
  disposeMoveDrag(sessionRef)
  /** Group of the region. */
  const group = groupOf(target)
  group.beginDrag(target.id)
  /** Window of the handle. */
  const view = event.currentTarget.ownerDocument.defaultView
  if (view !== null) sessionRef.current = new RegionMoveSession(group, view)
}

/** Stops listening for the end of an active handle drag. */
export function disposeMoveDrag(sessionRef: MutableRefObject<RegionMoveSession | null>): void {
  sessionRef.current?.dispose()
  sessionRef.current = null
}

/** Pointer entering region `target` during a drag makes it the drop target. */
export function noteDragOver(target: IMoveTarget | undefined): void {
  if (target !== undefined) groupOf(target).dragOver(target.id)
}

/** Pointer leaving region `target` during a drag drops it as the drop target. */
export function noteDragLeave(target: IMoveTarget | undefined): void {
  if (target !== undefined) groupOf(target).dragLeave(target.id)
}

/** Returns the unmount cleanup that ends an active handle drag. */
export function moveDragCleanup(
  sessionRef: MutableRefObject<RegionMoveSession | null>
): () => void {
  return () => disposeMoveDrag(sessionRef)
}
