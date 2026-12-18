import { defineStyle } from '@migaia/part-host'

export default defineStyle({
  title: {
    zh: '数据概要',
    en: 'Stats and grid'
  },
  description: {
    zh: '数据条、网格、项目卡片和动态时间线。',
    en: 'Stat strip, grid, project cards, activity timeline.'
  },
  order: 140,
  rules: {
    '.ts-stats': {
      display: 'grid',
      'grid-template-columns': 'repeat(4, 1fr)',
      border: '1px solid var(--line-soft)',
      'border-radius': 'var(--r-panel)',
      background: 'var(--surface)'
    },
    '.ts-stat': {
      padding: 'var(--s5) var(--s6)',
      display: 'grid',
      gap: 'var(--s1)'
    },
    '.ts-stat + .ts-stat': {
      'border-left': '1px solid var(--line-soft)'
    },
    '.ts-stat .ts-k': {
      'font-size': '12px',
      color: 'var(--text-3)'
    },
    '.ts-stat .ts-v': {
      'font-size': '24px',
      'font-weight': '600'
    },
    '.ts-stat .ts-d': {
      'font-size': '12px',
      color: 'var(--text-2)'
    },
    '.ts-sec-title': {
      display: 'flex',
      'align-items': 'center',
      gap: 'var(--s3)',
      margin: '0 0 var(--s4)',
      'font-size': '14px',
      'font-weight': '600'
    },
    '.ts-grid-2': {
      display: 'grid',
      'grid-template-columns': '1fr 340px',
      gap: 'var(--s6)',
      'align-items': 'start'
    },
    '.ts-cards': {
      display: 'grid',
      'grid-template-columns': 'repeat(2, 1fr)',
      gap: 'var(--s4)'
    }
  }
})
