import { defineStyle } from '@migaia/part-host'

export default defineStyle({
  title: {
    zh: '样式工具接入',
    en: 'Tailwind wiring'
  },
  order: 10,
  imports: ['tailwindcss', 'tw-animate-css'],
  sources: ['./ui', './parts', './tianshu'],
  variants: {
    dark: '&:is(.dark *, [data-theme="dark"] *)',
    'data-checked': '&:where([data-checked], [data-state="checked"])',
    'data-unchecked': '&:where([data-unchecked], [data-state="unchecked"])',
    'data-active': '&:where([data-active], [data-state="active"])',
    'data-open': '&:where([data-open], [data-state="open"])',
    'data-closed': '&:where([data-closed], [data-state="closed"])',
    'data-horizontal': '&:where([data-horizontal], [data-orientation="horizontal"])',
    'data-vertical': '&:where([data-vertical], [data-orientation="vertical"])'
  },
  rules: {
    '@theme inline': {
      '--color-background': 'var(--background)',
      '--color-foreground': 'var(--foreground)',
      '--color-card': 'var(--card)',
      '--color-card-foreground': 'var(--card-foreground)',
      '--color-popover': 'var(--popover)',
      '--color-popover-foreground': 'var(--popover-foreground)',
      '--color-primary': 'var(--primary)',
      '--color-primary-foreground': 'var(--primary-foreground)',
      '--color-secondary': 'var(--secondary)',
      '--color-secondary-foreground': 'var(--secondary-foreground)',
      '--color-muted': 'var(--muted)',
      '--color-muted-foreground': 'var(--muted-foreground)',
      '--color-accent': 'var(--accent-soft)',
      '--color-accent-foreground': 'var(--foreground)',
      '--color-destructive': 'var(--destructive)',
      '--color-destructive-foreground': 'var(--destructive-foreground)',
      '--color-success': 'var(--success)',
      '--color-warning': 'var(--warning)',
      '--color-border': 'var(--border)',
      '--color-input': 'var(--input)',
      '--color-ring': 'var(--ring)',
      '--color-sidebar': 'var(--sidebar)',
      '--color-sidebar-foreground': 'var(--sidebar-foreground)',
      '--color-sidebar-border': 'var(--sidebar-border)',
      '--color-sidebar-accent': 'var(--sidebar-accent)',
      '--color-sidebar-accent-foreground': 'var(--sidebar-accent-foreground)',
      '--radius-sm': 'calc(var(--radius) - 2px)',
      '--radius-md': 'var(--radius)',
      '--radius-lg': 'var(--radius-panel)',
      '--radius-xl': 'calc(var(--radius-panel) + 2px)',
      '--font-sans': 'var(--font)',
      '--font-mono': 'var(--mono)'
    }
  }
})
