import { defineStyle } from '@migaia/part-host'

export default defineStyle({
  title: {
    zh: '交付流程',
    en: 'Delivery pipeline'
  },
  order: 190,
  rules: {
    '.ts-pipeline': {
      display: 'grid',
      gap: '0'
    },
    '.ts-pipe': {
      display: 'grid',
      'grid-template-columns': '14px 1fr auto',
      gap: 'var(--s3)',
      'align-items': 'start',
      padding: 'var(--s3) 0',
      position: 'relative'
    },
    '.ts-pipe + .ts-pipe::before': {
      content: "''",
      position: 'absolute',
      left: '6.5px',
      top: '-12px',
      height: '24px',
      width: '1px',
      background: 'var(--line)'
    },
    '.ts-pipe .ts-pt': {
      'margin-top': '6px',
      width: '14px',
      height: '14px',
      'border-radius': '50%',
      border: '1px solid var(--line)',
      display: 'grid',
      'place-items': 'center',
      background: 'var(--surface)'
    },
    '.ts-pipe .ts-pt > *': {
      width: '6px',
      height: '6px',
      'border-radius': '50%',
      background: 'var(--text-3)'
    },
    ".ts-pipe-live .ts-pt, .ts-pipe[data-live='true'] .ts-pt": {
      'border-color': 'var(--accent)'
    },
    ".ts-pipe-live .ts-pt > *, .ts-pipe[data-live='true'] .ts-pt > *": {
      background: 'var(--accent)',
      'box-shadow': 'var(--accent-glow)'
    },
    '.ts-pipe .ts-title': {
      'font-weight': '500'
    },
    '.ts-pipe .ts-sub': {
      'font-size': '12px',
      color: 'var(--text-3)'
    }
  }
})
