import { defineStyle } from '@migaia/part-host'

export default defineStyle({
  title: {
    zh: '页面元素',
    en: 'Page elements'
  },
  order: 50,
  rules: {
    '@layer base': {
      '*': {
        'box-sizing': 'border-box',
        'border-color': 'var(--line)'
      },
      '@supports (corner-shape: squircle)': {
        '*': {
          'corner-shape': 'squircle'
        },
        "[data-shape='circle']": {
          'corner-shape': 'round'
        }
      },
      body: {
        margin: '0',
        'background-color': 'var(--bg)',
        color: 'var(--text)',
        font: '14px/1.5 var(--font)',
        '-webkit-font-smoothing': 'antialiased'
      },
      ':focus-visible': {
        outline: 'none',
        'box-shadow': 'var(--accent-glow)',
        'border-radius': 'var(--r-ctl)'
      }
    }
  },
  notes: {
    '@supports (corner-shape: squircle)':
      'Continuous corners on every rounded box where the browser supports them.'
  }
})
