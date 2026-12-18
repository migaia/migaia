import { defineStyle } from '@migaia/part-host'

export default defineStyle({
  title: {
    zh: '页面链接',
    en: 'Page links'
  },
  description: {
    zh: '当前位置下的页面链接：文字链接，正在看的页面在栏的下边缘有下划线。',
    en: "Pages of the open scope: text links, the shown one underlined on the bar's lower edge."
  },
  order: 470,
  rules: {
    '.ts-topnav': {
      flex: '0 1 auto',
      'min-width': '0',
      height: '100%',
      'margin-inline-start': 'var(--s2)',
      gap: 'var(--s1)',
      'overflow-x': 'auto',
      'scrollbar-width': 'none'
    },
    '.ts-topnav::-webkit-scrollbar': {
      display: 'none'
    },
    ".ts-topnav [data-slot='nav-item']": {
      flex: 'none',
      width: 'auto',
      gap: '6px',
      'min-height': '0',
      height: '32px',
      margin: 'auto 0'
    },
    ".ts-topnav [data-slot='nav-item'] .ts-nav-icon": {
      display: 'none'
    },
    ".ts-topnav [data-slot='nav-item'][aria-current='page']": {
      background: 'transparent'
    },
    ".ts-topnav [data-slot='nav-item'][aria-current='page']::before": {
      top: 'auto',
      bottom: 'calc((32px - var(--header-h)) / 2)',
      left: '10px',
      right: '10px',
      width: 'auto',
      height: '2px',
      margin: '0',
      'border-radius': '2px 2px 0 0'
    }
  }
})
