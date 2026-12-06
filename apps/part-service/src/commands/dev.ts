import type { ICommandInput } from '@migaia/part-contract/commands'
import { normalizeEmail } from '../identity/email.ts'
import type { IMailMessage } from '../identity/types.ts'
import { StoreKey } from '../text.ts'
import type { ICommandContext, ICommandHandlers, ICommandOutcome } from './context.ts'

/** Stored outbox mail. */
type IStoredMail = IMailMessage & { readonly sentAt: string }

/**
 * `dev.outbox`, registered only with `serve --dev`: the local outbox newest first, optionally for
 * one normalized address. The outbox exists only in development, so a full scan is acceptable and
 * stays linear in its size.
 */
export class DevCommands {
  /** Handler table. */
  table(): ICommandHandlers {
    return { 'dev.outbox': { run: (c, i: ICommandInput<'dev.outbox'>) => this.outbox(c, i) } }
  }

  /** One page of the outbox. */
  async outbox(
    context: ICommandContext,
    input: ICommandInput<'dev.outbox'>
  ): Promise<ICommandOutcome> {
    /** Address filter. */
    const to = input.to === undefined ? undefined : normalizeEmail(input.to, 'to')
    /** Prefix. */
    const prefix = StoreKey.identity.outboxPrefix()
    /** Matching mails, newest first. */
    const mails = (await context.tx.scan<IStoredMail>(prefix))
      .filter((entry) => to === undefined || entry.value.to === to)
      .reverse()
    /** Start index. */
    const start =
      input.cursor === undefined
        ? 0
        : Math.max(0, mails.findIndex((entry) => entry.key === input.cursor) + 1)
    /** Limit. */
    const limit = input.limit ?? 50
    /** Page. */
    const page = mails.slice(start, start + limit)
    /** Rows. */
    const items = page.map((entry) => ({
      id: entry.key.slice(prefix.length),
      kind: entry.value.kind,
      to: entry.value.to,
      subject: entry.value.subject,
      text: entry.value.text,
      createdAt: entry.value.sentAt,
      ...(entry.value.link === undefined ? {} : { link: entry.value.link })
    }))
    return {
      output:
        start + limit < mails.length
          ? { items, next: (page[page.length - 1] as { key: string }).key }
          : { items }
    }
  }
}
