import { defineStyle } from '@migaia/part-host'

export default defineStyle({
  title: {
    zh: '属性检查面板',
    en: 'Inspector'
  },
  order: 240,
  rules: {
    '.ts-insp': {
      padding: 'var(--s4)',
      display: 'grid',
      gap: 'var(--s5)'
    },
    '.ts-insp-sec': {
      display: 'grid',
      gap: 'var(--s3)'
    },
    '.ts-insp-sec h4': {
      margin: '0',
      'font-size': '12px',
      color: 'var(--text-3)',
      'font-weight': '500'
    },
    '.ts-kv': {
      display: 'grid',
      'grid-template-columns': '96px 1fr',
      gap: 'var(--s2) var(--s3)',
      'align-items': 'center',
      'font-size': '13px'
    },
    '.ts-kv .ts-input, .ts-kv select.ts-input': {
      height: '32px',
      'font-size': '13px'
    },
    '.ts-chain': {
      display: 'grid',
      gap: '0'
    },
    '.ts-step': {
      display: 'grid',
      'grid-template-columns': '12px 1fr',
      gap: 'var(--s3)',
      'align-items': 'center',
      padding: '6px 0',
      position: 'relative',
      'font-size': '13px'
    },
    '.ts-step + .ts-step::before': {
      content: "''",
      position: 'absolute',
      left: '5.5px',
      top: '-8px',
      height: '16px',
      width: '1px',
      background: 'var(--line)'
    },
    '.ts-step .ts-pt': {
      width: '12px',
      height: '12px',
      'border-radius': '50%',
      border: '1px solid var(--indigo)',
      background: 'var(--bg-rail)'
    },
    '.ts-step-acc .ts-pt': {
      'border-color': 'var(--accent)'
    },
    '.ts-step .ts-card-s': {
      padding: '6px var(--s3)',
      border: '1px solid var(--line-soft)',
      'border-radius': 'var(--r-ctl)',
      background: 'var(--surface)',
      display: 'flex',
      gap: 'var(--s2)',
      'align-items': 'center'
    },
    '.ts-step .ts-card-s .ts-mono': {
      'margin-left': 'auto'
    }
  }
})
