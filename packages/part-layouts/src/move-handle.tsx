/**
 * Move handle of a movable region: a button whose arrow keys trade the region's cell with the
 * previous or next region in reading order, and whose pointer drag trades it with the region the
 * pointer is released over. The drag session ends on unmount.
 */
import { useEffect, useRef } from 'react'
import {
  handleMoveKeyDown,
  moveDragCleanup,
  startMoveDrag,
  type IMoveTarget,
  type RegionMoveSession
} from './region-move-input.ts'
import { layoutText } from './text.ts'

/** Classes of the move handle. */
const HANDLE_CLASS =
  'm-1 shrink-0 self-start cursor-grab touch-none select-none rounded px-1 text-xs leading-none text-muted-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'

/** Props of `MoveHandle`. */
export type IMoveHandleProps = {
  readonly target: IMoveTarget
  /** Region label, appended to the verb in the accessible name. */
  readonly label: string | undefined
  /** Verb of the accessible name; `Move` when left out. */
  readonly moveLabel: string | undefined
}

/** Keyboard- and pointer-operable handle that moves its region. */
export function MoveHandle(props: IMoveHandleProps) {
  /** Active drag session. */
  const sessionRef = useRef<RegionMoveSession | null>(null)
  /** Verb of the accessible name. */
  const verb = props.moveLabel ?? layoutText.move
  useEffect(() => moveDragCleanup(sessionRef), [])
  return (
    <button
      type="button"
      aria-label={props.label === undefined ? verb : `${verb} ${props.label}`}
      aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown"
      className={HANDLE_CLASS}
      onKeyDown={(event) => handleMoveKeyDown(event, props.target)}
      onPointerDown={(event) => startMoveDrag(event, props.target, sessionRef)}
    >
      <span aria-hidden="true">{layoutText.moveGlyph}</span>
    </button>
  )
}
