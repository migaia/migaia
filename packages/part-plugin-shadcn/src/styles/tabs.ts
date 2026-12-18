import { defineStyle } from '@migaia/part-host'

export default defineStyle({
  title: {
    zh: '标签页',
    en: 'Tabs'
  },
  description: {
    zh: '项目标签、地图面板和交付流程。',
    en: 'Project tabs, map panel, delivery pipeline.'
  },
  order: 170,
  rules: {
    '.ts-tabs': {
      display: 'flex',
      gap: 'var(--s1)',
      'border-bottom': '1px solid var(--line-soft)'
    },
    '.ts-tab': {
      position: 'relative',
      padding: 'var(--s3) var(--s3)',
      color: 'var(--text-2)',
      cursor: 'pointer',
      'font-size': '13px',
      'text-decoration': 'none'
    },
    '.ts-tab-on': {
      color: 'var(--text)'
    },
    '.ts-tab-on::after': {
      content: "''",
      position: 'absolute',
      left: 'var(--s3)',
      right: 'var(--s3)',
      bottom: '-1px',
      height: '2px',
      'border-radius': '2px',
      background: 'var(--accent)'
    }
  }
})
