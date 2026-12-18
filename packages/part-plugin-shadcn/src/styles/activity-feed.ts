import { defineStyle } from '@migaia/part-host'

export default defineStyle({
  title: {
    zh: '动态',
    en: 'Activity feed'
  },
  order: 530,
  rules: {
    '.ts-activity': {
      position: 'sticky',
      top: 'calc(var(--topbar-h) + var(--s6))',
      width: '300px',
      padding: 'var(--s3) var(--s4) var(--s4)',
      'border-radius': 'var(--r-panel)',
      background: 'var(--surface)',
      'box-shadow': 'var(--sh-rest)'
    },
    '.ts-activity:has(.ts-event-nodes)': {
      width: '48px',
      padding: 'var(--s3) var(--s2)',
      'justify-items': 'center'
    },
    '.ts-activity-head': {
      display: 'flex',
      'align-items': 'center',
      'min-height': '32px'
    },
    '.ts-activity-label': {
      'font-size': '12px',
      color: 'var(--text-3)'
    },
    '.ts-activity-toggle': {
      'margin-left': 'auto',
      color: 'var(--text-3)'
    },
    '.ts-activity:has(.ts-event-nodes) .ts-activity-toggle': {
      'margin-inline': 'auto'
    },
    '.ts-activity .ts-panel': {
      padding: '0',
      border: '0',
      background: 'none',
      'box-shadow': 'none'
    },
    '.ts-event-nodes': {
      position: 'relative',
      display: 'grid',
      'justify-items': 'center'
    },
    '.ts-event-nodes::before': {
      content: "''",
      position: 'absolute',
      left: '50%',
      top: '16px',
      bottom: '16px',
      width: '1px',
      background: 'var(--line)'
    },
    '.ts-event-node': {
      position: 'relative'
    },
    '.ts-event-node .ts-dot': {
      'corner-shape': 'round',
      width: '8px',
      height: '8px',
      'box-shadow': '0 0 0 3px var(--surface)'
    },
    '@media (max-width: 1023px)': {
      '.ts-overview': {
        'grid-template-columns': 'minmax(0, 1fr)'
      },
      '.ts-activity, .ts-activity:has(.ts-event-nodes)': {
        position: 'static',
        width: '100%'
      }
    },
    '@media (max-width: 767px)': {
      '.ts-page-head .ts-stats': {
        width: '100%',
        'margin-left': '0',
        'justify-content': 'space-between'
      },
      '.ts-page-head .ts-stat': {
        padding: '0 0 0 var(--s3)'
      },
      '.ts-page-head .ts-stat:first-child': {
        'padding-left': '0'
      }
    }
  }
})
