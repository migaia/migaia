/**
 * Editor-only metadata persistence writer (`@migaia/part-plugin-studio`). Never imported by
 * generated business applications; owned exclusively by Studio editors.
 */

/** Toolbar write status reported by `DraftWriter`. */
export type IDraftWriteStatus = {
  readonly phase: 'idle' | 'writing' | 'error'
  readonly error?: string
  readonly lastWriteMs?: number
}

/** Configuration options for `DraftWriter`. */
export type IDraftWriterOptions<TDraft> = {
  readonly debounceMs?: number
  readonly urlFor: (draft: TDraft) => string
  readonly onStatus: (status: IDraftWriteStatus) => void
  readonly onWritten: (ok: boolean) => Promise<void> | void
  readonly fetchImpl?: typeof globalThis.fetch
}

/** Serialized, debounced page writer with single-flight coalescing (editor-only). */
export class DraftWriter<TDraft extends { readonly id: string }> {
  /** Debounce delay in milliseconds before dispatching a write. */
  readonly #debounceMs: number
  /** Endpoint URL resolver for a given draft payload. */
  readonly #urlFor: (draft: TDraft) => string
  /** Callback notified on phase transitions (`writing`, `idle`, `error`). */
  readonly #onStatus: (status: IDraftWriteStatus) => void
  /** Callback notified after a write completes on disk. */
  readonly #onWritten: (ok: boolean) => Promise<void> | void
  /** Fetch implementation used to submit serialized drafts. */
  readonly #fetchImpl: typeof globalThis.fetch
  /** Pending debounce timer handle. */
  #timer: ReturnType<typeof setTimeout> | undefined
  /** Whether a write HTTP request is currently in flight. */
  #inFlight = false
  /** Latest queued draft awaiting write (intermediate drafts are coalesced). */
  #queued: TDraft | undefined

  /** Creates a writer for auto-saving metadata drafts. */
  constructor(options: IDraftWriterOptions<TDraft>) {
    this.#debounceMs = options.debounceMs ?? 150
    this.#urlFor = options.urlFor
    this.#onStatus = options.onStatus
    this.#onWritten = options.onWritten
    this.#fetchImpl = options.fetchImpl ?? globalThis.fetch
  }

  /** Timer callback flushing the queued draft after the debounce window. */
  #onTimer = (): void => {
    this.#timer = undefined
    void this.#drain()
  }

  /** Schedules a debounced write, replacing any pending queued draft. */
  schedule(draft: TDraft): void {
    this.#queued = draft
    if (this.#timer !== undefined) clearTimeout(this.#timer)
    this.#timer = setTimeout(this.#onTimer, this.#debounceMs)
  }

  /** Writes immediately (for undo/redo or structural edits), bypassing debounce. */
  flush(draft: TDraft): Promise<void> {
    if (this.#timer !== undefined) {
      clearTimeout(this.#timer)
      this.#timer = undefined
    }
    this.#queued = draft
    return this.#drain()
  }

  /** Cancels any pending debounced write timer. */
  cancel(): void {
    if (this.#timer !== undefined) {
      clearTimeout(this.#timer)
      this.#timer = undefined
    }
    this.#queued = undefined
  }

  /** Sends queued drafts one at a time, looping when a newer draft arrived during flight. */
  async #drain(): Promise<void> {
    if (this.#inFlight) return
    while (this.#queued !== undefined) {
      /** Draft snapshot popped for this write cycle. */
      const draft = this.#queued
      this.#queued = undefined
      this.#inFlight = true
      /** Monotonic timestamp marking write start. */
      const startedAt = performance.now()
      this.#onStatus({ phase: 'writing' })
      try {
        /** HTTP response from the page write endpoint. */
        const res = await this.#fetchImpl(this.#urlFor(draft), {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(draft)
        })
        /** Decoded JSON acknowledgement from the server. */
        const payload = (await res.json()) as { readonly ok?: boolean; readonly error?: string }
        /** Elapsed round-trip write time in ms. */
        const elapsed = Math.round(performance.now() - startedAt)
        if (res.ok && payload.ok !== false) {
          this.#onStatus({ phase: 'idle', lastWriteMs: elapsed })
          await this.#onWritten(true)
        } else {
          this.#onStatus({
            phase: 'error',
            error: payload.error ?? `Write failed (${res.status})`,
            lastWriteMs: elapsed
          })
          await this.#onWritten(false)
        }
      } catch (error) {
        this.#onStatus({
          phase: 'error',
          error: error instanceof Error ? error.message : String(error)
        })
      } finally {
        this.#inFlight = false
      }
    }
  }
}
