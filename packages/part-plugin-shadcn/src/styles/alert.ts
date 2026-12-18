import { defineStyle } from '@migaia/part-host'

export default defineStyle({
  title: {
    zh: '提示条',
    en: 'Alert'
  },
  order: 340,
  rules: {
    '.ts-alert': {
      display: 'flex',
      gap: 'var(--s3)',
      'align-items': 'flex-start',
      padding: 'var(--s3) var(--s4)',
      'border-radius': 'var(--r-ctl)',
      border: '1px solid color-mix(in oklch, var(--danger) 45%, transparent)',
      background: 'color-mix(in oklch, var(--danger) 10%, transparent)',
      color: 'var(--text)',
      'font-size': '13px'
    },
    '.ts-alert b': {
      color: 'var(--danger)',
      'font-weight': '600',
      flex: 'none'
    },
    '.ts-alert .ts-alert-lead': {
      color: 'var(--danger)',
      'font-weight': '600',
      flex: 'none'
    },
    '.ts-alert-warn .ts-alert-lead': {
      color: 'var(--warn)'
    },
    '.ts-alert-info .ts-alert-lead': {
      color: 'var(--indigo)'
    },
    '.ts-alert-warn': {
      'border-color': 'color-mix(in oklch, var(--warn) 45%, transparent)',
      background: 'color-mix(in oklch, var(--warn) 10%, transparent)'
    },
    '.ts-alert-warn b': {
      color: 'var(--warn)'
    },
    '.ts-alert-info': {
      'border-color': 'color-mix(in oklch, var(--indigo) 45%, transparent)',
      background: 'color-mix(in oklch, var(--indigo) 10%, transparent)'
    },
    '.ts-alert-info b': {
      color: 'var(--indigo)'
    }
  },
  notes: {
    '.ts-alert .ts-alert-lead': 'Lead text of a composed alert row; tone classes recolor it.'
  }
})
