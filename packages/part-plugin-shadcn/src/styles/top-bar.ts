import { defineStyle } from '@migaia/part-host'

export default defineStyle({
  title: {
    zh: '顶部导航栏',
    en: 'Top bar'
  },
  description: {
    zh: '控制台外框：页面上方固定的一行，放标志、当前位置和它的页面。有第二级导航的页面把它放进可收起的侧栏，其他页面用满整个宽度。',
    en: 'Console shell: one sticky row with the brand, the open scope and its pages, above the page. A page with a second navigation level puts it in a sidebar that folds away; every other page uses the full width.'
  },
  order: 460,
  rules: {
    '.ts-shell': {
      '--topbar-h': 'var(--header-h)',
      'min-height': '100dvh',
      'max-width': '100%'
    },
    '.ts-topbar': {
      position: 'sticky',
      top: '0',
      'z-index': '20',
      height: 'var(--topbar-h)',
      padding: '0 var(--s8)',
      background: 'var(--bg-rail)',
      'box-shadow': '0 1px 0 var(--line-soft)'
    },
    '.ts-topbar-scope': {
      flex: '0 1 auto',
      'min-width': '0',
      display: 'flex',
      'align-items': 'center',
      gap: 'var(--s3)'
    },
    '.ts-topbar-actions': {
      flex: 'none',
      'margin-inline-start': 'auto'
    },
    '.ts-topbar .ts-search': {
      width: '220px'
    },
    '.ts-topbar .ts-brand': {
      height: 'auto',
      padding: '0',
      border: '0',
      gap: 'var(--s2)'
    },
    '.ts-topbar .ts-crumbs': {
      'padding-inline-start': 'var(--s3)',
      'border-inline-start': '1px solid var(--line)',
      'font-size': '14px'
    },
    ".ts-topbar .ts-crumbs [data-slot='breadcrumb-link'] > a::before, .ts-topbar .ts-crumbs [data-slot='breadcrumb-page'] > span::before":
      {
        content: 'none'
      },
    '.ts-topbar .ts-crumbs li:not(.ts-crumb-sep)': {
      'min-width': '0'
    },
    '.ts-topbar .ts-crumbs li > a, .ts-topbar .ts-crumbs li > span': {
      display: 'block',
      overflow: 'hidden',
      'text-overflow': 'ellipsis'
    },
    '.ts-topbar .ts-crumbs ol > :last-child': {
      color: 'var(--text)',
      'font-weight': '600'
    },
    '.ts-topbar .ts-crumb-sep': {
      display: 'block',
      color: 'var(--text-3)'
    },
    '.ts-scope-switch.ts-scope-switch': {
      width: '28px',
      'min-width': '28px',
      height: '30px',
      'margin-inline-start': 'calc(-1 * var(--s2))',
      padding: '0',
      color: 'var(--text-3)'
    },
    '.ts-scope-switch:hover': {
      color: 'var(--text)'
    },
    '.ts-avatar-btn.ts-avatar-btn': {
      flex: 'none',
      width: '32px',
      'min-width': '32px',
      height: '32px',
      'justify-content': 'center',
      padding: '0',
      'border-radius': '999px',
      'corner-shape': 'round',
      background: 'var(--accent-soft)',
      color: 'var(--accent)',
      'font-weight': '600'
    }
  },
  notes: {
    '.ts-topbar .ts-search': 'The bar also holds the page links, so the search box stays short.',
    '.ts-topbar .ts-crumbs ol > :last-child':
      'The innermost scope, last in the list whether or not its entry has a wrapper.',
    '.ts-topbar .ts-crumb-sep':
      'Its template row may wrap the separator, which then opens the wrapper but not the list.'
  }
})
