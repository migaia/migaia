import { defineStyle } from '@migaia/part-host'

export default defineStyle({
  title: {
    zh: '侧栏外壳',
    en: 'Rail shell'
  },
  description: {
    zh: '应用外框：左侧固定 248px 加主内容列；内容放得下时不出现多余的滚动条。',
    en: 'App shell: 248px fixed rail + main column, zero spurious scrollbars when content fits.'
  },
  order: 100,
  rules: {
    '.ts-app': {
      display: 'grid',
      'grid-template-columns': 'var(--rail-w) 1fr',
      'min-height': '100dvh'
    },
    '.ts-rail': {
      position: 'sticky',
      top: '0',
      height: '100dvh',
      display: 'flex',
      'flex-direction': 'column',
      overflow: 'hidden',
      background: 'var(--bg-rail)',
      'border-right': '1px solid var(--line-soft)'
    },
    '.ts-rail-compact': {
      height: 'auto',
      'min-height': '0',
      flex: 'none',
      'border-right': '0'
    },
    '.ts-brand': {
      flex: 'none',
      display: 'flex',
      'align-items': 'center',
      gap: 'var(--s3)',
      height: 'var(--header-h)',
      padding: '0 var(--s5)',
      'border-bottom': '1px solid var(--line-soft)'
    },
    '.ts-brand b, .ts-brand .ts-brand-title': {
      'font-weight': '600',
      'letter-spacing': '0.02em'
    },
    '.ts-tenant-wrap': {
      position: 'relative',
      flex: 'none',
      padding: 'var(--s4) var(--s3) var(--s2)'
    },
    '.ts-tenant-switch': {
      'font-size': 'inherit',
      'font-weight': 'inherit',
      width: '100%',
      margin: '0',
      display: 'flex',
      'align-items': 'center',
      gap: 'var(--s3)',
      padding: 'var(--s2) var(--s3)',
      border: '1px solid var(--line-soft)',
      'border-radius': 'var(--r-panel)',
      background: 'var(--surface)',
      color: 'var(--text)',
      'text-align': 'left',
      cursor: 'pointer'
    },
    '.ts-tenant-switch:hover': {
      'border-color': 'var(--line)',
      background: 'var(--surface-2)'
    },
    '.ts-tenant-popover': {
      position: 'absolute',
      left: 'var(--s3)',
      top: 'calc(100% + var(--s1))',
      'z-index': '30'
    },
    '.ts-tenant-switch .ts-meta': {
      display: 'grid',
      'line-height': '1.25',
      'min-width': '0',
      flex: '1'
    },
    '.ts-tenant-switch .ts-meta small, .ts-tenant-switch .ts-meta .ts-meta-sub': {
      color: 'var(--text-3)',
      'font-size': '12px',
      overflow: 'hidden',
      'text-overflow': 'ellipsis',
      'white-space': 'nowrap'
    },
    '.ts-rail-sec': {
      flex: 'none',
      padding: 'var(--s4) var(--s3) var(--s1)',
      'font-size': '12px',
      color: 'var(--text-3)'
    }
  },
  notes: {
    '.ts-rail-compact': 'A rail with no workspace tree shrinks to its brand row and tenant switch.'
  }
})
