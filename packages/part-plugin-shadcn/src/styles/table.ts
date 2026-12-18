import { defineStyle } from '@migaia/part-host'

export default defineStyle({
  title: {
    zh: '表格',
    en: 'Table'
  },
  order: 260,
  rules: {
    '.ts-table': {
      width: '100%',
      'border-collapse': 'separate',
      'border-spacing': '0',
      border: '1px solid var(--line-soft)',
      'border-radius': 'var(--r-panel)',
      background: 'var(--surface)',
      overflow: 'hidden'
    },
    '.ts-table th': {
      'text-align': 'left',
      'font-weight': '500',
      'font-size': '13px',
      color: 'var(--text-2)',
      height: '44px',
      padding: '0 var(--s5)',
      'border-bottom': '1px solid var(--line)',
      background: 'var(--table-head)',
      'box-shadow': '1px 0 0 var(--table-head)'
    },
    '.ts-table td': {
      padding: '0 var(--s5)',
      height: '52px',
      'border-bottom': '1px solid var(--line-soft)',
      'vertical-align': 'middle'
    },
    '.ts-table tr:last-child td': {
      'border-bottom': '0'
    },
    '.ts-table tbody tr:hover td': {
      background: 'var(--surface-2)'
    },
    '.ts-table .ts-actions': {
      'text-align': 'right',
      'white-space': 'nowrap'
    }
  },
  notes: {
    '.ts-table th box-shadow': 'Covers the hairline between cells of fractional width.'
  }
})
