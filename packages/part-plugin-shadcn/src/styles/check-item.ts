import { defineStyle } from '@migaia/part-host'

export default defineStyle({
  title: {
    zh: '带说明的勾选项',
    en: 'Checkbox with a description'
  },
  description: {
    zh: '带说明的勾选项：名称下面一行小字说明用途，点整行都能勾选，选中时底色变浅。',
    en: 'A `shadcn:checkbox` with a description: the purpose sits under the name, the whole row toggles it, and a checked row is tinted.'
  },
  order: 395,
  rules: {
    '.ts-check-group': {
      'padding-inline': 'var(--s3)'
    },
    '.ts-check': {
      display: 'grid',
      'grid-template-columns': '16px minmax(0, 1fr)',
      'column-gap': 'var(--s3)',
      'row-gap': '2px',
      'align-items': 'center',
      padding: 'var(--s2) var(--s3)',
      'border-radius': 'var(--r-ctl)',
      'font-size': '13px',
      cursor: 'pointer',
      transition: 'background var(--t-fast) var(--ease-out)'
    },
    '.ts-check:hover': {
      background: 'var(--surface-2)'
    },
    ".ts-check:has([data-state='checked'])": {
      background: 'color-mix(in oklch, var(--accent-soft) 70%, var(--surface))'
    },
    '.ts-check-t': {
      color: 'var(--text)',
      'font-weight': '550'
    },
    '.ts-check-d': {
      'grid-column': '2',
      color: 'var(--text-3)',
      'font-size': '12px',
      'line-height': '1.5'
    },
    '.ts-check:has([data-disabled])': {
      cursor: 'not-allowed',
      opacity: '0.5'
    }
  }
})
