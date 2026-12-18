import { defineStyle } from '@migaia/part-host'

export default defineStyle({
  title: {
    zh: '设置页',
    en: 'Settings page'
  },
  description: {
    zh: '设置和表单页：分区分两列，底部有细分隔线，另有危险操作区。',
    en: 'Settings & form page: two-column sections, hairline footers, danger zone.'
  },
  order: 280,
  rules: {
    '.ts-settings': {
      display: 'grid',
      gap: 'var(--s6)'
    },
    '.ts-set-sec': {
      display: 'grid',
      'grid-template-columns': '280px 1fr',
      gap: 'var(--s8)',
      padding: 'var(--s6)',
      border: '1px solid var(--line-soft)',
      'border-radius': 'var(--r-panel)',
      background: 'var(--surface)'
    },
    '.ts-set-sec h3': {
      margin: '0 0 var(--s2)',
      'font-size': '15px',
      'font-weight': '600'
    },
    '.ts-set-sec p': {
      margin: '0',
      color: 'var(--text-2)',
      'font-size': '13px'
    },
    '.ts-set-sec .ts-set-desc': {
      color: 'var(--text-2)',
      'font-size': '13px'
    },
    '.ts-set-sec-danger': {
      'border-color': 'color-mix(in oklch, var(--danger) 40%, var(--line-soft))'
    }
  },
  notes: {
    '.ts-set-sec .ts-set-desc': 'Description text under a composed settings-section heading.'
  }
})
