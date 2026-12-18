import { defineStyle } from '@migaia/part-host'

export default defineStyle({
  title: {
    zh: '登录布局',
    en: 'Sign-in layout'
  },
  description: {
    zh: '登录页：左右分栏，正好占满一屏，页面不滚动。',
    en: 'Split sign-in layout: exact single-viewport fit with zero page scroll.'
  },
  order: 200,
  rules: {
    '.ts-auth': {
      display: 'grid',
      'grid-template-columns': '1.1fr 1fr',
      height: ['100vh', '100dvh'],
      overflow: 'hidden'
    },
    '.ts-auth-art': {
      position: 'relative',
      'border-right': '1px solid var(--line-soft)',
      background: 'var(--bg-rail)',
      overflow: 'hidden'
    },
    '.ts-auth-art .ts-brand-lg': {
      position: 'absolute',
      left: 'var(--s12)',
      top: 'var(--s10)',
      display: 'flex',
      'align-items': 'center',
      gap: 'var(--s3)',
      'font-weight': '600',
      'font-size': '16px',
      'z-index': '1'
    },
    '.ts-auth-form': {
      display: 'grid',
      'place-items': 'center',
      padding: 'var(--s10)'
    },
    '.ts-auth-card': {
      width: '100%',
      'max-width': '380px',
      display: 'grid',
      gap: 'var(--s6)'
    },
    '.ts-auth-card h1': {
      margin: '0',
      'font-size': '24px',
      'font-weight': '600'
    },
    '.ts-auth-card .ts-sub': {
      margin: 'var(--s2) 0 0',
      color: 'var(--text-2)'
    }
  }
})
