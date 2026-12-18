import { defineStyle } from '@migaia/part-host'

export default defineStyle({
  title: {
    zh: '侧边导航',
    en: 'Side navigation'
  },
  description:
    'Side navigation (星图 rail): rows of `shadcn:nav-item` links and `shadcn:nav-toggle` group rows under small section headings. The current row gets a tinted fill and an accent tick on its edge; group rows turn their chevron when open; nested rows indent without a glyph.',
  order: 410,
  rules: {
    '@layer components': {
      '.ts-nav': {
        display: 'grid',
        gap: '2px'
      },
      '.ts-nav-sec': {
        padding: 'var(--s4) 10px 6px',
        'font-size': '11px',
        'font-weight': '600',
        'letter-spacing': '0.06em',
        color: 'var(--text-3)'
      },
      "[data-slot='nav-item'], [data-slot='nav-toggle']": {
        position: 'relative',
        display: 'flex',
        'align-items': 'center',
        gap: '10px',
        width: '100%',
        'min-height': '34px',
        margin: '0',
        padding: '0 10px',
        border: '0',
        'border-radius': 'var(--r-ctl)',
        background: 'transparent',
        color: 'var(--text-2)',
        font: 'inherit',
        'font-size': '13.5px',
        'font-weight': '500',
        'line-height': '1.2',
        'text-align': 'left',
        'text-decoration': 'none',
        cursor: 'pointer',
        transition: 'background var(--t-fast), color var(--t-fast)'
      },
      "[data-slot='nav-item-icon']": {
        flex: 'none',
        width: '16px',
        height: '16px',
        'stroke-width': '1.75',
        color: 'var(--text-3)',
        transition: 'color var(--t-fast)'
      },
      "[data-slot='nav-item-label']": {
        flex: '1',
        'min-width': '0',
        overflow: 'hidden',
        'text-overflow': 'ellipsis',
        'white-space': 'nowrap'
      },
      "[data-slot='nav-item-count']": {
        flex: 'none',
        'min-width': '20px',
        padding: '1px 6px',
        'border-radius': '999px',
        background: 'var(--surface-2)',
        color: 'var(--text-3)',
        'font-size': '11.5px',
        'font-variant-numeric': 'tabular-nums',
        'text-align': 'center'
      },
      "[data-slot='nav-item-count']:empty": {
        display: 'none'
      },
      "[data-slot='nav-item-chevron']": {
        flex: 'none',
        width: '14px',
        height: '14px',
        color: 'var(--text-3)',
        transition: 'transform var(--t-fast)'
      },
      "[data-slot='nav-toggle'][aria-expanded='true'] [data-slot='nav-item-chevron']": {
        transform: 'rotate(90deg)'
      },
      "[data-slot='nav-item']:hover, [data-slot='nav-toggle']:hover": {
        background: 'var(--surface)',
        color: 'var(--text)'
      },
      "[data-slot='nav-item']:hover [data-slot='nav-item-icon'], [data-slot='nav-toggle']:hover [data-slot='nav-item-icon']":
        {
          color: 'var(--text-2)'
        },
      "[data-slot='nav-item'][aria-current='page']": {
        background: 'var(--accent-soft)',
        color: 'var(--text)'
      },
      "[data-slot='nav-item'][aria-current='page'] [data-slot='nav-item-icon']": {
        color: 'var(--accent)'
      },
      "[data-slot='nav-item'][aria-current='page']::before": {
        content: "''",
        position: 'absolute',
        left: '0',
        top: '50%',
        width: '3px',
        height: '16px',
        'margin-top': '-8px',
        'border-radius': '0 3px 3px 0',
        background: 'var(--accent)'
      },
      "[data-slot='nav-item']:focus-visible, [data-slot='nav-toggle']:focus-visible": {
        outline: '2px solid var(--accent)',
        'outline-offset': '-2px'
      },
      "[data-slot='nav-item'][data-depth='1']": {
        'min-height': '30px',
        'padding-left': '36px',
        'font-size': '13px',
        'font-weight': '400'
      },
      "[data-slot='nav-item'][data-depth='1'] [data-slot='nav-item-icon']": {
        display: 'none'
      }
    }
  },
  notes: {
    "[data-slot='nav-item'][data-depth='1']":
      "A row inside an opened group: indented under its parent's glyph, smaller, no glyph."
  }
})
