import { defineStyle } from '@migaia/part-host'

export default defineStyle({
  title: {
    zh: '侧栏目录',
    en: 'Rail tree'
  },
  description: {
    zh: '星点连线的路径树。',
    en: 'Connected-points path tree.'
  },
  order: 110,
  rules: {
    '.ts-tree': {
      'list-style': 'none',
      margin: '0',
      padding: '0 var(--s3) var(--s4)',
      flex: '1',
      'min-height': '0',
      'overflow-y': 'auto'
    },
    '.ts-tree li': {
      position: 'relative'
    },
    '.ts-node': {
      position: 'relative',
      display: 'flex',
      'align-items': 'center',
      gap: 'var(--s3)',
      width: '100%',
      height: '32px',
      padding: '0 var(--s2) 0 30px',
      border: '0',
      'border-radius': 'var(--r-ctl)',
      background: 'transparent',
      color: 'var(--text-2)',
      'text-decoration': 'none',
      'text-align': 'left',
      cursor: 'pointer',
      transition: 'background var(--t-fast), color var(--t-fast)'
    },
    '.ts-node:hover': {
      background: 'var(--surface)',
      color: 'var(--text)'
    },
    '.ts-node::before': {
      content: "''",
      position: 'absolute',
      left: '11px',
      top: '50%',
      width: '7px',
      height: '7px',
      'margin-top': '-3.5px',
      'border-radius': '50%',
      border: '1px solid var(--text-3)',
      background: 'var(--bg-rail)',
      'z-index': '1'
    },
    '.ts-tree .ts-sub': {
      'list-style': 'none',
      margin: '0',
      padding: '0 0 0 var(--s5)',
      position: 'relative'
    },
    '.ts-tree .ts-sub::before': {
      content: "''",
      position: 'absolute',
      left: '14.5px',
      top: '-10px',
      bottom: '16px',
      width: '1px',
      background: 'var(--line)'
    },
    '.ts-node.ts-on-path::before': {
      'border-color': 'var(--accent)',
      background: 'var(--accent)'
    },
    '.ts-node.ts-active': {
      color: 'var(--text)',
      background: 'var(--surface)'
    },
    '.ts-node.ts-active::before': {
      'border-color': 'var(--accent)',
      background: 'var(--accent)',
      'box-shadow': 'var(--accent-glow)'
    },
    '.ts-sub.ts-lit::before': {
      background:
        'linear-gradient(var(--accent), var(--accent)) no-repeat top / 1px var(--lit, 50%), var(--line)'
    },
    '.ts-node .ts-count': {
      'margin-left': 'auto',
      'font-size': '12px',
      color: 'var(--text-3)'
    },
    '.ts-rail-nav': {
      'margin-top': 'auto',
      padding: 'var(--s3)',
      'border-top': '1px solid var(--line-soft)',
      display: 'grid',
      gap: '2px'
    },
    '.ts-rail-nav a, .ts-rail-nav button': {
      display: 'flex',
      'align-items': 'center',
      gap: 'var(--s3)',
      height: '32px',
      padding: '0 var(--s3)',
      border: '0',
      'border-radius': 'var(--r-ctl)',
      background: 'transparent',
      color: 'var(--text-2)',
      'text-decoration': 'none',
      cursor: 'pointer'
    },
    ".ts-rail-nav a:hover, .ts-rail-nav button:hover, .ts-rail-nav a[aria-current='page']": {
      background: 'var(--surface)',
      color: 'var(--text)'
    },
    '.ts-rail .ts-btn-primary': {
      background: 'var(--surface)',
      'border-color': 'var(--line)',
      color: 'var(--text)',
      'font-weight': '500'
    },
    '.ts-ico': {
      width: '16px',
      height: '16px',
      flex: 'none',
      stroke: 'currentColor',
      fill: 'none',
      'stroke-width': '1.5',
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round'
    }
  },
  notes: {
    '.ts-rail .ts-btn-primary':
      'Enforce single-primary-per-viewport: rail actions stay secondary/ghost.'
  }
})
