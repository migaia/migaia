import { defineStyle } from '@migaia/part-host'

export default defineStyle({
  title: {
    zh: '页面标题区',
    en: 'Page head'
  },
  description: {
    zh: '内容列：最宽 1180px，内边距 32px，分区间距 32px。',
    en: 'Content column: 1180px max-width, 32px padding, 32px section gap.'
  },
  order: 130,
  rules: {
    '.ts-page': {
      width: '100%',
      'max-width': '1180px',
      margin: '0 auto',
      padding: 'var(--s8) var(--s8) var(--s8)',
      display: 'grid',
      gap: 'var(--s6)'
    },
    '.ts-page-head': {
      display: 'flex',
      'flex-wrap': 'wrap',
      'align-items': 'flex-end',
      gap: 'var(--s6)'
    },
    '.ts-page-head h1': {
      margin: '0',
      'font-size': '24px',
      'line-height': '1.25',
      'font-weight': '600',
      'letter-spacing': '-0.01em'
    },
    '.ts-page-head p': {
      margin: 'var(--s1) 0 0',
      color: 'var(--text-2)'
    },
    '.ts-page-head .ts-page-sub': {
      color: 'var(--text-2)'
    },
    '.ts-page-head .ts-actions': {
      'margin-left': 'auto',
      display: 'flex',
      'flex-wrap': 'wrap',
      'justify-content': 'flex-end',
      gap: 'var(--s2)'
    }
  },
  notes: {
    '.ts-page-head':
      'Title block and actions; the actions wrap under the title when the row is too narrow.',
    '.ts-page-head .ts-page-sub': 'Subtitle text under a composed page heading.'
  }
})
