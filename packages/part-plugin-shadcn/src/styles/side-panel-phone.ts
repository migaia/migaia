import { defineStyle } from '@migaia/part-host'

export default defineStyle({
  title: {
    zh: '手机侧栏',
    en: 'Side panel on phones'
  },
  order: 500,
  rules: {
    '@media (max-width: 767px)': {
      '.ts-set-sec': {
        'grid-template-columns': 'minmax(0, 1fr)'
      },
      '.member-row': {
        'flex-wrap': 'wrap'
      }
    }
  },
  notes: {
    '.ts-set-sec':
      'A settings section puts its intro above its fields, and a list row its actions under its text.'
  }
})
