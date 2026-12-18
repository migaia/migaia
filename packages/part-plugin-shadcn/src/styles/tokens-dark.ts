import { defineStyle } from '@migaia/part-host'

export default defineStyle({
  title: {
    zh: '深色取值',
    en: 'Dark tokens'
  },
  description: {
    zh: '深色主题的颜色值，以及组件使用的别名。',
    en: 'Normative dark theme tokens + shadcn semantic aliases.'
  },
  order: 40,
  rules: {
    ".dark, :root[data-theme='dark'], [data-theme='dark']": {
      '--bg': 'oklch(0.17 0.03 265)',
      '--bg-rail': 'oklch(0.19 0.032 265)',
      '--surface': 'oklch(0.215 0.035 265)',
      '--surface-2': 'oklch(0.245 0.036 265)',
      '--table-head': 'oklch(0.29 0.045 265)',
      '--line': 'oklch(0.31 0.035 262)',
      '--line-soft': 'oklch(0.265 0.033 262)',
      '--text': 'oklch(0.95 0.01 255)',
      '--text-2': 'oklch(0.78 0.025 258)',
      '--text-3': 'oklch(0.66 0.03 258)',
      '--accent': 'oklch(0.72 0.14 250)',
      '--accent-ink': 'oklch(0.18 0.03 265)',
      '--accent-soft': 'oklch(0.72 0.14 250 / 0.14)',
      '--accent-glow':
        '0 0 0 3px oklch(0.72 0.14 250 / 0.18), 0 0 12px oklch(0.72 0.14 250 / 0.35)',
      '--indigo': 'oklch(0.72 0.09 275)',
      '--ok': 'oklch(0.74 0.09 155)',
      '--warn': 'oklch(0.8 0.1 75)',
      '--danger': 'oklch(0.68 0.13 25)',
      '--shadow-pop': '0 12px 32px oklch(0.08 0.02 262 / 0.5)',
      '--sh-rest': '0 1px 2px oklch(0.05 0.02 265 / 0.35), 0 6px 18px oklch(0.05 0.02 265 / 0.25)',
      '--sh-lift': '0 4px 10px oklch(0.05 0.02 265 / 0.4), 0 22px 52px oklch(0.05 0.02 265 / 0.45)',
      '--background': 'var(--bg)',
      '--foreground': 'var(--text)',
      '--card': 'var(--surface)',
      '--card-foreground': 'var(--text)',
      '--popover': 'var(--surface)',
      '--popover-foreground': 'var(--text)',
      '--btn-primary-bg': 'var(--accent)',
      '--btn-primary-bg-hover': 'color-mix(in oklch, var(--accent) 90%, white)',
      '--btn-primary-bg-active': 'color-mix(in oklch, var(--accent) 84%, black)',
      '--btn-primary-fg': 'var(--accent-ink)',
      '--primary': 'var(--btn-primary-bg)',
      '--primary-foreground': 'var(--btn-primary-fg)',
      '--secondary': 'var(--surface-2)',
      '--secondary-foreground': 'var(--text)',
      '--muted': 'var(--surface-2)',
      '--muted-foreground': 'var(--text-2)',
      '--accent-foreground': 'var(--text)',
      '--destructive': 'var(--danger)',
      '--destructive-foreground': 'var(--accent-ink)',
      '--success': 'var(--ok)',
      '--warning': 'var(--warn)',
      '--border': 'var(--line)',
      '--input': 'var(--line)',
      '--ring': 'var(--accent)',
      '--sidebar': 'var(--bg-rail)',
      '--sidebar-foreground': 'var(--text)',
      '--sidebar-border': 'var(--line-soft)',
      '--sidebar-accent': 'var(--surface)',
      '--sidebar-accent-foreground': 'var(--text)',
      'color-scheme': 'dark'
    }
  },
  notes: {
    ".dark, :root[data-theme='dark'], [data-theme='dark'] --sh-rest":
      'Resting and lifted surfaces on the night base: darker, wider layers.'
  }
})
