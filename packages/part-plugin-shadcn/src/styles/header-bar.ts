import { defineStyle } from '@migaia/part-host'

export default defineStyle({
  title: {
    zh: '页头栏',
    en: 'Header bar'
  },
  description: {
    zh: '高 56px、始终停在顶部的页头，以及星点连线的路径导航。',
    en: 'Sticky 56px header & connected-point breadcrumb.'
  },
  order: 120,
  rules: {
    '.ts-main': {
      'min-width': '0',
      display: 'flex',
      'flex-direction': 'column'
    },
    '.ts-header': {
      position: 'sticky',
      top: '0',
      'z-index': '5',
      height: 'var(--header-h)',
      display: 'flex',
      'align-items': 'center',
      gap: 'var(--s4)',
      padding: '0 var(--s8)',
      background: 'color-mix(in oklch, var(--bg) 88%, transparent)',
      'backdrop-filter': 'saturate(1.2)',
      'border-bottom': '1px solid var(--line-soft)'
    },
    '.ts-crumbs': {
      display: 'flex',
      'align-items': 'center',
      gap: 'var(--s2)',
      'font-size': '13px',
      color: 'var(--text-3)',
      'min-width': '0'
    },
    '.ts-crumbs .ts-seg': {
      display: 'inline-flex',
      'align-items': 'center',
      gap: 'var(--s2)',
      color: 'inherit',
      'text-decoration': 'none'
    },
    '.ts-crumbs .ts-link': {
      width: '16px',
      height: '1px',
      background: 'var(--line)'
    },
    '.ts-crumbs .ts-seg-cur': {
      color: 'var(--text)'
    },
    '.ts-crumbs .ts-seg-cur .ts-dot': {
      background: 'var(--accent)',
      'box-shadow': 'var(--accent-glow)'
    },
    '.ts-crumbs > ol': {
      display: 'flex',
      'flex-wrap': 'nowrap',
      'align-items': 'center',
      gap: 'var(--s2)',
      'min-width': '0',
      'font-size': 'inherit',
      color: 'inherit',
      overflow: 'hidden',
      'white-space': 'nowrap'
    },
    ".ts-crumbs [data-slot='breadcrumb-link'] > a, .ts-crumbs [data-slot='breadcrumb-page'] > span":
      {
        display: 'inline-flex',
        'align-items': 'center',
        gap: 'var(--s2)',
        color: 'inherit',
        'text-decoration': 'none'
      },
    ".ts-crumbs [data-slot='breadcrumb-link'] > a::before, .ts-crumbs [data-slot='breadcrumb-page'] > span::before":
      {
        content: "''",
        width: '6px',
        height: '6px',
        'border-radius': '50%',
        background: 'var(--text-3)',
        flex: 'none'
      },
    ".ts-crumbs [aria-current='page']": {
      color: 'var(--text)'
    },
    ".ts-crumbs [aria-current='page']::before": {
      background: 'var(--accent)',
      'box-shadow': 'var(--accent-glow)'
    },
    '.ts-search': {
      'margin-left': 'auto',
      display: 'flex',
      'align-items': 'center',
      gap: 'var(--s2)',
      width: '280px',
      height: '34px',
      padding: '0 var(--s3)',
      border: '1px solid var(--line-soft)',
      'border-radius': 'var(--r-ctl)',
      color: 'var(--text-3)',
      background: 'var(--surface)',
      'font-weight': '400',
      cursor: 'pointer'
    },
    '.ts-search span': {
      flex: '1',
      'font-size': '13px',
      'text-align': 'left',
      'white-space': 'nowrap',
      overflow: 'hidden',
      'text-overflow': 'ellipsis'
    },
    '.ts-icon-btn': {
      'min-width': '34px',
      height: '34px',
      padding: '0 8px',
      display: 'grid',
      'place-items': 'center',
      'border-radius': 'var(--r-ctl)',
      border: '1px solid transparent',
      background: 'transparent',
      color: 'var(--text-2)',
      cursor: 'pointer'
    },
    '.ts-icon-btn:hover': {
      background: 'var(--surface)',
      color: 'var(--text)'
    }
  },
  notes: {
    '.ts-crumbs > ol':
      'Crumbs stay on one line; a narrow header cuts them instead of wrapping out of the bar.'
  }
})
