/**
 * Remote watch (`studio:remote-watch`): emits `check` every `intervalMs` while the page is visible
 * and when the window regains focus, so the editor can look for edits another author (an agent
 * through the catalog MCP) made while it is open. It renders nothing; the handler decides what a
 * check reads.
 */
import { useEffect } from 'react'
import { definePart } from '@migaia/part-host'

/** Payload of the `check` event. */
export type IRemoteWatchEvent = { readonly action: 'check' }

/** Props accepted by `RemoteWatch`. */
export type IRemoteWatchProps = {
  /** Milliseconds between checks while the page is visible; 2000 when unset. */
  readonly intervalMs?: number
  readonly onCheck?: (detail: IRemoteWatchEvent) => void
}

export default definePart({
  escape: {
    reason: 'runs a timer and listens to window focus, which metadata cannot',
    kind: 'third-party'
  },
  examples: [{ intervalMs: 2000 }],
  library: 'studio',
  component: 'RemoteWatch',
  props: { intervalMs: 'number' },
  events: ['check'],
  eventPayloads: { check: 'studio-action' }
})

/** Interval used when `intervalMs` is unset: often enough to follow an agent, cheap per check. */
const DEFAULT_INTERVAL_MS = 2000

/** The single payload every check carries. */
const CHECK_EVENT: IRemoteWatchEvent = { action: 'check' }

/** Timer and focus subscription emitting `check`; disposed on unmount or prop change. */
class RemoteWatchSubscription {
  /** Handler receiving each check. */
  readonly #onCheck: (detail: IRemoteWatchEvent) => void
  /** Interval handle cleared on dispose. */
  readonly #timer: ReturnType<typeof setInterval>

  /** Starts the timer and the focus listener. */
  constructor(onCheck: (detail: IRemoteWatchEvent) => void, intervalMs: number) {
    this.#onCheck = onCheck
    this.#timer = setInterval(this.#tick, intervalMs)
    window.addEventListener('focus', this.#emit)
  }

  /** Emits a check unless the page is hidden (a background tab need not poll). */
  #tick = (): void => {
    if (document.visibilityState !== 'hidden') this.#emit()
  }

  /** Emits one check. */
  #emit = (): void => {
    this.#onCheck(CHECK_EVENT)
  }

  /** Stops the timer and the focus listener. */
  dispose(): void {
    clearInterval(this.#timer)
    window.removeEventListener('focus', this.#emit)
  }
}

/** Emits `check` on each visible interval and on window focus while mounted; renders nothing. */
export function RemoteWatch(props: IRemoteWatchProps) {
  const { onCheck, intervalMs = DEFAULT_INTERVAL_MS } = props
  useEffect(() => {
    if (!onCheck || typeof window === 'undefined') return
    /** Live subscription, disposed on unmount or prop change. */
    const sub = new RemoteWatchSubscription(onCheck, intervalMs)
    return () => sub.dispose()
  }, [onCheck, intervalMs])
  return null
}
