import { defineStyle } from '@migaia/part-host'

export default defineStyle({
  title: {
    zh: '编辑器画布',
    en: 'Editor canvas'
  },
  order: 230,
  rules: {
    '.ts-canvas-wrap': {
      position: 'relative',
      'min-width': '0',
      border: '0',
      outline: 'none',
      background:
        'radial-gradient(circle, var(--line-soft) 1px, transparent 1.2px) 0 0 / 8px 8px, var(--bg)',
      overflow: 'auto'
    },
    '.ts-frame': {
      margin: 'var(--s10) auto',
      width: '760px',
      background: 'var(--surface)',
      border: '1px solid var(--line-soft)',
      'border-radius': 'var(--r-panel)',
      'box-shadow': 'var(--shadow-pop)',
      padding: 'var(--s6)',
      display: 'grid',
      gap: 'var(--s4)'
    },
    '.ts-sel-box': {
      position: 'relative',
      outline: '1.5px solid var(--accent)',
      'outline-offset': '3px',
      'border-radius': '4px'
    },
    '.ts-sel-badge': {
      position: 'absolute',
      left: '-4px',
      top: '-26px',
      height: '20px',
      padding: '0 6px',
      'border-radius': '4px',
      background: 'var(--accent)',
      color: 'var(--accent-ink)',
      font: '600 11px var(--mono)',
      display: 'flex',
      'align-items': 'center'
    },
    '.ts-guide-v': {
      position: 'absolute',
      top: '-40px',
      bottom: '-40px',
      width: '1px',
      background: 'var(--accent)',
      opacity: '0.7'
    }
  }
})
