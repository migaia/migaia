/**
 * Runtime-neutral Studio immediate-preview session (`session.ts`):
 *
 * - Immediate-preview editing without a Save button (debounced coalescing <= 150ms, optimistic `base`
 *   revision checking throwing `EDIT_CONFLICT`, pluggable persist/check/emit sync adapter,
 *   last-good-output preservation on broken metadata, and `EditHistory` undo/redo).
 */
import type { IPage } from '@migaia/part-host'
import { createStudioError, PartStudioErrorCode } from './error-code.ts'
import { EditHistory } from './history.ts'
import { studioErrorText } from './text.ts'

/** Diagnostic problem returned by a preview sync adapter when metadata validation fails. */
export type ISessionProblem = {
  readonly code?: string
  readonly message: string
  readonly where?: string
  readonly severity?: string
}

/** Adapter supplied by the host environment (Node CLI/dev server or browser) to persist & sync. */
export type IStudioSessionSyncResult = {
  readonly writtenFiles: readonly string[]
  readonly problems: readonly ISessionProblem[]
}

/** Host adapter invoked by `StudioPreviewSession` on every debounced flush, undo, or redo. */
export type IStudioSessionAdapter = {
  readonly persistAndSync: (
    page: IPage
  ) => IStudioSessionSyncResult | Promise<IStudioSessionSyncResult>
}

/** Options configuring `StudioPreviewSession`. */
export type IStudioPreviewSessionOptions = {
  readonly initialPage: IPage
  readonly adapter: IStudioSessionAdapter
  readonly debounceMs?: number
  readonly historyCapacity?: number
}

/** Result of flushing an edit through persist, validation, and optional code generation. */
export type IPreviewSyncResult = {
  readonly ok: boolean
  readonly revision: number
  readonly durationMs: number
  readonly writtenFiles: readonly string[]
  readonly problems: readonly ISessionProblem[]
  readonly preservedLastGoodOutput: boolean
}

/**
 * Immediate-preview editor session (`StudioPreviewSession`): Coalesces rapid edits in a short
 * debounce window (<= 150ms), validates optimistic `base` revisions (throwing `EDIT_CONFLICT`),
 * persists changes immediately with no Save button, preserves the last good generated output when
 * metadata has problems, and supports `EditHistory` undo/redo.
 */
export class StudioPreviewSession {
  /** Host persistence and regeneration adapter. */
  readonly #adapter: IStudioSessionAdapter
  /** Active debounce window capped at 150ms. */
  readonly #debounceMs: number
  /** Current authoritative page state. */
  #page: IPage
  /** Monotonic document revision checked against caller-supplied `base`. */
  #revision = 0
  /** Ring-buffered undo/redo stack. */
  readonly #history: EditHistory<IPage>
  /** Pending debounce timer handle when coalescing edits. */
  #timer: ReturnType<typeof setTimeout> | undefined
  /** Pending promise resolvers waiting for the next debounced flush. */
  #pendingResolvers: ((res: IPreviewSyncResult) => void)[] = []
  /** Last successful sync result. */
  #lastGoodResult: IPreviewSyncResult | undefined
  /** Number of actual `persistAndSync` flushes executed (proves coalescing). */
  #flushCount = 0

  /** Opens an immediate-preview session starting from `options.initialPage`. */
  constructor(options: IStudioPreviewSessionOptions) {
    this.#adapter = options.adapter
    this.#debounceMs = Math.min(150, Math.max(0, options.debounceMs ?? 40))
    this.#page = structuredClone(options.initialPage)
    this.#history = new EditHistory<IPage>(options.historyCapacity ?? 100)
  }

  /** Returns the current page revision counter. */
  getRevision(): number {
    return this.#revision
  }

  /** Returns the current page snapshot. */
  getPage(): IPage {
    return this.#page
  }

  /** Returns how many coalesced disk/preview flushes have executed. */
  getFlushCount(): number {
    return this.#flushCount
  }

  /**
   * Queues an immediate-preview edit. If `base` is provided and does not match the current
   * revision, throws coded `PartStudioErrorCode.editConflict` (`EDIT_CONFLICT`) immediately.
   * Multiple edits arriving within the debounce window coalesce into a single persist + sync.
   */
  scheduleEdit(nextPage: IPage, base?: number): Promise<IPreviewSyncResult> {
    if (base !== undefined && base !== this.#revision) {
      throw createStudioError(
        PartStudioErrorCode.editConflict,
        studioErrorText.editConflict(base, this.#revision),
        undefined,
        { expectedBase: base, currentRevision: this.#revision }
      )
    }
    /** Snapshot prior to applying this edit. */
    const before = this.#page
    this.#page = structuredClone(nextPage)
    this.#revision += 1
    this.#history.push({ blueprintId: this.#page.id, before, after: this.#page })

    /** Deferred resolver settled when the coalesced flush completes. */
    const deferred = Promise.withResolvers<IPreviewSyncResult>()
    this.#pendingResolvers.push(deferred.resolve)
    if (this.#timer !== undefined) clearTimeout(this.#timer)
    this.#timer = setTimeout(() => {
      void this.#flushPending()
    }, this.#debounceMs)
    return deferred.promise
  }

  /** Immediately flushes the current page through `adapter.persistAndSync`. */
  async flushNow(): Promise<IPreviewSyncResult> {
    if (this.#timer !== undefined) {
      clearTimeout(this.#timer)
      this.#timer = undefined
    }
    /** Start timestamp for end-to-end write + regenerate timing. */
    const startedAt = performance.now()
    this.#flushCount += 1
    /** Outcome returned by the host persistence and regeneration adapter. */
    const outcome = await this.#adapter.persistAndSync(this.#page)
    /** Elapsed duration rounded to 0.01ms. */
    const durationMs = Math.round((performance.now() - startedAt) * 100) / 100

    if (outcome.problems.length > 0) {
      return {
        ok: false,
        revision: this.#revision,
        durationMs,
        writtenFiles: [],
        problems: outcome.problems,
        preservedLastGoodOutput: this.#lastGoodResult !== undefined
      }
    }

    /** Successful preview sync snapshot. */
    const result: IPreviewSyncResult = {
      ok: true,
      revision: this.#revision,
      durationMs,
      writtenFiles: outcome.writtenFiles,
      problems: [],
      preservedLastGoodOutput: false
    }
    this.#lastGoodResult = result
    return result
  }

  /** Undoes the last edit and flushes the restored page immediately. */
  async undo(): Promise<IPreviewSyncResult | undefined> {
    const step = this.#history.undo()
    if (step === undefined) return undefined
    this.#page = step.before
    this.#revision += 1
    return this.flushNow()
  }

  /** Re-applies the last undone edit and flushes the restored page immediately. */
  async redo(): Promise<IPreviewSyncResult | undefined> {
    const step = this.#history.redo()
    if (step === undefined) return undefined
    this.#page = step.after
    this.#revision += 1
    return this.flushNow()
  }

  /** Cancels any pending debounce timer without flushing. */
  dispose(): void {
    if (this.#timer !== undefined) {
      clearTimeout(this.#timer)
      this.#timer = undefined
    }
    this.#pendingResolvers = []
  }

  /** Executes a coalesced flush and settles every waiting edit promise. */
  async #flushPending(): Promise<void> {
    this.#timer = undefined
    /** Resolvers waiting on this coalesced write cycle. */
    const resolvers = this.#pendingResolvers
    this.#pendingResolvers = []
    /** Sync outcome shared across all coalesced callers. */
    const result = await this.flushNow()
    for (const resolveFn of resolvers) resolveFn(result)
  }
}
