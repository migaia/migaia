import { defineStyle } from '@migaia/part-host'

export default defineStyle({
  title: {
    zh: '快捷入口',
    en: 'Quick link'
  },
  description: 'A figure with the icon that opens the page managing it.',
  order: 520,
  rules: {
    '.ts-fig': {
      display: 'inline-flex',
      'flex-direction': 'row',
      'align-items': 'center',
      'justify-content': 'flex-end',
      gap: 'var(--s2)'
    },
    '.ts-quick': {
      color: 'var(--text-3)'
    },
    ".ts-quick:hover, .ts-quick[data-state='open']": {
      color: 'var(--accent)'
    },
    '.ts-row-link': {
      'padding-inline': '0',
      color: 'var(--text)',
      'font-weight': '600'
    }
  }
})
