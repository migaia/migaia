import { defineStyle } from '@migaia/part-host'

export default defineStyle({
  title: {
    zh: '项目地图',
    en: 'Project map'
  },
  order: 180,
  rules: {
    '.ts-map': {
      position: 'relative',
      height: '520px',
      border: '1px solid var(--line-soft)',
      'border-radius': 'var(--r-panel)',
      background:
        'radial-gradient( circle at 50% 50%, color-mix(in oklch, var(--accent) 6%, transparent), transparent 55% ), var(--surface)',
      overflow: 'hidden'
    },
    '.ts-map-legend': {
      position: 'absolute',
      left: 'var(--s4)',
      bottom: 'var(--s4)',
      display: 'flex',
      gap: 'var(--s3)',
      padding: 'var(--s2) var(--s3)',
      background: 'color-mix(in oklch, var(--bg) 80%, transparent)',
      border: '1px solid var(--line-soft)',
      'border-radius': 'var(--r-ctl)',
      'font-size': '12px',
      color: 'var(--text-2)'
    },
    '.ts-map-legend span': {
      display: 'inline-flex',
      'align-items': 'center',
      gap: '6px'
    },
    '.ts-map-tools': {
      position: 'absolute',
      right: 'var(--s4)',
      top: 'var(--s4)',
      display: 'flex',
      gap: 'var(--s1)',
      padding: 'var(--s1)',
      background: 'color-mix(in oklch, var(--bg) 80%, transparent)',
      border: '1px solid var(--line-soft)',
      'border-radius': 'var(--r-ctl)'
    },
    '.ts-agent-card': {
      position: 'absolute',
      right: 'var(--s4)',
      bottom: 'var(--s4)',
      width: '260px',
      padding: 'var(--s3) var(--s4)',
      background: 'color-mix(in oklch, var(--bg) 85%, transparent)',
      border: '1px solid var(--line)',
      'border-radius': 'var(--r-panel)',
      'font-size': '12px',
      display: 'grid',
      gap: 'var(--s2)'
    }
  }
})
