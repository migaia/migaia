/**
 * Browser environment & platform helpers (`framework/browser/env.ts`, Browser R7/R8): Provides
 * `EnvRuntime`, `useEnv`, `setPageTitle`, `attachLeavePrompt`, `useLeavePrompt`, `copyClipboard`,
 * `readClipboard`, `scrollWindow`, and `watchMediaQuery`.
 */
import { useCallback, useEffect, useSyncExternalStore } from 'react'

/** Current viewport dimensions exposed via `$env: "viewport"`. */
export type IViewportSize = {
  readonly width: number
  readonly height: number
}

/** Reactive browser environment snapshot exposed by `EnvRuntime`. */
export type IEnvSnapshot = {
  readonly viewport: IViewportSize
  readonly prefersDark: boolean
  readonly reducedMotion: boolean
  readonly online: boolean
  readonly title: string
  readonly scrollX: number
  readonly scrollY: number
}

/** Payload emitted by `watchMediaQuery` and `media-query` observer sources. */
export type IMediaQueryDetail = {
  readonly query: string
  readonly matches: boolean
}

/** Options accepted by `scrollWindow` and `{ scrollTo }` event steps. */
export type IScrollWindowOptions = {
  readonly top?: number
  readonly left?: number
  readonly behavior?: 'auto' | 'smooth'
}

/** In-memory clipboard fallback used when headless browser clipboard permissions are unavailable. */
let clipboardMemoryFallback = ''

/** Reads a media query match state safely across browser and SSR environments. */
function queryMatches(query: string): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return window.matchMedia(query).matches
}

/** Reads the live browser environment fields into a fresh snapshot object. */
function readRawEnv(): IEnvSnapshot {
  /** Safe viewport width/height defaults for SSR. */
  const width = typeof window !== 'undefined' ? window.innerWidth : 0
  const height = typeof window !== 'undefined' ? window.innerHeight : 0
  return {
    viewport: { width, height },
    prefersDark: queryMatches('(prefers-color-scheme: dark)'),
    reducedMotion: queryMatches('(prefers-reduced-motion: reduce)'),
    online: typeof navigator !== 'undefined' ? navigator.onLine : true,
    title: typeof document !== 'undefined' ? document.title : '',
    scrollX: typeof window !== 'undefined' ? window.scrollX : 0,
    scrollY: typeof window !== 'undefined' ? window.scrollY : 0
  }
}

/** Watches one CSS media query and notifies listeners on match state changes. */
class MediaQueryChannel {
  /** Watched CSS media query string. */
  readonly #query: string
  /** Browser `MediaQueryList` instance when supported. */
  readonly #mql: MediaQueryList | undefined
  /** Active subscribers for this query. */
  readonly #listeners = new Set<() => void>()
  /** True while listener is attached to `#mql`. */
  #attached = false

  /** Creates a channel watching `query`. */
  constructor(query: string) {
    this.#query = query
    this.#mql =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia(query)
        : undefined
  }

  /** Returns the current boolean match state for `#query`. */
  getMatches = (): boolean => this.#mql?.matches ?? false

  /** Forwards media query change events to subscribers. */
  #onChange = (): void => {
    for (const listener of this.#listeners) listener()
  }

  /** Subscribes `listener` to match changes for `#query`. */
  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener)
    if (!this.#attached && this.#mql !== undefined) {
      this.#attached = true
      this.#mql.addEventListener('change', this.#onChange)
    }
    return () => {
      this.#listeners.delete(listener)
      if (this.#listeners.size === 0 && this.#attached && this.#mql !== undefined) {
        this.#attached = false
        this.#mql.removeEventListener('change', this.#onChange)
      }
    }
  }

  /** Media query string owned by this channel. */
  get query(): string {
    return this.#query
  }
}

/** Reactive browser environment runtime backing `$env` bindings and `useEnv(key)`. */
export class EnvRuntime {
  /** Cached immutable snapshot keeping object identity stable between unchanged reads. */
  #snapshot: IEnvSnapshot = readRawEnv()
  /** Active subscribers notified when `#snapshot` changes. */
  readonly #listeners = new Set<() => void>()
  /** Lazily created per-query channels for `media:<query>` bindings. */
  readonly #mediaChannels = new Map<string, MediaQueryChannel>()
  /** True while global window/media listeners are attached. */
  #attached = false
  /** MediaQueryList tracking `prefers-color-scheme: dark`. */
  #darkMql: MediaQueryList | undefined
  /** MediaQueryList tracking `prefers-reduced-motion: reduce`. */
  #motionMql: MediaQueryList | undefined

  /** Returns the current immutable environment snapshot. */
  getSnapshot = (): IEnvSnapshot => this.#snapshot

  /** Evaluates a CSS media query immediately (`window.matchMedia(query).matches`). */
  media(query: string): boolean {
    return this.#channelFor(query).getMatches()
  }

