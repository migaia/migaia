import { defineStyle } from '@migaia/part-host'

export default defineStyle({
  title: {
    zh: '浅色取值',
    en: 'Light tokens'
  },
  description: {
    zh: '浅色主题的颜色值，以及组件使用的别名。',
    en: 'Normative light theme tokens + shadcn semantic aliases.'
  },
  order: 30,
  rules: {
    ":root, :root[data-theme='light'], [data-theme='light']": {
      '--bg': 'oklch(0.97 0.01 255)',
      '--bg-rail': 'oklch(0.945 0.014 255)',
      '--surface': 'oklch(0.995 0.004 255)',
      '--surface-2': 'oklch(0.955 0.012 255)',
      '--table-head': 'oklch(0.925 0.02 255)',
      '--line': 'oklch(0.9 0.015 258)',
      '--line-soft': 'oklch(0.93 0.012 258)',
      '--text': 'oklch(0.24 0.04 262)',
      '--text-2': 'oklch(0.45 0.035 262)',
      '--text-3': 'oklch(0.53 0.03 262)',
      '--accent': 'oklch(0.54 0.18 258)',
      '--accent-ink': 'oklch(0.99 0 0)',
      '--accent-soft': 'oklch(0.54 0.18 258 / 0.12)',
      '--accent-glow': '0 0 0 3px oklch(0.54 0.18 258 / 0.2)',
      '--indigo': 'oklch(0.5 0.12 275)',
      '--ok': 'oklch(0.55 0.11 155)',
      '--warn': 'oklch(0.62 0.12 70)',
      '--danger': 'oklch(0.55 0.16 25)',
      '--shadow-pop': '0 12px 32px oklch(0.3 0.02 262 / 0.12)',
      '--sh-rest': '0 1px 2px oklch(0.3 0.04 262 / 0.06), 0 4px 14px oklch(0.3 0.04 262 / 0.06)',
      '--sh-lift': '0 2px 6px oklch(0.3 0.04 262 / 0.08), 0 18px 44px oklch(0.3 0.04 262 / 0.14)',
      '--background': 'var(--bg)',
      '--foreground': 'var(--text)',
      '--card': 'var(--surface)',
      '--card-foreground': 'var(--text)',
      '--popover': 'var(--surface)',
      '--popover-foreground': 'var(--text)',
      '--btn-primary-bg': 'var(--accent)',
      '--btn-primary-bg-hover': 'color-mix(in oklch, var(--accent) 90%, black)',
      '--btn-primary-bg-active': 'color-mix(in oklch, var(--accent) 82%, black)',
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
      'color-scheme': 'light'
    }
  },
  notes: {
    ":root, :root[data-theme='light'], [data-theme='light'] --sh-rest":
      'Resting and lifted surfaces: soft tinted layers with blur, never a zero-blur outline.'
  }
})
