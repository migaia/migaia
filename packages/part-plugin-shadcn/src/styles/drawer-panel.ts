import { defineStyle } from '@migaia/part-host'

export default defineStyle({
  title: {
    zh: '抽屉',
    en: 'Drawer'
  },
  description: {
    zh: '右侧抽屉：靠右边的面板，放新建或编辑表单。头部和底部固定，只有中间滚动；内容多的表单有更宽的一档；窗口窄于 768px 时占满屏幕。',
    en: 'Right drawer: a `shadcn:sheet-content` on the right edge holding a create or edit form. The header and footer stay in place; only the body scrolls. `ts-drawer-form` is the form around body and footer, so the footer holds its submit button; `ts-drawer-lg` is wider. Below 768px it fills the screen.'
  },
  order: 400,
  rules: {
    "[data-slot='sheet-content'].ts-drawer": {
      width: 'min(480px, 60vw)',
      'max-width': 'none',
      padding: '0',
      gap: '0',
      border: '0',
      background: 'var(--surface)',
      'box-shadow': 'var(--sh-lift)'
    },
    '.ts-drawer-h': {
      flex: 'none',
      display: 'grid',
      gap: 'var(--s1)',
      padding: 'var(--s4) var(--s5)',
      'text-align': 'start',
      'box-shadow': '0 1px 0 var(--line-soft)'
    },
    '.ts-drawer-h h2': {
      margin: '0',
      'font-size': '16px',
      'font-weight': '650'
    },
    '.ts-drawer-b': {
      flex: '1',
      'min-height': '0',
      'overflow-y': 'auto',
      'overscroll-behavior': 'contain',
      padding: 'var(--s5)',
      display: 'grid',
      'align-content': 'start',
      gap: 'var(--s5)'
    },
    '.ts-drawer-f': {
      flex: 'none',
      display: 'flex',
      'justify-content': 'flex-end',
      gap: 'var(--s2)',
      padding: 'var(--s4) var(--s5)',
      'box-shadow': '0 -1px 0 var(--line-soft)'
    },
    "[data-slot='sheet-content'].ts-drawer-lg": {
      width: 'min(720px, 80vw)'
    },
    '.ts-drawer-form': {
      flex: '1',
      'min-height': '0',
      display: 'flex',
      'flex-direction': 'column'
    },
    ".ts-drawer-b [data-slot='tabs-list']": {
      'justify-content': 'flex-start'
    },
    ".ts-drawer-b [data-slot='select-trigger'][data-size='default']": {
      width: '100%'
    },
    '@media (max-width: 767px)': {
      "[data-slot='sheet-content'].ts-drawer": {
        width: '100vw'
      }
    }
  }
})
