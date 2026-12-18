import { defineStyle } from '@migaia/part-host'

export default defineStyle({
  title: {
    zh: '弹窗',
    en: 'Dialog'
  },
  description: {
    zh: '对话框、可选的预设卡片、折叠区和表单内的提示。',
    en: 'Dialog, selectable preset cards, disclosure, and in-form alerts.'
  },
  order: 310,
  rules: {
    '.ts-scrim': {
      position: 'fixed',
      inset: '0',
      'z-index': '40',
      background: 'oklch(0.1 0.02 262 / 0.55)',
      display: 'grid',
      'place-items': 'center',
      padding: 'var(--s4)'
    },
    '.ts-dialog': {
      width: '640px',
      'max-width': 'calc(100vw - 32px)',
      background: 'var(--surface)',
      border: '1px solid transparent',
      'border-radius': 'var(--r-panel)',
      'box-shadow': 'var(--sh-lift)',
      display: 'grid',
      'max-height': 'calc(100dvh - 32px)',
      'grid-template-rows': 'auto minmax(0, 1fr) auto'
    },
    ".ts-dialog[data-slot='dialog-content']": {
      padding: '0',
      gap: '0'
    },
    '.ts-dialog.ts-dialog-sm': {
      width: '480px'
    },
    '.ts-dialog.ts-dialog-lg': {
      width: '880px'
    },
    '.ts-dialog.ts-dialog-lg .ts-dialog-h, .ts-dialog.ts-dialog-lg .ts-dialog-b, .ts-dialog.ts-dialog-lg .ts-dialog-f':
      {
        'padding-inline': 'var(--s8)'
      },
    '.ts-dialog.ts-dialog-lg .ts-dialog-sticky-foot': {
      'margin-inline': 'calc(-1 * var(--s8))',
      'padding-inline': 'var(--s8)'
    },
    '.ts-dialog-h': {
      padding: 'var(--s6) var(--s6) var(--s2)'
    },
    '.ts-dialog-h h2': {
      margin: '0',
      'font-size': '18px',
      'font-weight': '600'
    },
    '.ts-dialog-h p': {
      margin: 'var(--s1) 0 0',
      color: 'var(--text-2)',
      'font-size': '13px'
    },
    '.ts-dialog-b': {
      padding: 'var(--s4) var(--s6) var(--s6)',
      display: 'grid',
      'align-content': 'start',
      gap: 'var(--s5)',
      'min-height': '0',
      'overflow-y': 'auto',
      'overscroll-behavior': 'contain',
      'scrollbar-width': 'thin',
      'scrollbar-color': 'var(--line) transparent'
    },
    '.ts-dialog-sticky-foot': {
      position: 'sticky',
      bottom: 'calc(-1 * var(--s6))',
      'z-index': '1',
      margin: 'var(--s2) calc(-1 * var(--s6)) calc(-1 * var(--s6))',
      padding: 'var(--s4) var(--s6)',
      background: 'var(--surface)',
      'box-shadow': '0 -1px 0 var(--line-soft)'
    },
    '.ts-dialog-f': {
      display: 'flex',
      'justify-content': 'flex-end',
      gap: 'var(--s2)',
      padding: 'var(--s4) var(--s6)',
      'border-top': '1px solid var(--line-soft)'
    },
    '.ts-dialog-b .ts-dialog-f:not(.ts-dialog-sticky-foot)': {
      margin: '0 calc(-1 * var(--s6)) calc(-1 * var(--s6))'
    },
    '.ts-dialog.ts-dialog-lg .ts-dialog-b .ts-dialog-f:not(.ts-dialog-sticky-foot)': {
      'margin-inline': 'calc(-1 * var(--s8))'
    }
  },
  notes: {
    '.ts-dialog max-height':
      'The panel stops at the viewport with a margin; only its body scrolls.',
    '.ts-dialog':
      'Dialog widths: 640px by default for forms, `ts-dialog-sm` (480px) for confirmations and one-field tasks, `ts-dialog-lg` (880px) for wizards, editors and previews. The viewport margin always wins.',
    ".ts-dialog[data-slot='dialog-content']":
      'A composed shadcn dialog panel drops its own padding and gap; header and body own spacing.',
    '.ts-dialog-sticky-foot':
      'Actions of a form that lives inside a dialog body: they stick to the bottom of the scrolling body, so the next or submit button stays in view however long the step is.',
    '.ts-dialog-b .ts-dialog-f:not(.ts-dialog-sticky-foot)':
      'A footer that belongs to a form sits inside the padded body, so it reaches out to the panel edges.'
  }
})
