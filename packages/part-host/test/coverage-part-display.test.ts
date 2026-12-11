import { describe, expect, it } from 'vitest'
import {
  extractUnitDescription,
  extractUnitTitle,
  normalizeLocaleTag,
  normalizeUiLocale,
  resolveLocalizedExampleProps,
  resolveLocalizedExampleValue,
  resolveLocalizedText,
  resolvePartDisplayInfo,
  type IPartMessageCatalogs
} from '../src/part-display.ts'

/** Locale-keyed message catalogs. */
const LOCALE_MESSAGES: IPartMessageCatalogs = {
  zh: { 'ui:save': '保存', 'part.card.title': '卡片' },
  en: { 'ui:save': 'Save', cancel: 'Cancel', 'card.description': 'A card' }
}

/** Flat message catalog for the active locale. */
const FLAT_MESSAGES: IPartMessageCatalogs = {
  greet: ' Hello ',
  leaf: 'Leaf text',
  blank: '  '
}

describe('locale tags', () => {
  it('normalizes tags to their primary subtag and UI locale', () => {
    expect(normalizeLocaleTag(' zh_CN ')).toBe('zh')
    expect(normalizeLocaleTag('EN-us')).toBe('en')
    expect(normalizeLocaleTag('fr')).toBe('fr')
    expect(normalizeUiLocale('zh-TW')).toBe('zh')
    expect(normalizeUiLocale('en-GB')).toBe('en')
    expect(normalizeUiLocale('fr')).toBe('en')
    expect(normalizeUiLocale(undefined, 'zh')).toBe('zh')
  })
})

describe('resolveLocalizedText', () => {
  it('resolves strings, message refs and locale dictionaries with fallbacks', () => {
    expect(resolveLocalizedText(undefined, 'en')).toBe('')
    expect(resolveLocalizedText('   ', 'en')).toBe('')
    expect(resolveLocalizedText(' plain ', 'en')).toBe('plain')
    // A string that names a message key is translated.
    expect(resolveLocalizedText('ui:save', 'zh-CN', LOCALE_MESSAGES)).toBe('保存')
    // A namespaced key falls back to its leaf key.
    expect(resolveLocalizedText('app:cancel', 'en', LOCALE_MESSAGES)).toBe('Cancel')
    expect(resolveLocalizedText({ $t: 'greet' }, 'en', FLAT_MESSAGES)).toBe('Hello')
    expect(resolveLocalizedText({ $t: 'ns:leaf' }, 'en', FLAT_MESSAGES)).toBe('Leaf text')
    expect(resolveLocalizedText({ $t: 'blank' }, 'en', FLAT_MESSAGES)).toBe('')
    expect(resolveLocalizedText({ $t: 'nope' }, 'en')).toBe('')
    expect(resolveLocalizedText({ $t: 'ns:' }, 'en', FLAT_MESSAGES)).toBe('')
    expect(resolveLocalizedText({ 'zh-CN': '简', zh: '中', en: 'En' }, 'zh-CN')).toBe('简')
    expect(resolveLocalizedText({ zh: '中', en: 'En' }, 'zh-TW')).toBe('中')
    expect(resolveLocalizedText({ zh: '中', en: ' ' }, 'fr')).toBe('中')
    expect(resolveLocalizedText({ ja: '日本' }, 'fr')).toBe('日本')
    expect(resolveLocalizedText({ ja: ' ' }, 'fr')).toBe('')
  })
})

describe('extractUnitTitle and extractUnitDescription', () => {
  it('prefer editor metadata, then top-level fields, and skip empty values', () => {
    expect(extractUnitTitle(undefined)).toBeUndefined()
    expect(extractUnitTitle(null as never)).toBeUndefined()
    expect(extractUnitTitle({ editor: { title: ' ' }, label: 'Label' })).toBe('Label')
    expect(extractUnitTitle({ editor: { label: { $t: 'k' } } })).toEqual({ $t: 'k' })
    expect(extractUnitTitle({ title: { $t: ' ' } })).toBeUndefined()
    expect(extractUnitTitle({ title: { zh: '', en: 'Title' } })).toEqual({ zh: '', en: 'Title' })
    expect(extractUnitTitle({ title: { zh: '' } })).toBeUndefined()
    expect(extractUnitTitle({ title: { zh: 1 } })).toBeUndefined()
    expect(extractUnitTitle({ title: {} })).toBeUndefined()
    expect(extractUnitTitle({ title: ['x'] })).toBeUndefined()
    expect(extractUnitTitle({ editor: null, title: 3 })).toBeUndefined()
    expect(extractUnitDescription(undefined)).toBeUndefined()
    expect(extractUnitDescription({ editor: { description: 'Ed' }, description: 'Top' })).toBe('Ed')
    expect(extractUnitDescription({ editor: 'x', description: 'Top' })).toBe('Top')
    expect(extractUnitDescription({})).toBeUndefined()
  })
})

describe('resolvePartDisplayInfo', () => {
  it('uses declared metadata before conventional message keys', () => {
    expect(
      resolvePartDisplayInfo(
        {
          id: 'card',
          editor: { title: { zh: '编辑卡片', en: 'Edit card' }, category: 'Layout' },
          config: { description: { $t: 'ui:save' } }
        },
        'zh',
        LOCALE_MESSAGES
      )
    ).toEqual({ label: '编辑卡片', description: '保存', category: 'Layout', hasTitle: true })
  })

  it('falls back to conventional message keys, then the raw id', () => {
    expect(resolvePartDisplayInfo({ id: 'shadcn:card' }, 'zh', LOCALE_MESSAGES)).toEqual({
      label: '卡片',
      // Missing in zh, the description falls back to the English catalog.
      description: 'A card',
      category: '',
      hasTitle: true
    })
    // The title is missing in English, so the Chinese catalog answers last.
    expect(resolvePartDisplayInfo({ id: 'card' }, 'en', LOCALE_MESSAGES)).toEqual({
      label: '卡片',
      description: 'A card',
      category: '',
      hasTitle: true
    })
    expect(resolvePartDisplayInfo({ id: ' raw ' }, 'en')).toEqual({
      label: 'raw',
      description: '',
      category: '',
      hasTitle: false
    })
    expect(resolvePartDisplayInfo({}, 'en', LOCALE_MESSAGES).label).toBe('')
  })
})

describe('localized editor examples', () => {
  it('resolves nested message refs and locale dictionaries, keeping other values', () => {
    expect(resolveLocalizedExampleProps(undefined, 'en')).toEqual({})
    expect(
      resolveLocalizedExampleProps(
        {
          title: { zh: '标题', en: 'Title' },
          action: { $t: 'ui:save' },
          missing: { $t: 'no.key' },
          items: [{ label: { 'en-US': 'One', en: 'one' } }, 2, null],
          style: { color: 'red', size: 3 },
          // Not a locale dictionary: a non-locale key keeps it a plain record.
          mixed: { zh: '中', other: 'x' },
          // Locale keys without a primary language stay a plain record.
          regional: { 'zh-TW': '繁' },
          empty: {},
          count: 4
        },
        'en-US',
        LOCALE_MESSAGES
      )
    ).toEqual({
      title: 'Title',
      action: 'Save',
      missing: 'no.key',
      items: [{ label: 'One' }, 2, null],
      style: { color: 'red', size: 3 },
      mixed: { zh: '中', other: 'x' },
      regional: { 'zh-TW': '繁' },
      empty: {},
      count: 4
    })
    expect(resolveLocalizedExampleValue({ zh: ' ', en: ' ' }, 'en')).toBe('')
    expect(resolveLocalizedExampleValue('text', 'en')).toBe('text')
  })
})
