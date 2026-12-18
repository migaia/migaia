import { defineStyle } from '@migaia/part-host'

export default defineStyle({
  title: {
    zh: '取值色块',
    en: 'Token swatch'
  },
  order: 320,
  rules: {
    '.ts-swatch': {
      width: '18px',
      height: '18px',
      'border-radius': '4px',
      border: '1px solid var(--line)'
    },
    '.ts-token-name': {
      display: 'inline-flex',
      'align-items': 'center',
      width: 'fit-content',
      'min-width': '30px',
      'min-height': '30px',
      height: 'auto',
      padding: 'var(--s1) 6px',
      'border-radius': '4px',
      background: 'transparent',
      color: 'var(--text)',
      'font-size': '12px',
      'font-weight': '400',
      'text-align': 'left',
      cursor: 'pointer'
    },
    '.ts-token-label': {
      color: 'var(--text)',
      'font-weight': '500'
    },
    ".ts-token[data-labelled='true'] .ts-token-name": {
      color: 'var(--text-3)'
    },
    '.ts-token-name:hover': {
      background: 'var(--surface-2)',
      color: 'var(--text)'
    }
  }
})
