import { defineStyle } from '@migaia/part-host'

export default defineStyle({
  title: {
    zh: '下划线标签页',
    en: 'Line tabs'
  },
  description: {
    zh: '下划线标签：用于真正切换视图。每个标签与控件同高，当前标签在分隔线上有强调色下划线。放在样式层之外，才能盖过标签自带的样式。',
    en: "Line tabs: real view switches drawn as an underline row. Each tab is a full control-height target; the current tab carries an accent underline on the row's own divider. Kept outside the layers so it wins over the base tab utilities."
  },
  order: 430,
  rules: {
    "[data-slot='tabs-list'][data-variant='line']": {
      height: 'auto',
      padding: '0',
      gap: 'var(--s1)',
      'box-shadow': 'inset 0 -1px 0 var(--line-soft)'
    },
    "[data-slot='tabs-list'][data-variant='line'] [data-slot='tabs-trigger']": {
      flex: 'none',
      height: '34px',
      padding: '0 var(--s3)',
      'font-size': '13px',
      'border-radius': '0'
    },
    "[data-slot='tabs-list'][data-variant='line'] [data-slot='tabs-trigger']::after": {
      bottom: '0',
      height: '2px',
      background: 'var(--accent)'
    }
  }
})
