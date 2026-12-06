import type { CatalogStore } from '../store.ts'
import { StoreKey } from '../text.ts'
import type { IMailMessage, IMailer } from './types.ts'

/**
 * Local outbox, the only mailer of this stage (assembled only with `serve --dev`). Each mail is one
 * key `id/outbox/<ts>/<seq>`; the sequence counter is read and written in the same transaction, so
 * two mails in one millisecond never share a key. O(1) per mail.
 */
export class LocalOutbox implements IMailer {
  /** Store. */
  readonly #store: CatalogStore
  /** Service clock. */
  readonly #clock: () => number

  /** Binds the outbox. */
  constructor(store: CatalogStore, clock: () => number) {
    this.#store = store
    this.#clock = clock
  }

  /** Stores one mail. */
  async send(message: IMailMessage, signal: AbortSignal): Promise<void> {
    signal.throwIfAborted()
    /** Time. */
    const at = new Date(this.#clock()).toISOString()
    await this.#store.transaction(async (tx) => {
      /** Next sequence. */
      const seq = ((await tx.json<number>(StoreKey.identity.outboxSeq())) ?? 0) + 1
      await tx.put(StoreKey.identity.outboxSeq(), seq)
      await tx.put(StoreKey.identity.outbox(at, seq), { ...message, sentAt: at })
    })
  }
}
