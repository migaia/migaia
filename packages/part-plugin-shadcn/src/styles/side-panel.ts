import { defineStyle } from '@migaia/part-host'

export default defineStyle({
  title: {
    zh: '二级侧栏',
    en: 'Side panel'
  },
  order: 480,
  rules: {
    '.ts-shell-body': {
      position: 'relative',
      display: 'flex',
      flex: '1 1 auto',
      'flex-direction': 'row',
      'align-items': 'stretch',
      'min-width': '0'
    },
    '.ts-side': {
      position: 'sticky',
      top: 'var(--topbar-h)',
      flex: '0 0 var(--rail-w)',
      'align-self': 'flex-start',
      height: 'calc(100dvh - var(--topbar-h))',
      'overflow-y': 'auto',
      'overscroll-behavior': 'contain',
      padding: 'var(--s2) var(--s4) var(--s6)',
      'box-shadow': '1px 0 0 var(--line-soft)'
    },
    '.ts-side-toggle.ts-side-toggle': {
      position: 'absolute',
      top: 'var(--s5)',
      left: 'calc(var(--rail-w) - 14px)',
      'z-index': '10',
      width: '28px',
      'min-width': '28px',
      height: '28px',
      padding: '0',
      'border-radius': '999px',
      background: 'var(--surface-2)',
      'box-shadow': '0 0 0 1px var(--line)',
      color: 'var(--text-2)'
    },
    '.ts-side-toggle > span': {
      display: 'none'
    },
    '.ts-shell[data-rail-hidden] .ts-side': {
      display: 'none'
    },
    '.ts-shell[data-rail-hidden] .ts-side-toggle': {
      left: '2px',
      width: '22px',
      'min-width': '22px'
    },
    '.ts-shell[data-rail-hidden] .ts-side-toggle svg': {
      transform: 'rotate(180deg)'
    }
  },
  notes: {
    '.ts-side-toggle.ts-side-toggle':
      "The fold button rides on the sidebar's edge and stays at the page's edge while it is folded."
  }
})
