import { defineStyle } from '@migaia/part-host'

export default defineStyle({
  title: {
    zh: '面板与时间线',
    en: 'Panel and timeline'
  },
  order: 160,
  rules: {
    '.ts-panel': {
      border: '1px solid transparent',
      'border-radius': 'var(--r-panel)',
      background: 'var(--surface)',
      'box-shadow': 'var(--sh-rest)',
      padding: 'var(--s5)'
    },
    '.ts-timeline': {
      'list-style': 'none',
      margin: '0',
      padding: '0',
      position: 'relative'
    },
    '.ts-timeline::before': {
      content: "''",
      position: 'absolute',
      left: '3px',
      top: '8px',
      bottom: '8px',
      width: '1px',
      background: 'var(--line)'
    },
    '.ts-timeline > *': {
      position: 'relative',
      display: 'grid',
      'grid-template-columns': '7px 1fr',
      gap: 'var(--s3)',
      padding: 'var(--s2) 0'
    },
    '.ts-timeline > * > .ts-dot': {
      'margin-top': '7px',
      width: '7px',
      height: '7px',
      position: 'relative',
      'z-index': '1',
      border: '1px solid var(--bg)'
    },
    '.ts-timeline .ts-t': {
      'font-size': '13px'
    },
    '.ts-timeline .ts-when': {
      'font-size': '12px',
      color: 'var(--text-3)'
    }
  }
})
