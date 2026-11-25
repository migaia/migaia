import { defineMessages } from '@migaia/part-host'

/** Bilingual Chinese / English UI message catalog for self-hosted Part Studio. */
export const studioMessages = {
  zh: {
    'studio.title': 'Part 自举画布工作室',
    'studio.outline': '页面大纲',
    'studio.canvas': '实时预览画布',
    'studio.inspector': '节点属性检查器',
    'studio.charts': '图表引擎热切预览',
    'studio.graphics': 'WebGL2 着色器与图形预览',
    'studio.layoutToggle': '切换布局（分栏 / 自由画布）',
    'studio.splitToggle': '切换分栏方向',
    'studio.inspectorToggle': '显示 / 隐藏检查器',
    'studio.saveProp': '校验并应用属性',
    'studio.saveDraft': '保存草稿',
    'studio.nodeIdLabel': '节点 ID（必填，kebab-case）',
    'studio.titleLabel': '组件标题（必填）',
    'studio.heightLabel': '高度 px（80-2000）'
  },
  en: {
    'studio.title': 'Part Self-Hosted Studio',
    'studio.outline': 'Page Outline',
    'studio.canvas': 'Live Preview Canvas',
    'studio.inspector': 'Node Property Inspector',
    'studio.charts': 'Dynamic Chart Engine Preview',
    'studio.graphics': 'WebGL2 Shader & Graphics Preview',
    'studio.layoutToggle': 'Toggle Layout (Split / Free Canvas)',
    'studio.splitToggle': 'Toggle Split Direction',
    'studio.inspectorToggle': 'Toggle Inspector Panel',
    'studio.saveProp': 'Validate & Apply Props',
    'studio.saveDraft': 'Save Draft',
    'studio.nodeIdLabel': 'Node ID (required, kebab-case)',
    'studio.titleLabel': 'Title (required)',
    'studio.heightLabel': 'Height px (80-2000)'
  }
} as const

export default defineMessages({ defaultLocale: 'zh', catalogs: 'studioMessages' })
