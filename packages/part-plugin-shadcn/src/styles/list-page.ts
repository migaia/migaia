import { defineStyle } from '@migaia/part-host'

export default defineStyle({
  title: {
    zh: '列表页',
    en: 'List page'
  },
  description: {
    zh: '列表页的间距：页头到标签 24px，标签到工具栏 24px，工具栏到内容 16px，控件高 36px。',
    en: 'List page: page-head -> tabs 24px, tabs -> toolbar 24px, toolbar -> content 16px, 36px controls.'
  },
  order: 250,
  rules: {
    '.ts-list-page': {
      display: 'grid',
      gap: 'var(--s6)'
    },
    '.ts-list-body': {
      display: 'grid',
      gap: 'var(--s4)'
    },
    '.ts-toolbar': {
      display: 'flex',
      'align-items': 'center',
      gap: 'var(--s3)',
      'flex-wrap': 'wrap'
    },
    '.ts-toolbar .ts-input': {
      height: '36px',
      width: '260px'
    },
    '.ts-toolbar .ts-seg-ctl': {
      height: '36px',
      'align-items': 'center'
    },
    '.ts-toolbar .ts-seg-ctl button': {
      height: '30px',
      'font-size': '13px'
    },
    '.ts-filters': {
      display: 'inline-flex',
      gap: 'var(--s1)',
      padding: '3px',
      border: '1px solid var(--line-soft)',
      'border-radius': 'var(--r-ctl)',
      background: 'var(--surface)'
    },
    '.ts-filters button': {
      border: '0',
      background: 'transparent',
      height: '28px',
      padding: '0 var(--s3)',
      'border-radius': '4px',
      color: 'var(--text-2)',
      'font-size': '13px',
      cursor: 'pointer'
    },
    '.ts-filters button:hover': {
      color: 'var(--text)'
    },
    '.ts-filters button.ts-on': {
      background: 'var(--surface-2)',
      color: 'var(--text)'
    }
  }
})
