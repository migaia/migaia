import { defineStyle } from '@migaia/part-host'

export default defineStyle({
  title: {
    zh: '标签与头像',
    en: 'Tags, dots and avatars'
  },
  order: 90,
  rules: {
    '.ts-tag': {
      display: 'inline-flex',
      'align-items': 'center',
      gap: '6px',
      height: '22px',
      padding: '0 8px',
      'border-radius': 'var(--r-pill)',
      'font-size': '12px',
      border: '1px solid var(--line-soft)',
      color: 'var(--text-2)'
    },
    '.ts-dot': {
      width: '6px',
      height: '6px',
      'border-radius': '50%',
      background: 'var(--text-3)',
      flex: 'none'
    },
    ".ts-dot-ok, .ts-dot[data-tone='ok']": {
      background: 'var(--ok)'
    },
    ".ts-dot-warn, .ts-dot[data-tone='warn']": {
      background: 'var(--warn)'
    },
    ".ts-dot-danger, .ts-dot[data-tone='danger']": {
      background: 'var(--danger)'
    },
    ".ts-dot-acc, .ts-dot[data-tone='accent']": {
      background: 'var(--accent)',
      'box-shadow': 'var(--accent-glow)'
    },
    '.ts-avatar': {
      width: '28px',
      height: '28px',
      'border-radius': '8px',
      display: 'grid',
      'place-items': 'center',
      background: 'var(--accent-soft)',
      color: 'var(--accent)',
      'font-weight': '600',
      'font-size': '13px',
      flex: 'none'
    },
    '.ts-avatar-round': {
      'border-radius': '50%'
    },
    '.ts-avatar-sm': {
      width: '22px',
      height: '22px',
      'border-radius': '6px',
      'font-size': '11px'
    }
  }
})
