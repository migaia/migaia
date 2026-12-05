/**
 * The i18n runtime keeps the catalogs it starts with by reference: constructing it reads no message
 * record, so an app with large catalogs (the editor) pays nothing per message at boot. A lazy load
 * that adds messages to a namespace and locale the app shipped builds a new record, so the app's
 * own catalog object is never changed and earlier messages stay readable.
 */
import { describe, expect, it } from 'vitest'
import { I18nRuntime } from '../src/shell/index.ts'

/** Message record that counts how often its keys are listed or read through a spread. */
function countedMessages(messages: Record<string, string>): {
  readonly record: Record<string, string>
  readonly reads: () => number
} {
  /** Key listings seen so far. */
  let listings = 0
  /** Record that counts key listings. */
  const record = new Proxy(messages, {
    ownKeys: (target) => {
      listings += 1
      return Reflect.ownKeys(target)
    }
  })
  return { record, reads: () => listings }
}

describe('i18n catalog sharing', () => {
  it('reads no message record when constructed', () => {
    /** Counted English messages. */
    const en = countedMessages({ hello: 'Hello' })
    /** Runtime over the counted catalog. */
    const i18n = new I18nRuntime('en', { app: { en: en.record } })
    expect([en.reads(), i18n.t('app:hello')]).toEqual([0, 'Hello'])
  })

  it('merges a lazy load into a new record and leaves the shipped catalog unchanged', async () => {
    /** Shipped English messages. */
    const shipped = { hello: 'Hello' }
    /** Runtime starting from the shipped catalog. */
    const i18n = new I18nRuntime('en', { app: { en: shipped } })
    i18n.registerLazy('app', 'en', async () => ({ bye: 'Bye' }))
    await i18n.loadLocale('en')
    expect([i18n.t('app:hello'), i18n.t('app:bye'), shipped]).toEqual([
      'Hello',
      'Bye',
      { hello: 'Hello' }
    ])
  })
})
