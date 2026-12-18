import { defineStyle } from '@migaia/part-host'

export default defineStyle({
  title: {
    zh: '编辑器面板',
    en: 'Editor panes'
  },
  order: 220,
  rules: {
    '.ts-ed-body': {
      display: 'grid',
      'grid-template-columns': '264px 1fr 320px',
      'min-height': '0'
    },
    '.ts-pane': {
      'min-height': '0',
      overflow: 'auto',
      background: 'var(--bg-rail)'
    },
    '.ts-pane-left': {
      'border-right': '1px solid var(--line-soft)'
    },
    '.ts-pane-right': {
      'border-left': '1px solid var(--line-soft)'
    },
    '.ts-pane-h': {
      position: 'sticky',
      top: '0',
      'z-index': '2',
      display: 'flex',
      'align-items': 'center',
      gap: 'var(--s2)',
      height: '40px',
      padding: '0 var(--s4)',
      'font-size': '12px',
      'font-weight': '600',
      color: 'var(--text-2)',
      background: 'var(--bg-rail)',
      'border-bottom': '1px solid var(--line-soft)'
    },
    '.ts-palette': {
      display: 'grid',
      'grid-template-columns': '1fr 1fr',
      gap: 'var(--s2)',
      padding: 'var(--s3) var(--s4) var(--s4)'
    },
    '.ts-chip': {
      display: 'grid',
      gap: '6px',
      padding: 'var(--s3)',
      border: '1px solid var(--line-soft)',
      'border-radius': 'var(--r-ctl)',
      background: 'var(--surface)',
      'font-size': '12px',
      cursor: 'grab',
      'text-align': 'left',
      color: 'var(--text)'
    },
    '.ts-chip:hover': {
      'border-color': 'var(--line)'
    },
    '.ts-chip-glyph': {
      height: '22px',
      'border-radius': '4px',
      background: 'var(--surface-2)'
    },
    '.ts-outline': {
      'list-style': 'none',
      margin: '0',
      padding: 'var(--s2) var(--s3) var(--s4)',
      'font-size': '13px'
    },
    '.ts-outline li': {
      display: 'flex',
      'align-items': 'center',
      gap: 'var(--s2)',
      height: '28px',
      'padding-left': 'calc(var(--d, 0) * 16px + 8px)',
      'border-radius': '4px',
      color: 'var(--text-2)',
      position: 'relative'
    },
    '.ts-outline li.ts-sel': {
      background: 'var(--accent-soft)',
      color: 'var(--text)'
    },
    '.ts-outline li .ts-k': {
      'margin-left': 'auto',
      'padding-right': 'var(--s2)',
      font: '11px var(--mono)',
      color: 'var(--text-3)'
    }
  }
})
