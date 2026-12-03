import { describe, expect, it } from 'vitest'
import {
  DEFAULT_UI_LOCALE,
  extractUnitDescription,
  extractUnitTitle,
  normalizeLocaleTag,
  normalizeUiLocale,
  resolvePartDisplayInfo,
  type IPartMessageCatalogs
} from '../src/define.ts'
import {
  normalizeUiLocale as normalizeFromIndex,
  resolvePartDisplayInfo as resolveFromIndex
} from '../src/index.ts'

describe('resolvePartDisplayInfo', () => {
  it('is exported identically from both browser-safe define.ts and main index.ts', () => {
    expect(resolveFromIndex).toBe(resolvePartDisplayInfo)
  })

  it('resolves locale-keyed dictionaries on editor.title, editor.description, and editor.category', () => {
    const part = {
      id: 'shadcn:button',
      editor: {
        title: { zh: '按钮', en: 'Button' },
        description: { zh: '触发页面操作的主按钮', en: 'Primary action button' },
        category: { zh: '基础控件', en: 'Controls' }
      }
    }

    expect(resolvePartDisplayInfo(part, 'zh-CN')).toEqual({
      label: '按钮',
      description: '触发页面操作的主按钮',
      category: '基础控件',
      hasTitle: true
    })
    expect(resolvePartDisplayInfo(part, 'en-US')).toEqual({
      label: 'Button',
      description: 'Primary action button',
      category: 'Controls',
      hasTitle: true
    })
  })

  it('resolves $t message references and conventional keys from locale-keyed or flat catalogs', () => {
    const messages: IPartMessageCatalogs = {
      zh: {
        'card.title': '卡片',
        'card.desc': '分组展示相关内容的容器',
        'card.cat': '容器',
        'part.shadcn:tabs.title': '标签页',
        'part.shadcn:tabs.description': '在多个视图间切换',
        'part.shadcn:tabs.category': '导航'
      },
      en: {
        'card.title': 'Card',
        'card.desc': 'Grouped content container',
        'card.cat': 'Containers',
        'part.shadcn:tabs.title': 'Tabs',
        'part.shadcn:tabs.description': 'Switch between views',
        'part.shadcn:tabs.category': 'Navigation'
      }
    }

    const cardPart = {
      id: 'shadcn:card',
      config: {
        editor: {
          title: { $t: 'shadcn:card.title' },
          description: { $t: 'card.desc' },
          category: { $t: 'card.cat' }
        }
      }
    }

    expect(resolvePartDisplayInfo(cardPart, 'zh', messages)).toEqual({
      label: '卡片',
      description: '分组展示相关内容的容器',
      category: '容器',
      hasTitle: true
    })
    expect(resolvePartDisplayInfo(cardPart, 'en', messages)).toEqual({
      label: 'Card',
      description: 'Grouped content container',
      category: 'Containers',
      hasTitle: true
    })

    const tabsPart = { id: 'shadcn:tabs' }
    expect(resolvePartDisplayInfo(tabsPart, 'zh', messages)).toEqual({
      label: '标签页',
      description: '在多个视图间切换',
      category: '导航',
      hasTitle: true
    })
    expect(resolvePartDisplayInfo(tabsPart, 'en', messages)).toEqual({
      label: 'Tabs',
      description: 'Switch between views',
      category: 'Navigation',
      hasTitle: true
    })
  })

  it('prefers editor metadata over top-level config fields and falls back to raw id without humanizing', () => {
    const overridden = {
      id: 'acme:stats-card',
      title: 'Top Title',
      description: 'Top Desc',
      editor: {
        title: 'Editor Title',
        description: 'Editor Desc',
        category: 'Metrics'
      }
    }
    expect(resolvePartDisplayInfo(overridden, 'en')).toEqual({
      label: 'Editor Title',
      description: 'Editor Desc',
      category: 'Metrics',
      hasTitle: true
    })

    // Missing metadata -> raw id verbatim with hasTitle=false (never synthesized English).
    expect(resolvePartDisplayInfo({ id: 'shadcn:data-table' }, 'en')).toEqual({
      label: 'shadcn:data-table',
      description: '',
      category: '',
      hasTitle: false
    })
    expect(resolvePartDisplayInfo({ id: 'fulfillment-state' }, 'zh')).toEqual({
      label: 'fulfillment-state',
      description: '',
      category: '',
      hasTitle: false
    })
  })

  it('extracts raw localized title and description from material and part configs', () => {
    const storeCfg = {
      kind: 'store' as const,
      title: { zh: '筛选条件', en: 'Order Filters' },
      description: { zh: '页面筛选状态', en: 'Page filter state' },
      initial: 'initial'
    }
    expect(extractUnitTitle(storeCfg)).toEqual({ zh: '筛选条件', en: 'Order Filters' })
    expect(extractUnitDescription(storeCfg)).toEqual({
      zh: '页面筛选状态',
      en: 'Page filter state'
    })
    expect(resolvePartDisplayInfo({ id: 'filters', config: storeCfg }, 'zh')).toEqual({
      label: '筛选条件',
      description: '页面筛选状态',
      category: '',
      hasTitle: true
    })
    expect(extractUnitTitle({ kind: 'store', initial: 'initial' })).toBeUndefined()
    expect(extractUnitDescription({ kind: 'store', initial: 'initial' })).toBeUndefined()
  })

  it('falls back to en/zh when requested locale is missing from a localized dictionary', () => {
    const part = {
      id: 'graphics:dot-grid',
      title: { en: 'Dot Grid' },
      description: { zh: '点阵画布背景' }
    }
    expect(resolvePartDisplayInfo(part, 'fr')).toEqual({
      label: 'Dot Grid',
      description: '点阵画布背景',
      category: '',
      hasTitle: true
    })
  })

  it('normalizes UI locales consistently through normalizeUiLocale with one default across browser and node barrels', () => {
    expect(normalizeFromIndex).toBe(normalizeUiLocale)
    expect(DEFAULT_UI_LOCALE).toBe('en')
    expect(normalizeUiLocale('zh')).toBe('zh')
    expect(normalizeUiLocale('zh-CN')).toBe('zh')
    expect(normalizeUiLocale('ZH_tw')).toBe('zh')
    expect(normalizeUiLocale('en')).toBe('en')
    expect(normalizeUiLocale('en-US')).toBe('en')
    expect(normalizeUiLocale(undefined)).toBe(DEFAULT_UI_LOCALE)
    expect(normalizeUiLocale('')).toBe(DEFAULT_UI_LOCALE)
    expect(normalizeUiLocale('fr-FR')).toBe(DEFAULT_UI_LOCALE)
    expect(normalizeUiLocale(undefined, 'zh')).toBe('zh')
    expect(normalizeUiLocale('', 'zh')).toBe('zh')
    expect(normalizeUiLocale('fr-FR', 'zh')).toBe('zh')
    expect(normalizeUiLocale('en-US', 'zh')).toBe('en')
    expect(normalizeUiLocale('zh-CN', 'en')).toBe('zh')
    expect(normalizeLocaleTag('zh-Hans-CN')).toBe('zh')
    expect(normalizeLocaleTag('fr_CA')).toBe('fr')
  })
})
