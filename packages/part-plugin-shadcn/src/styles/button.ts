import { defineStyle } from '@migaia/part-host'

export default defineStyle({
  title: {
    zh: '按钮',
    en: 'Button'
  },
  description: {
    zh: '按钮、输入框等控件的统一样式。',
    en: 'Shared normative controls.'
  },
  order: 70,
  rules: {
    '.ts-btn': {
      display: 'inline-flex',
      'align-items': 'center',
      gap: 'var(--s2)',
      height: '36px',
      padding: '0 var(--s4)',
      'border-radius': 'var(--r-ctl)',
      border: '1px solid var(--line)',
      background: 'var(--surface)',
      color: 'var(--text)',
      'font-size': '14px',
      'font-weight': 'inherit',
      cursor: 'pointer',
      transition: 'background var(--t-fast) var(--ease-out), border-color var(--t-fast)',
      'white-space': 'nowrap'
    },
    '.ts-btn:hover': {
      background: 'var(--surface-2)',
      color: 'var(--text)',
      'border-color': 'var(--line)'
    },
    '.ts-btn:active': {
      background: 'color-mix(in oklch, var(--surface-2) 86%, var(--text))',
      color: 'var(--text)'
    },
    '@layer base': {
      '.ts-btn:focus-visible': {
        outline: 'none',
        'box-shadow': 'var(--accent-glow)'
      }
    },
    '.ts-btn:disabled': {
      background: 'var(--surface-2)',
      'border-color': 'var(--line-soft)',
      color: 'var(--text-2)',
      cursor: 'not-allowed',
      opacity: '1'
    },
    '.ts-btn-primary': {
      background: 'var(--btn-primary-bg)',
      'border-color': 'transparent',
      color: 'var(--btn-primary-fg)',
      'font-weight': '600'
    },
    '.ts-btn-primary:hover': {
      background: 'var(--btn-primary-bg-hover)',
      'border-color': 'transparent',
      color: 'var(--btn-primary-fg)'
    },
    '.ts-btn-primary:active': {
      background: 'var(--btn-primary-bg-active)',
      'border-color': 'transparent',
      color: 'var(--btn-primary-fg)'
    },
    '.ts-btn-primary:disabled': {
      background: 'var(--surface-2)',
      'border-color': 'var(--line-soft)',
      color: 'var(--text-2)'
    },
    ".ts-btn-ghost, .ts-btn[aria-pressed='false']": {
      'border-color': 'transparent',
      background: 'transparent',
      color: 'var(--text-2)'
    },
    ".ts-btn-ghost:hover, .ts-btn[aria-pressed='false']:hover": {
      background: 'var(--surface-2)',
      'border-color': 'transparent',
      color: 'var(--text)'
    },
    ".ts-btn-ghost:active, .ts-btn[aria-pressed='false']:active": {
      background: 'color-mix(in oklch, var(--surface-2) 86%, var(--text))',
      color: 'var(--text)'
    },
    '.ts-btn-danger': {
      background: 'transparent',
      'border-color': 'color-mix(in oklch, var(--danger) 60%, transparent)',
      color: 'var(--danger)'
    },
    '.ts-btn-danger:hover': {
      background: 'color-mix(in oklch, var(--danger) 8%, var(--surface))',
      'border-color': 'var(--danger)',
      color: 'color-mix(in oklch, var(--danger) 88%, var(--text))'
    },
    '.ts-btn-danger:active': {
      background: 'color-mix(in oklch, var(--danger) 14%, var(--surface))',
      'border-color': 'var(--danger)',
      color: 'color-mix(in oklch, var(--danger) 82%, var(--text))'
    },
    '.ts-btn-sm': {
      height: '30px',
      padding: '0 var(--s3)',
      'font-size': '13px'
    },
    '.ts-btn-block': {
      width: '100%',
      'justify-content': 'center',
      height: '40px'
    }
  }
})
