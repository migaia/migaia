import { defineStyle } from '@migaia/part-host'

export default defineStyle({
  title: {
    zh: '编辑器顶栏',
    en: 'Editor bar'
  },
  description: {
    zh: '编辑器外框、检查面板的分区和事件链。',
    en: 'Editor shell, inspector sections, and connected event chain.'
  },
  order: 210,
  rules: {
    '.ts-ed': {
      display: 'grid',
      'grid-template-rows': '48px 1fr',
      height: ['100vh', '100dvh']
    },
    '.ts-ed-bar': {
      display: 'flex',
      'align-items': 'center',
      gap: 'var(--s3)',
      height: '48px',
      padding: '0 var(--s4)',
      'border-bottom': '1px solid var(--line-soft)',
      background: 'var(--bg-rail)'
    },
    '.ts-ed-bar .ts-sep': {
      width: '1px',
      height: '20px',
      background: 'var(--line-soft)',
      flex: 'none'
    },
    '.ts-ed-bar-right': {
      'margin-left': 'auto',
      display: 'inline-flex',
      'align-items': 'center',
      gap: 'var(--s2)'
    },
    '.ts-seg-ctl': {
      display: 'inline-flex',
      gap: '2px',
      padding: '3px',
      border: '1px solid var(--line-soft)',
      'border-radius': '8px',
      background: 'color-mix(in oklch, var(--text) 6%, transparent)'
    },
    '.ts-seg-ctl button': {
      border: '0',
      background: 'transparent',
      height: '26px',
      padding: '0 var(--s3)',
      'border-radius': '6px',
      color: 'var(--text-3)',
      'font-size': '12px',
      'font-weight': '500',
      cursor: 'pointer',
      'white-space': 'nowrap',
      transition:
        'background var(--t-fast) var(--ease-out), color var(--t-fast) var(--ease-out), box-shadow var(--t-fast) var(--ease-out)'
    },
    ".ts-seg-ctl button:hover:not(.ts-on, [aria-pressed='true'])": {
      color: 'var(--text)'
    },
    ".ts-seg-ctl button.ts-on, .ts-seg-ctl button[aria-pressed='true']": {
      background: 'var(--surface)',
      color: 'var(--text)',
      'font-weight': '600',
      'box-shadow':
        '0 1px 3px oklch(0 0 0 / 0.16), 0 2px 8px color-mix(in oklch, var(--text) 8%, transparent)'
    },
    '.ts-sync': {
      display: 'inline-flex',
      'align-items': 'center',
      gap: 'var(--s2)',
      'font-size': '12px',
      color: 'var(--text-3)',
      'white-space': 'nowrap'
    }
  },
  notes: {
    ".ts-seg-ctl button.ts-on, .ts-seg-ctl button[aria-pressed='true']":
      '`ts-on` marks the TSX control; a composed `shadcn:segment` marks itself with aria-pressed.'
  }
})
