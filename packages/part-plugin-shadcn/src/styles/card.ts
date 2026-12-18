import { defineStyle } from '@migaia/part-host'

export default defineStyle({
  title: {
    zh: '卡片',
    en: 'Card'
  },
  order: 150,
  rules: {
    '.ts-card': {
      border: '1px solid transparent',
      'border-radius': 'var(--r-panel)',
      background: 'var(--surface)',
      'box-shadow': 'var(--sh-rest)',
      padding: 'var(--s5)',
      display: 'grid',
      gap: 'var(--s4)'
    },
    '.ts-card-head': {
      display: 'flex',
      'align-items': 'center',
      gap: 'var(--s3)'
    },
    '.ts-card-head h3': {
      margin: '0',
      'font-size': '15px',
      'font-weight': '600'
    },
    '.ts-card-head .ts-tag': {
      'margin-left': 'auto'
    },
    '.ts-proj': {
      display: 'grid',
      width: 'calc(100% + 2 * var(--s3))',
      border: '0',
      background: 'none',
      color: 'inherit',
      font: 'inherit',
      'text-align': 'start',
      cursor: 'pointer',
      'grid-template-columns': 'auto 1fr auto',
      'align-items': 'center',
      gap: 'var(--s3)',
      padding: 'var(--s2) var(--s3)',
      margin: '0 calc(-1 * var(--s3))',
      'border-radius': 'var(--r-ctl)'
    },
    '.ts-proj:hover': {
      background: 'var(--surface-2)'
    },
    '.ts-proj .ts-name': {
      display: 'grid',
      'line-height': '1.3'
    },
    '.ts-proj .ts-name small': {
      'font-size': '12px',
      color: 'var(--text-3)'
    },
    '.ts-card-foot': {
      display: 'flex',
      'align-items': 'center',
      gap: 'var(--s2)',
      'padding-top': 'var(--s3)',
      'border-top': '1px solid var(--line-soft)',
      'font-size': '12px',
      color: 'var(--text-3)'
    }
  }
})
