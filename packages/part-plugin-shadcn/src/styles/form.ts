import { defineStyle } from '@migaia/part-host'

export default defineStyle({
  title: {
    zh: '表单',
    en: 'Form'
  },
  order: 290,
  rules: {
    '.ts-form': {
      display: 'grid',
      gap: 'var(--s5)',
      'max-width': '520px'
    },
    '.ts-field-label': {
      color: 'var(--text-2)'
    },
    '.ts-dialog .ts-form': {
      'max-width': 'none'
    },
    ".ts-dialog [data-slot='select-trigger'][data-size='default']": {
      width: '100%'
    },
    '.ts-form .ts-btn': {
      'justify-self': 'start'
    },
    '.ts-dialog .ts-form .ts-btn-primary': {
      'justify-self': 'end'
    },
    '.ts-disclosure-btn': {
      'justify-self': 'start',
      'padding-inline': '0',
      border: '0',
      background: 'transparent',
      color: 'var(--accent)'
    },
    '.ts-disclosure-btn::before': {
      content: "''",
      width: '6px',
      height: '6px',
      'margin-inline': '2px 4px',
      'border-right': '1.5px solid currentColor',
      'border-bottom': '1.5px solid currentColor',
      transform: 'rotate(-45deg)'
    },
    '.ts-disclosure-btn:hover': {
      background: 'transparent',
      'text-decoration': 'underline'
    },
    '.ts-help': {
      'font-size': '12px',
      color: 'var(--text-3)'
    },
    '.auth-veil-form': {
      display: 'grid',
      gap: 'var(--s4)'
    }
  },
  notes: {
    '.ts-field-label':
      'Group labels use the field label color; outside the layers so it wins over the text color utility.',
    '.ts-dialog .ts-form':
      'Inside a dialog the panel width already bounds the form, so it fills the panel.',
    ".ts-dialog [data-slot='select-trigger'][data-size='default']":
      'A select in a dialog is a form field, so it spans the field column like the inputs.',
    '.ts-form .ts-btn':
      'A button in a form is as wide as its label; the grid would stretch it across the column.',
    '.ts-dialog .ts-form .ts-btn-primary':
      'A dialog form ends with its submit action on the right, like the dialog footer.',
    '.ts-disclosure-btn':
      'Disclosure link that reveals optional fields: accent text led by a right chevron.',
    '.auth-veil-form': 'Sign-in forms space their fields through the grid, like every other form.'
  }
})
