import { defineStyle } from '@migaia/part-host'

export default defineStyle({
  title: {
    zh: '字段错误',
    en: 'Field error'
  },
  description: {
    zh: '输入框的错误状态：红色边框，错误文字紧跟在输入框下方。',
    en: 'Inline field validation state (red border + red error text directly under the input).'
  },
  order: 350,
  rules: {
    '.ts-field-error': {
      'font-size': '12px',
      color: 'var(--danger)',
      'line-height': '1.4'
    },
    ".ts-field[data-invalid='true'] .ts-input, .ts-input[aria-invalid='true']": {
      'border-color': 'var(--danger)'
    },
    ".ts-field[data-invalid='true'] .ts-input:focus, .ts-input[aria-invalid='true']:focus": {
      'border-color': 'var(--danger)',
      'box-shadow': '0 0 0 3px color-mix(in oklch, var(--danger) 22%, transparent)'
    }
  }
})
