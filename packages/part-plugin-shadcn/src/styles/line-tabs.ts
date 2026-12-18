import { defineStyle } from '@migaia/part-host'

export default defineStyle({
  title: {
    zh: '下划线标签页',
    en: 'Line tabs'
  },
  description:
    "Line tabs: real view switches drawn as an underline row. Each tab is a full control-height target; the current tab carries an accent underline on the row's own divider. Kept outside the layers so it wins over the base tab utilities.",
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
