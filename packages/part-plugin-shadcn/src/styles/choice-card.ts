import { defineStyle } from '@migaia/part-host'

export default defineStyle({
  title: {
    zh: '选项卡片',
    en: 'Choice card'
  },
  description: {
    zh: '选项卡片：单选组里每个选项一张卡片，用来选一个值。代替容易被看成标签页的分段按钮。圆点在标题前，选中的卡片有强调色描边和浅色底。',
    en: 'Choice cards: one radio card per option of a `shadcn:radio-group` that picks a value. Replaces segmented controls for value choices, which read as tabs. The radio dot sits before the title; the checked card gets the accent outline and a tinted fill.'
  },
  order: 390,
  rules: {
    '@layer components': {
      '.ts-choice': {
        position: 'relative',
        display: 'grid',
        'align-content': 'start',
        gap: '2px',
        'min-width': '0',
        padding: 'var(--s3) var(--s4) var(--s3) calc(var(--s4) + 26px)',
        border: '1px solid transparent',
        'border-radius': 'var(--r-panel)',
        background: 'var(--surface)',
        'box-shadow': 'var(--sh-rest)',
        color: 'var(--text)',
        'font-size': '13px',
        'text-align': 'start',
        cursor: 'pointer',
        transition:
          'background var(--t-fast) var(--ease-out), box-shadow var(--t-fast) var(--ease-out)'
      },
      '.ts-choice::before': {
        content: "''",
        position: 'absolute',
        left: 'var(--s4)',
        top: 'calc(var(--s3) + 2px)',
        width: '16px',
        height: '16px',
        'border-radius': '50%',
        border: '1.5px solid var(--text-3)',
        transition: 'border var(--t-fast) var(--ease-out)'
      },
      '.ts-choice:hover:not([data-disabled])': {
        background: 'var(--surface-2)'
      },
      ".ts-choice[data-state='checked']": {
        background: 'color-mix(in oklch, var(--accent-soft) 70%, var(--surface))',
        outline: '1.5px solid var(--accent)',
        'outline-offset': '-1.5px'
      },
      ".ts-choice[data-state='checked']::before": {
        border: '5px solid var(--accent)'
      },
      '.ts-choice:focus-visible': {
        outline: 'none',
        'box-shadow': 'var(--accent-glow), var(--sh-rest)'
      },
      '.ts-choice[data-disabled]': {
        cursor: 'not-allowed',
        opacity: '0.5'
      },
      '.ts-choice > :first-child': {
        'font-weight': '600'
      },
      '.ts-choice > :not(:first-child)': {
        color: 'var(--text-3)',
        'font-size': '12px'
      }
    }
  }
})
