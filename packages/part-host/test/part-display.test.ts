import { describe, expect, it } from 'vitest'
import { resolvePartDisplayInfo, type IPartMessageCatalogs } from '../src/define.ts'
import { resolvePartDisplayInfo as resolveFromIndex } from '../src/index.ts'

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
      category: '基础控件'
    })
    expect(resolvePartDisplayInfo(part, 'en-US')).toEqual({
      label: 'Button',
      description: 'Primary action button',
      category: 'Controls'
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
      category: '容器'
    })
    expect(resolvePartDisplayInfo(cardPart, 'en', messages)).toEqual({
      label: 'Card',
      description: 'Grouped content container',
      category: 'Containers'
    })

    const tabsPart = { id: 'shadcn:tabs' }
    expect(resolvePartDisplayInfo(tabsPart, 'zh', messages)).toEqual({
      label: '标签页',
      description: '在多个视图间切换',
      category: '导航'
    })
    expect(resolvePartDisplayInfo(tabsPart, 'en', messages)).toEqual({
      label: 'Tabs',
      description: 'Switch between views',
      category: 'Navigation'
    })
  })

  it('prefers editor metadata over top-level config fields and falls back cleanly when omitted', () => {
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
      category: 'Metrics'
    })

    // Missing metadata -> humanized slug for label, empty strings for description & category.
    expect(resolvePartDisplayInfo({ id: 'shadcn:data-table' }, 'en')).toEqual({
      label: 'Data Table',
      description: '',
      category: ''
    })
    expect(resolvePartDisplayInfo({ id: 'order-status-badge' }, 'zh')).toEqual({
      label: 'Order Status Badge',
      description: '',
      category: ''
    })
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
      category: ''
    })
  })
})
