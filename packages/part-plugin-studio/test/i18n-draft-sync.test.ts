import { describe, expect, it } from 'vitest'
import type { IUnit } from '../src/helpers/types.ts'
import { resolveI18nField } from '../src/studio-helpers/i18n-catalog.ts'
import { syncI18nDraft } from '../src/studio-helpers/i18n-input-pair.tsx'

describe('bilingual input draft sync', () => {
  it('keeps a typed draft while the catalog value is not known yet', () => {
    // After the first commit the text becomes a message reference whose catalog value loads later.
    expect(syncI18nDraft(undefined, '运行', false)).toBe('运行')
  })

  it('takes a known catalog value into a field that is not being edited', () => {
    expect(syncI18nDraft('运行', '', false)).toBe('运行')
    expect(syncI18nDraft('', 'stale', false)).toBe('')
  })

  it('never replaces the draft of the field being edited', () => {
    expect(syncI18nDraft('server value', 'typing', true)).toBe('typing')
  })
})

describe('catalog lookup for a message reference', () => {
  /** Messages unit that does not hold the key yet (the editor state lags behind the edit). */
  const staleUnit: IUnit = {
    kind: 'messages',
    id: 'common',
    path: 'messages/common.ts',
    config: { locales: { en: { other: 'Other' }, zh: { other: '其他' } } }
  }

  it('reports an unknown value, not an empty text, when the catalog lacks the key', () => {
    /** Lookup of a key the stale catalog does not hold. */
    const field = resolveI18nField([staleUnit], { $t: 'home.action-btn-1.label' })
    expect(field.isMessageRef).toBe(true)
    expect(field.zh).toBeUndefined()
    expect(field.en).toBeUndefined()
  })
})
