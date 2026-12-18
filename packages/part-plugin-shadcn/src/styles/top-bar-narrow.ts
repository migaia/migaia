import { defineStyle } from '@migaia/part-host'

export default defineStyle({
  title: {
    zh: '窄屏顶部栏',
    en: 'Top bar on narrow screens'
  },
  description: {
    zh: '空间变窄时，搜索框先缩成图标，页面链接最后才需要滚动。',
    en: 'Less room: the search box shrinks to its icon before the page links have to scroll.'
  },
  order: 490,
  rules: {
    '@media (max-width: 1279px)': {
      '.ts-topbar .ts-search': {
        width: 'auto'
      },
      '.ts-topbar .ts-search span, .ts-topbar .ts-search .ts-kbd, .ts-topbar .ts-brand-title': {
        display: 'none'
      }
    },
    '@media (max-width: 767px)': {
      '.ts-shell:has(.ts-topnav)': {
        '--topbar-h': 'calc(var(--header-h) + 44px)'
      },
      '.ts-topbar': {
        'flex-wrap': 'wrap',
        'align-content': 'flex-start',
        'row-gap': '0',
        padding: '0 var(--s4)'
      },
      '.ts-topbar-scope, .ts-topbar-actions': {
        height: 'var(--header-h)'
      },
      '.ts-topbar-scope': {
        flex: '1 1 0'
      },
      '.ts-topnav': {
        order: '1',
        flex: '0 0 calc(100% + 2 * var(--s4))',
        height: '44px',
        margin: '0 calc(-1 * var(--s4))',
        padding: '0 calc(var(--s4) - 10px)'
      },
      ".ts-topnav [data-slot='nav-item'][aria-current='page']::before": {
        bottom: '-6px'
      },
      '.ts-topbar .ts-crumbs ol > :nth-last-child(n + 4)': {
        display: 'none !important'
      },
      '.ts-shell-body': {
        'flex-direction': 'column'
      },
      '.ts-side': {
        position: 'static',
        flex: 'none',
        display: 'none',
        'align-self': 'stretch',
        height: 'auto',
        padding: '0 var(--s4) var(--s3)',
        'box-shadow': 'none'
      },
      '.ts-side-toggle.ts-side-toggle, .ts-shell[data-rail-hidden] .ts-side-toggle': {
        position: 'static',
        'align-self': 'flex-start',
        width: 'auto',
        height: '34px',
        margin: 'var(--s4) var(--s4) 0',
        padding: '0 var(--s3)',
        'border-radius': 'var(--r-ctl)'
      },
      '.ts-side-toggle > span': {
        display: 'inline'
      },
      '.ts-side > * > .ts-nav-sec:first-child, .ts-side > .ts-nav-sec:first-child': {
        display: 'none'
      },
      '.ts-side-toggle svg': {
        transform: 'rotate(-90deg)'
      },
      '.ts-shell[data-rail-hidden] .ts-side': {
        display: 'flex'
      },
      '.ts-shell[data-rail-hidden] .ts-side-toggle svg': {
        transform: 'rotate(90deg)'
      }
    }
  },
  notes: {
    '.ts-shell:has(.ts-topnav)':
      'A phone cannot hold the links beside the scope: they take a scrolling line of their own.',
    '.ts-topbar .ts-crumbs ol > :nth-last-child(n + 4)':
      'Keep the two innermost scopes; the outer one is a step up from them.',
    '.ts-shell-body':
      'The sidebar folds out under its own button, above the page, and starts folded.',
    '.ts-side > * > .ts-nav-sec:first-child, .ts-side > .ts-nav-sec:first-child':
      'The button above already names the sidebar.'
  }
})
