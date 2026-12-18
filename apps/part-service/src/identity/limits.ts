import { SIGN_IN } from '../service-rules.ts'

/** Most keys one sign-up limit table holds; inserting into a full table evicts the oldest key. */
export const SIGNUP_LIMIT_MAX_KEYS = SIGN_IN.signUp.tracked

/**
 * Sliding-window counter per key (sign-up per email key and per source address). Bounded: at most
 * `SIGNUP_LIMIT_MAX_KEYS` keys, evicting the earliest inserted key in O(1); `sweep` deletes keys
 * with no timestamp left in the window. Process-local; a restart clears it.
 */
export class SlidingLimit {
  /** Times per key, oldest first. */
  readonly #times = new Map<string, number[]>()
  /** Allowed count per window. */
  readonly #limit: number
  /** Window length. */
  readonly #windowMs: number

  /** Creates a limit of `limit` per `windowMs`. */
  constructor(limit: number, windowMs: number) {
    this.#limit = limit
    this.#windowMs = windowMs
  }

  /** Number of tracked keys. */
  get size(): number {
    return this.#times.size
  }

  /** Records one attempt; false when the key already used its limit (nothing recorded then). */
  admit(key: string, now: number): boolean {
    /** Times inside the window. */
    const times = (this.#times.get(key) ?? []).filter((time) => now - time < this.#windowMs)
    if (times.length >= this.#limit) return false
    times.push(now)
    if (!this.#times.has(key) && this.#times.size >= SIGNUP_LIMIT_MAX_KEYS) {
      /** Earliest key. */
      const first = this.#times.keys().next()
      if (first.done !== true) this.#times.delete(first.value)
    }
    this.#times.set(key, times)
    return true
  }

  /** Deletes keys whose newest time left the window; linear in the table. */
  sweep(now: number): void {
    for (const [key, times] of this.#times)
      if (times.length === 0 || now - (times[times.length - 1] as number) >= this.#windowMs)
        this.#times.delete(key)
  }
}
