import { defineStyle } from '@migaia/part-host'

export default defineStyle({
  title: {
    zh: '分步向导',
    en: 'Wizard'
  },
  description: {
    zh: '新建向导页：宽屏时步骤列表在表单旁边，窄屏时移到表单上方。',
    en: 'Creation wizard page: the step list stays beside the form on wide screens and moves above it on narrow ones.'
  },
  order: 300,
  rules: {
    '.ts-wizard-page': {
      width: '100%',
      'max-width': '1040px'
    },
    '.ts-wizard': {
      display: 'flex',
      'flex-direction': 'row',
      'align-items': 'flex-start',
      gap: 'var(--s8)'
    },
    '.ts-wizard-steps': {
      position: 'sticky',
      top: 'calc(var(--topbar-h, var(--header-h)) + var(--s6))',
      flex: '0 0 200px',
      'padding-top': 'var(--s4)'
    },
    '.ts-wizard-main': {
      flex: '1 1 0',
      'min-width': '0',
      padding: 'var(--s8)'
    },
    '.ts-wizard-main .ts-form': {
      'max-width': 'none'
    },
    ".ts-wizard-main [role='tabpanel'], .ts-wizard-main [data-slot='stepper-panel']": {
      gap: 'var(--s5)'
    },
    '.ts-wizard-foot': {
      position: 'sticky',
      bottom: '0',
      'z-index': '1',
      margin: 'var(--s2) calc(-1 * var(--s8)) calc(-1 * var(--s8))',
      padding: 'var(--s4) var(--s8)',
      'border-radius': '0 0 var(--r-panel) var(--r-panel)',
      background: 'var(--surface)',
      'box-shadow': '0 -1px 0 var(--line-soft)'
    },
    '.ts-wizard-foot .ts-btn-ghost': {
      'margin-inline-start': 'calc(-1 * var(--s4))'
    },
    '@media (max-width: 900px)': {
      '.ts-wizard': {
        'flex-direction': 'column',
        'align-items': 'stretch'
      },
      '.ts-wizard-steps': {
        position: 'static',
        flex: 'none',
        'padding-top': '0'
      },
      '.ts-wizard-main': {
        flex: 'none',
        padding: 'var(--s5)'
      },
      '.ts-wizard-foot': {
        margin: 'var(--s2) calc(-1 * var(--s5)) calc(-1 * var(--s5))',
        padding: 'var(--s4) var(--s5)'
      }
    },
    '.ts-form-foot': {
      display: 'flex',
      'justify-content': 'flex-end',
      gap: 'var(--s2)',
      'padding-top': 'var(--s4)',
      'border-top': '1px solid var(--line-soft)'
    }
  },
  notes: {
    '.ts-wizard-foot':
      'Actions of a wizard stay in view at the bottom of the panel however long the step is.',
    '.ts-wizard-foot .ts-btn-ghost':
      'The borderless back or cancel button starts at the text edge of the form above it.'
  }
})
