import { defineStyle } from '@migaia/part-host'

export default defineStyle({
  title: {
    zh: '弹出菜单',
    en: 'Popover menu'
  },
  description: {
    zh: '弹出菜单：组织切换菜单和用户菜单。',
    en: 'Normative popovers: organization switcher & user avatar menu.'
  },
  order: 360,
  rules: {
    '.ts-menu': {
      width: '280px',
      padding: 'var(--s2)',
      background: 'var(--surface)',
      border: '1px solid var(--line)',
      'border-radius': 'var(--r-panel)',
      'box-shadow': 'var(--shadow-pop)',
      display: 'grid',
      gap: '2px'
    },
    '.ts-menu-user': {
      width: '288px'
    },
    '.ts-menu-user-info': {
      display: 'flex',
      'flex-direction': 'column',
      gap: '2px',
      'min-width': '0'
    },
    '.ts-menu-sec': {
      padding: 'var(--s2) var(--s3) var(--s1)',
      'font-size': '12px',
      color: 'var(--text-3)'
    },
    '.ts-menu-item': {
      width: '100%',
      border: '0',
      background: 'transparent',
      display: 'flex',
      'align-items': 'center',
      gap: 'var(--s3)',
      height: '34px',
      padding: '0 var(--s3)',
      'border-radius': 'var(--r-ctl)',
      color: 'var(--text-2)',
      'text-decoration': 'none',
      'text-align': 'left',
      cursor: 'pointer',
      'font-size': '13px'
    },
    '.ts-menu-item:hover, .ts-menu-item-active': {
      background: 'var(--surface-2)',
      color: 'var(--text)'
    },
    '.ts-menu-end': {
      'margin-left': 'auto'
    },
    '.ts-menu-sep': {
      height: '1px',
      background: 'var(--line-soft)',
      margin: 'var(--s1) 0'
    },
    '.ts-menu-row': {
      display: 'flex',
      'align-items': 'center',
      'justify-content': 'space-between',
      gap: 'var(--s3)',
      padding: 'var(--s1) var(--s3)',
      'font-size': '13px',
      color: 'var(--text-2)'
    }
  }
})
