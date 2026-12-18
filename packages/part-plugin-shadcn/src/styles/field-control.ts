import { defineStyle } from '@migaia/part-host'

export default defineStyle({
  title: {
    zh: '表单控件',
    en: 'Form controls'
  },
  order: 80,
  rules: {
    '.ts-field': {
      display: 'grid',
      gap: 'var(--s2)'
    },
    '.ts-label': {
      'font-size': '13px',
      'font-weight': '500',
      color: 'var(--text-2)'
    },
    '.ts-input': {
      height: '40px',
      padding: '0 var(--s3)',
      'border-radius': 'var(--r-ctl)',
      border: '1px solid var(--line)',
      background: 'var(--bg)',
      color: 'var(--text)',
      transition: 'border-color var(--t-fast)'
    },
    '.ts-input::placeholder': {
      color: 'var(--text-3)'
    },
    '.ts-input:focus': {
      outline: 'none',
      'border-color': 'var(--accent)',
      'box-shadow': 'var(--accent-glow)'
    },
    '.ts-input:disabled': {
      background: 'var(--surface-2)',
      color: 'var(--text-3)',
      cursor: 'not-allowed'
    },
    '.ts-kbd': {
      font: '11px var(--mono)',
      padding: '1px 5px',
      border: '1px solid var(--line)',
      'border-radius': '4px',
      color: 'var(--text-3)'
    }
  }
})
