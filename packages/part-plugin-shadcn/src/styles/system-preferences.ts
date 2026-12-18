import { defineStyle } from '@migaia/part-host'

export default defineStyle({
  title: {
    zh: '系统偏好',
    en: 'System preferences'
  },
  description: {
    zh: '系统设为减少动态效果时，没有移动动画，状态立即切换。',
    en: 'Honor reduced-motion preference: zero movement, instant state transitions.'
  },
  order: 380,
  rules: {
    '@media (prefers-reduced-motion: reduce)': {
      '*, *::before, *::after': {
        'animation-duration': '0.01ms !important',
        'animation-iteration-count': '1 !important',
        'transition-duration': '0.01ms !important',
        'scroll-behavior': 'auto !important'
      }
    },
    '@media (forced-colors: active)': {
      '.ts-card, .ts-panel, .ts-dialog': {
        'border-color': 'CanvasText'
      }
    }
  },
  notes: {
    '@media (forced-colors: active)':
      'Borders come back when the system forces its own colours, since shadows are dropped there.'
  }
})
