import { defineStyle } from '@migaia/part-host'

export default defineStyle({
  title: {
    zh: '紧凑选项',
    en: 'Compact choice'
  },
  description:
    'Compact radio choices: a short value picked from a few options (theme, role, access, channel). Plain radio rows with a dot and a label, no shared track and no filled pill, so they never read as a tab row.',
  order: 420,
  rules: {
    '@layer components': {
      '.ts-field-label': {
        'font-size': '13px',
        'font-weight': '500',
        'line-height': '1.5'
      },
      '.ts-form-section': {
        'padding-top': 'var(--s5)',
        'border-top': '1px solid var(--line-soft)'
      },
      '.ts-form-section-title': {
        'font-size': '14px',
        'font-weight': '600',
        color: 'var(--text)'
      },
      '.ts-choices-compact .ts-choice': {
        flex: 'none',
        'min-width': '0',
        'max-width': 'none',
        padding: '6px var(--s2) 6px 32px',
        'border-radius': 'var(--r-ctl)',
        background: 'transparent',
        'box-shadow': 'none',
        'font-size': '13px'
      },
      '.ts-choices-compact .ts-choice::before': {
        left: 'var(--s2)',
        top: '50%',
        'margin-top': '-8px'
      },
      ".ts-choices-compact .ts-choice[data-state='checked']": {
        background: 'transparent',
        outline: 'none'
      },
      '.ts-choices-compact .ts-choice > :first-child': {
        'font-weight': '500'
      },
      '.ts-choices-compact .ts-choice:focus-visible': {
        'box-shadow': 'var(--accent-glow)'
      }
    }
  },
  notes: {
    '.ts-field-label': 'Visible name of a choice group; matches the form label so fields line up.',
    '.ts-form-section':
      'Group of related choices inside a form: a quiet rule above it and its own title.'
  }
})
