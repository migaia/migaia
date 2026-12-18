import { defineStyle } from '@migaia/part-host'

export default defineStyle({
  title: {
    zh: '预设卡片',
    en: 'Preset card'
  },
  order: 330,
  rules: {
    ".ts-toolbar .ts-btn[aria-pressed='true']": {
      'border-color': 'var(--accent)',
      color: 'var(--text)'
    },
    '.ts-presets': {
      display: 'grid',
      'grid-template-columns': 'repeat(3, 1fr)',
      'align-items': 'stretch',
      gap: 'var(--s3)'
    },
    '.ts-preset': {
      display: 'grid',
      gap: 'var(--s2)',
      padding: 'var(--s4)',
      border: '1px solid var(--line-soft)',
      'border-radius': 'var(--r-panel)',
      background: 'var(--surface)',
      color: 'var(--text)',
      'text-align': 'left',
      cursor: 'pointer',
      'font-size': '13px'
    },
    '.ts-preset:hover': {
      'border-color': 'var(--line)',
      background: 'var(--surface-2)'
    },
    '.ts-preset small, .ts-preset .ts-preset-desc': {
      color: 'var(--text-3)',
      'font-size': '12px'
    },
    ".ts-preset-on, .ts-preset[data-state='checked']": {
      'border-color': 'var(--accent)',
      'box-shadow': 'var(--accent-glow)'
    },
    '.ts-disclosure': {
      display: 'inline-flex',
      'align-items': 'center',
      'min-height': '30px',
      'min-width': '30px',
      background: 'transparent',
      border: '0',
      'border-radius': '4px',
      padding: '0 4px',
      'justify-self': 'start',
      'font-size': '13px',
      color: 'var(--indigo)',
      cursor: 'pointer'
    }
  }
})