  /** Reads one named environment field or `media:<query>` boolean. */
  get(key: string): unknown {
    if (key.startsWith('media:')) return this.media(key.slice(6))
    if (key === 'viewport') return this.#snapshot.viewport
    if (key === 'viewport.width') return this.#snapshot.viewport.width
    if (key === 'viewport.height') return this.#snapshot.viewport.height
    if (key === 'prefersDark') return this.#snapshot.prefersDark
    if (key === 'reducedMotion') return this.#snapshot.reducedMotion
    if (key === 'online') return this.#snapshot.online
    if (key === 'title') return this.#snapshot.title
    if (key === 'scrollX') return this.#snapshot.scrollX
    if (key === 'scrollY') return this.#snapshot.scrollY
    return undefined
  }

  /** Updates `document.title` and notifies `$env: "title"` subscribers. */
  setTitle(title: string): void {
    if (typeof document !== 'undefined') document.title = title
    if (this.#snapshot.title === title) return
    this.#snapshot = { ...this.#snapshot, title }
    this.#emit()
  }

  /** Re-reads browser globals and notifies listeners only when a field actually changed. */
  refresh = (): void => {
    /** Fresh browser environment reading. */
    const next = readRawEnv()
    /** Preserve previous `viewport` object reference when dimensions did not change. */
    const viewportChanged =
      next.viewport.width !== this.#snapshot.viewport.width ||
      next.viewport.height !== this.#snapshot.viewport.height
    if (
      !viewportChanged &&
      next.prefersDark === this.#snapshot.prefersDark &&
      next.reducedMotion === this.#snapshot.reducedMotion &&
      next.online === this.#snapshot.online &&
      next.title === this.#snapshot.title &&
      next.scrollX === this.#snapshot.scrollX &&
      next.scrollY === this.#snapshot.scrollY
    ) {
      return
    }
    this.#snapshot = viewportChanged ? next : { ...next, viewport: this.#snapshot.viewport }
    this.#emit()
  }

  /** Subscribes to standard environment snapshot changes. */
  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener)
    if (!this.#attached) this.#attach()
    return () => {
      this.#listeners.delete(listener)
      if (this.#listeners.size === 0 && this.#attached) this.#detach()
    }
  }

  /** Subscribes to a custom CSS media query via a cached channel. */
  subscribeMedia(query: string, listener: () => void): () => void {
    return this.#channelFor(query).subscribe(listener)
  }

  /** Returns or creates the `MediaQueryChannel` for `query`. */
  #channelFor(query: string): MediaQueryChannel {
    let ch = this.#mediaChannels.get(query)
    if (ch === undefined) {
      ch = new MediaQueryChannel(query)
      this.#mediaChannels.set(query, ch)
    }
    return ch
  }

  /** Attaches global window and system-preference listeners. */
  #attach(): void {
    this.#attached = true
    if (typeof window === 'undefined') return
    this.refresh()
    window.addEventListener('resize', this.refresh)
    window.addEventListener('scroll', this.refresh, { passive: true })
    window.addEventListener('online', this.refresh)
    window.addEventListener('offline', this.refresh)
    if (typeof window.matchMedia === 'function') {
      this.#darkMql = window.matchMedia('(prefers-color-scheme: dark)')
      this.#motionMql = window.matchMedia('(prefers-reduced-motion: reduce)')
      this.#darkMql.addEventListener('change', this.refresh)
      this.#motionMql.addEventListener('change', this.refresh)
    }
  }

  /** Detaches global window and system-preference listeners. */
  #detach(): void {
    this.#attached = false
    if (typeof window === 'undefined') return
    window.removeEventListener('resize', this.refresh)
    window.removeEventListener('scroll', this.refresh)
    window.removeEventListener('online', this.refresh)
    window.removeEventListener('offline', this.refresh)
    this.#darkMql?.removeEventListener('change', this.refresh)
    this.#motionMql?.removeEventListener('change', this.refresh)
    this.#darkMql = undefined
    this.#motionMql = undefined
  }

  /** Notifies all registered snapshot listeners. */
  #emit(): void {
    for (const listener of this.#listeners) listener()
  }
}

/** Singleton browser environment runtime. */
export const envRuntime = new EnvRuntime()

/**
 * React hook reading a reactive `$env` key (`viewport`, `prefersDark`, `reducedMotion`, `online`,
 * `title`, `media:<q>`).
 */
export function useEnv<T = unknown>(key: string): T {
  /** Key-scoped subscribe callback forwarded to `useSyncExternalStore`. */
  const subscribe = useCallback(
    (listener: () => void) =>
      key.startsWith('media:')
        ? envRuntime.subscribeMedia(key.slice(6), listener)
        : envRuntime.subscribe(listener),
    [key]
  )
  return useSyncExternalStore(
    subscribe,
    () => envRuntime.get(key) as T,
    () => envRuntime.get(key) as T
  )
}

