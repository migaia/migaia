import { defineStyle } from '@migaia/part-host'

export default defineStyle({
  title: {
    zh: '图标点击区',
    en: 'Icon target size'
  },
  description: 'Icon buttons of the overview keep a 32px target.',
  order: 540,
  rules: {
    '.ts-quick, .ts-activity-toggle, .ts-event-node': {
      width: '32px',
      height: '32px'
    },
    '.ts-quick-danger:hover': {
      color: 'var(--danger)'
    }
  }
})
