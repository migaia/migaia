import { defineStyle } from '@migaia/part-host'

export default defineStyle({
  title: {
    zh: '轻提示',
    en: 'Toast'
  },
  description: {
    zh: '右下角短暂出现的提示，不会挤动页面。',
    en: 'Transient bottom-right toast stack (zero layout shift).'
  },
  order: 370,
  rules: {
    '.ts-toast-stack': {
      position: 'fixed',
      right: 'var(--s6)',
      bottom: 'var(--s6)',
      'z-index': '60',
      display: 'grid',
      gap: 'var(--s2)',
      'max-width': '360px',
      'pointer-events': 'none'
    },
    '.ts-toast': {
      'pointer-events': 'auto',
      position: 'relative',
      inset: 'auto',
      width: 'auto',
      display: 'flex',
      'align-items': 'center',
      gap: 'var(--s3)',
      padding: 'var(--s3) var(--s4)',
      'border-radius': 'var(--r-panel)',
      border: '1px solid var(--line)',
      background: 'var(--surface)',
      color: 'var(--text)',
      'box-shadow': 'var(--shadow-pop)',
      'font-size': '13px'
    },
    ".ts-toast-danger, .ts-toast[data-tone='danger']": {
      'border-color': 'color-mix(in oklch, var(--danger) 50%, var(--line))'
    },
    ".ts-toast-warn, .ts-toast[data-tone='warn']": {
      'border-color': 'color-mix(in oklch, var(--warn) 50%, var(--line))'
    },
    '.ts-toast-close': {
      border: '0',
      background: 'transparent',
      color: 'var(--text-3)',
      cursor: 'pointer',
      padding: '0 var(--s1)',
      'border-radius': 'var(--r-ctl)',
      height: '24px',
      'min-width': '24px'
    },
    '.ts-toast-close:hover': {
      background: 'var(--surface-2)',
      color: 'var(--text)'
    }
  }
})
