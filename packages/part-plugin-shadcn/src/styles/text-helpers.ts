import { defineStyle } from '@migaia/part-host'

export default defineStyle({
  title: {
    zh: '文字辅助',
    en: 'Text helpers'
  },
  description: {
    zh: '等宽数字和等宽字体。',
    en: 'Tabular numerals & monospace helpers.'
  },
  order: 60,
  rules: {
    '.t-tabular, .ts-num': {
      'font-variant-numeric': 'tabular-nums'
    },
    '.t-mono, .ts-mono': {
      'font-family': 'var(--mono)',
      'font-size': '12px',
      color: 'var(--text-3)',
      'font-variant-numeric': 'tabular-nums'
    },
    '.ts-muted': {
      color: 'var(--text-2)'
    },
    '.ts-faint': {
      color: 'var(--text-3)'
    }
  }
})
