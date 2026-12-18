import { defineStyle } from '@migaia/part-host'

export default defineStyle({
  title: {
    zh: '组织概览',
    en: 'Overview page'
  },
  description: {
    zh: '组织概览：内容占满窗口，最近动态在右侧，可以收起。',
    en: 'Organization overview: content fills the window, recent activity folds at the right edge.'
  },
  order: 510,
  rules: {
    '.ts-overview': {
      display: 'grid',
      'grid-template-columns': 'minmax(0, 1fr) auto',
      gap: 'var(--s10)',
      'align-items': 'start'
    },
    '.ts-page-head .ts-stats': {
      display: 'flex',
      'margin-left': 'auto',
      border: '0',
      background: 'none'
    },
    '.ts-page-head:has(.ts-stats) .ts-actions': {
      'margin-left': '0'
    },
    '.ts-page-head .ts-stat': {
      padding: '0 var(--s5)',
      gap: '0',
      'justify-items': 'start'
    },
    '.ts-page-head .ts-stats .ts-v': {
      order: '-1',
      'font-size': '20px',
      'line-height': '1.3'
    },
    '.ts-table-card': {
      'border-radius': 'var(--r-panel)',
      background: 'var(--surface)',
      'box-shadow': 'var(--sh-rest)',
      overflow: 'hidden'
    },
    '.ts-table-card-head': {
      display: 'flex',
      'align-items': 'center',
      'justify-content': 'space-between',
      gap: 'var(--s3)',
      'min-height': '72px',
      padding: 'var(--s4) var(--s6)'
    },
    '.ts-table-card-title': {
      'font-size': '16px',
      'font-weight': '600',
      color: 'var(--text)'
    },
    '.ts-table-card-empty': {
      padding: 'var(--s3) var(--s6) var(--s6)',
      color: 'var(--text-2)'
    },
    '.ts-table-card .ts-table': {
      border: '0',
      'border-top': '1px solid var(--line-soft)',
      'border-radius': '0'
    },
    '.ts-table-card .ts-table th, .ts-table-card .ts-table td': {
      'padding-inline': 'var(--s6)'
    },
    '.ts-table-card .ts-table td': {
      height: '56px'
    },
    '.ts-holds': {
      padding: 'var(--s3) var(--s4)',
      'border-radius': 'var(--r-ctl)',
      background: 'var(--table-head)'
    },
    '.ts-holds:empty': {
      display: 'none'
    },
    '.ts-overview-main': {
      gap: 'var(--s10)'
    }
  },
  notes: {
    '.ts-holds': 'What a destructive action takes along, as name and count lines.'
  }
})
