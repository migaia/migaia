import { defineStyle } from '@migaia/part-host'

export default defineStyle({
  title: {
    zh: '基础尺寸',
    en: 'Base sizes'
  },
  description: {
    zh: '间距、圆角、字体、动画和外框尺寸的基础值。',
    en: 'Normative spacing, radius, typography, motion, and shell geometry tokens.'
  },
  order: 20,
  rules: {
    ':root': {
      '--s1': '4px',
      '--s2': '8px',
      '--s3': '12px',
      '--s4': '16px',
      '--s5': '20px',
      '--s6': '24px',
      '--s8': '32px',
      '--s10': '40px',
      '--s12': '48px',
      '--s16': '64px',
      '--r-ctl': '10px',
      '--r-panel': '14px',
      '--r-pill': '999px',
      '--font':
        "ui-sans-serif, system-ui, -apple-system, 'PingFang SC', 'Microsoft YaHei', sans-serif",
      '--mono': "ui-monospace, 'SF Mono', Menlo, monospace",
      '--ease-out': 'cubic-bezier(0.2, 0.7, 0.2, 1)',
      '--t-fast': '120ms',
      '--t-med': '180ms',
      '--rail-w': '248px',
      '--header-h': '56px',
      '--radius': 'var(--r-ctl)',
      '--radius-panel': 'var(--r-panel)'
    }
  }
})
