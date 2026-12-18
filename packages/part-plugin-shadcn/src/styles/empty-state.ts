import { defineStyle } from '@migaia/part-host'

export default defineStyle({
  title: {
    zh: '空状态与占位',
    en: 'Empty state and skeleton'
  },
  order: 270,
  rules: {
    '.ts-empty': {
      border: '1px dashed var(--line)',
      'border-radius': 'var(--r-panel)',
      background: 'var(--surface)',
      padding: 'var(--s10) var(--s6)',
      display: 'grid',
      'justify-items': 'center',
      'text-align': 'center',
      gap: 'var(--s3)'
    },
    '.ts-empty-ico': {
      color: 'var(--text-3)'
    },
    '.ts-empty h3': {
      margin: '0',
      'font-size': '15px',
      'font-weight': '600'
    },
    '.ts-empty p': {
      margin: '0',
      'font-size': '13px',
      color: 'var(--text-2)',
      'max-width': '420px'
    },
    '.ts-empty .ts-empty-desc': {
      'font-size': '13px',
      color: 'var(--text-2)',
      'max-width': '420px'
    },
    '.ts-empty-act': {
      'margin-top': 'var(--s2)'
    },
    '.ts-skel': {
      display: 'block',
      height: '14px',
      width: '72%',
      'border-radius': '4px',
      background: 'var(--surface-2)'
    },
    '.ts-skel-head': {
      height: '10px',
      width: '48%'
    }
  },
  notes: {
    '.ts-empty .ts-empty-desc': 'Description text under a composed empty-state heading.'
  }
})
