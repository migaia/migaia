/**
 * Theme tokens: the shadcn CSS variable names the stylesheet reads, with the neutral base colour
 * values of the light and dark themes (oklch). The stylesheet writes these values only in the token
 * blocks and as the light fallback of each `var()`; part rules never spell a colour themselves.
 */
export const ShadcnToken = {
  background: { light: 'oklch(1 0 0)', dark: 'oklch(0.145 0 0)' },
  foreground: { light: 'oklch(0.145 0 0)', dark: 'oklch(0.985 0 0)' },
  card: { light: 'oklch(1 0 0)', dark: 'oklch(0.205 0 0)' },
  'card-foreground': { light: 'oklch(0.145 0 0)', dark: 'oklch(0.985 0 0)' },
  popover: { light: 'oklch(1 0 0)', dark: 'oklch(0.205 0 0)' },
  'popover-foreground': { light: 'oklch(0.145 0 0)', dark: 'oklch(0.985 0 0)' },
  primary: { light: 'oklch(0.205 0 0)', dark: 'oklch(0.922 0 0)' },
  'primary-foreground': { light: 'oklch(0.985 0 0)', dark: 'oklch(0.205 0 0)' },
  secondary: { light: 'oklch(0.97 0 0)', dark: 'oklch(0.269 0 0)' },
  'secondary-foreground': { light: 'oklch(0.205 0 0)', dark: 'oklch(0.985 0 0)' },
  muted: { light: 'oklch(0.97 0 0)', dark: 'oklch(0.269 0 0)' },
  'muted-foreground': { light: 'oklch(0.556 0 0)', dark: 'oklch(0.708 0 0)' },
  accent: { light: 'oklch(0.97 0 0)', dark: 'oklch(0.269 0 0)' },
  'accent-foreground': { light: 'oklch(0.205 0 0)', dark: 'oklch(0.985 0 0)' },
  destructive: { light: 'oklch(0.577 0.245 27.325)', dark: 'oklch(0.704 0.191 22.216)' },
  border: { light: 'oklch(0.922 0 0)', dark: 'oklch(1 0 0 / 10%)' },
  input: { light: 'oklch(0.922 0 0)', dark: 'oklch(1 0 0 / 15%)' },
  ring: { light: 'oklch(0.708 0 0)', dark: 'oklch(0.556 0 0)' },
  radius: { light: '0.625rem', dark: '0.625rem' },
  'chart-1': { light: 'oklch(0.646 0.222 41.116)', dark: 'oklch(0.488 0.243 264.376)' },
  'chart-2': { light: 'oklch(0.6 0.118 184.704)', dark: 'oklch(0.696 0.17 162.48)' },
  'chart-3': { light: 'oklch(0.398 0.07 227.392)', dark: 'oklch(0.769 0.188 70.08)' },
  'chart-4': { light: 'oklch(0.828 0.189 84.429)', dark: 'oklch(0.627 0.265 303.9)' },
  'chart-5': { light: 'oklch(0.769 0.188 70.08)', dark: 'oklch(0.645 0.246 16.439)' },
  sidebar: { light: 'oklch(0.985 0 0)', dark: 'oklch(0.205 0 0)' },
  'sidebar-foreground': { light: 'oklch(0.145 0 0)', dark: 'oklch(0.985 0 0)' },
  'sidebar-primary': { light: 'oklch(0.205 0 0)', dark: 'oklch(0.488 0.243 264.376)' },
  'sidebar-primary-foreground': { light: 'oklch(0.985 0 0)', dark: 'oklch(0.985 0 0)' },
  'sidebar-accent': { light: 'oklch(0.97 0 0)', dark: 'oklch(0.269 0 0)' },
  'sidebar-accent-foreground': { light: 'oklch(0.205 0 0)', dark: 'oklch(0.985 0 0)' },
  'sidebar-border': { light: 'oklch(0.922 0 0)', dark: 'oklch(1 0 0 / 10%)' },
  'sidebar-ring': { light: 'oklch(0.708 0 0)', dark: 'oklch(0.556 0 0)' }
} as const

/** One token name (the CSS variable without the leading `--`). */
export type ShadcnToken = keyof typeof ShadcnToken

/**
 * Part-plugin-chart theme variables and the token expression each one takes. part-plugin-chart
 * reads these from the root element; the stylesheet defines them from the shadcn tokens. Fixed size
 * six.
 */
export const CHART_TOKEN_MAP = {
  'chart-palette': 'var(--chart-1), var(--chart-2), var(--chart-3), var(--chart-4), var(--chart-5)',
  'chart-primary': 'var(--chart-1)',
  'chart-text': 'var(--foreground)',
  'chart-muted': 'var(--muted-foreground)',
  'chart-background': 'var(--card)',
  'chart-grid': 'var(--border)'
} as const