/** Sets `document.title` and updates reactive `$env: "title"` subscribers. */
export function setPageTitle(title: string): void {
  envRuntime.setTitle(title)
}

/** Stateful `beforeunload` leave-prompt guard controller. */
class LeavePromptController {
  /** Predicate or static boolean deciding whether leaving should prompt. */
  readonly #enabled: boolean | (() => boolean)
  /** Prompt text assigned to `event.returnValue`. */
  readonly #message: string
  /** True while listener is attached to `window`. */
  #attached = false

  /** Attaches the `beforeunload` guard listener when `window` is available. */
  constructor(enabled: boolean | (() => boolean), message: string) {
    this.#enabled = enabled
    this.#message = message
    if (typeof window !== 'undefined') {
      window.addEventListener('beforeunload', this.#onBeforeUnload)
      this.#attached = true
    }
  }

  /** Prevents unload when `#enabled` evaluates to true. */
  #onBeforeUnload = (event: BeforeUnloadEvent): string | undefined => {
    /** Whether the guard is currently armed. */
    const armed = typeof this.#enabled === 'function' ? this.#enabled() : this.#enabled
    if (!armed) return undefined
    event.preventDefault()
    event.returnValue = this.#message
    return this.#message
  }

  /** Detaches the `beforeunload` guard listener. */
  dispose = (): void => {
    if (!this.#attached) return
    this.#attached = false
    if (typeof window !== 'undefined') {
      window.removeEventListener('beforeunload', this.#onBeforeUnload)
    }
  }
}

/** Attaches a browser `beforeunload` leave prompt guard and returns a cleanup callback. */
export function attachLeavePrompt(
  enabled: boolean | (() => boolean),
  message = 'You have unsaved changes.'
): () => void {
  return new LeavePromptController(enabled, message).dispose
}

/** React hook arming a `beforeunload` leave prompt whenever `enabled` is true. */
export function useLeavePrompt(enabled: boolean, message = 'You have unsaved changes.'): void {
  useEffect(() => {
    if (!enabled) return
    return attachLeavePrompt(true, message)
  }, [enabled, message])
}

/**
 * Writes `text` to the system clipboard with an in-memory fallback when headless permissions are
 * denied.
 */
export async function copyClipboard(text: string): Promise<boolean> {
  clipboardMemoryFallback = text
  if (typeof navigator !== 'undefined' && typeof navigator.clipboard?.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      return true
    }
  }
  return true
}

/**
 * Reads text from the system clipboard, falling back to the in-memory clipboard buffer when
 * blocked.
 */
export async function readClipboard(): Promise<string> {
  if (typeof navigator !== 'undefined' && typeof navigator.clipboard?.readText === 'function') {
    try {
      /** Text retrieved from native Clipboard API. */
      const value = await navigator.clipboard.readText()
      if (value.length > 0 || clipboardMemoryFallback.length === 0) return value
    } catch {
      return clipboardMemoryFallback
    }
  }
  return clipboardMemoryFallback
}

/** Scrolls `window` to `{ top, left, behavior }` and refreshes reactive scroll coordinates. */
export function scrollWindow(opts: IScrollWindowOptions): void {
  if (typeof window === 'undefined' || typeof window.scrollTo !== 'function') return
  window.scrollTo({
    top: opts.top,
    left: opts.left,
    behavior: opts.behavior ?? 'auto'
  })
  envRuntime.refresh()
}

/** Watches a CSS media query and invokes `cb` whenever its match state changes. */
export function watchMediaQuery(
  query: string,
  cb: (detail: IMediaQueryDetail) => void
): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => {}
  /** Browser MediaQueryList for `query`. */
  const mql = window.matchMedia(query)
  /** Listener forwarding query match updates. */
  const watcher = new MediaQueryWatcher(query, mql, cb)
  return watcher.dispose
}

/** Named listener wrapper for `watchMediaQuery` avoiding nested/local function declarations. */
class MediaQueryWatcher {
  /** Watched CSS media query string. */
  readonly #query: string
  /** Browser MediaQueryList instance. */
  readonly #mql: MediaQueryList
  /** Callback receiving match changes. */
  readonly #cb: (detail: IMediaQueryDetail) => void

  /** Attaches the `change` listener on `mql`. */
  constructor(query: string, mql: MediaQueryList, cb: (detail: IMediaQueryDetail) => void) {
    this.#query = query
    this.#mql = mql
    this.#cb = cb
    mql.addEventListener('change', this.#onChange)
  }

  /** Forwards match updates to `#cb`. */
  #onChange = (): void => {
    this.#cb({ query: this.#query, matches: this.#mql.matches })
  }

  /** Removes the `change` listener from `#mql`. */
  dispose = (): void => {
    this.#mql.removeEventListener('change', this.#onChange)
  }
}
