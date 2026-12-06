/** One queue entry: the tail promise every new task waits for. */
type IQueueEntry = { tail: Promise<void> }

/**
 * Serializes writes per scope key (tenant, workspace, project, user or email). Each key keeps only
 * its current tail; when a task finishes and nothing queued behind it, the entry is deleted, so the
 * table holds exactly the keys with queued work. A task holding several keys acquires them in the
 * order given (callers pass a fixed order), so two tasks never wait on each other in a cycle.
 */
export class ScopeQueue {
  /** Current tail per scope key. */
  readonly #entries = new Map<string, IQueueEntry>()

  /** Number of keys with queued work; the table never keeps idle keys. */
  get size(): number {
    return this.#entries.size
  }

  /**
   * Runs `task` once every key's earlier tasks finished. The task's failure is returned to the
   * caller and never blocks later tasks on the same keys.
   */
  async run<T>(keys: readonly string[], task: () => Promise<T>): Promise<T> {
    /** Releases the task holds on each key, filled as keys are acquired. */
    const releases: (() => void)[] = []
    /** Earlier tails to wait for, in key order. */
    const waits: Promise<void>[] = []
    for (const key of keys) {
      /** Resolver of this task's tail on the key. */
      let release!: () => void
      /** This task's tail. */
      const done = new Promise<void>((resolve) => (release = resolve))
      /** Earlier entry of the key. */
      const previous = this.#entries.get(key)
      /** Entry now ending with this task. */
      const entry: IQueueEntry = { tail: done }
      this.#entries.set(key, entry)
      if (previous !== undefined) waits.push(previous.tail)
      releases.push(() => this.#release(key, entry, release))
    }
    try {
      for (const wait of waits) await wait
      return await task()
    } finally {
      for (const release of releases) release()
    }
  }

  /** Resolves the task's tail and drops the entry when no later task replaced it. */
  #release(key: string, entry: IQueueEntry, resolve: () => void): void {
    resolve()
    if (this.#entries.get(key) === entry) this.#entries.delete(key)
  }
}
