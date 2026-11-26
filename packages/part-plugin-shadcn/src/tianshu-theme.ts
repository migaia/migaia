import { defineTheme, type IThemeConfig } from '@migaia/part-host'

/** Normative base spacing, radius, typography, motion, and layout dimension tokens. */
export const TIANSHU_BASE_TOKENS: Readonly<Record<string, string>> = {
  '--s1': '4px',
  '--s2': '8px',
  '--s3': '12px',
  '--s4': '16px',
  '--s5': '20px',
  '--s6': '24px',
  '--s8': '32px',
  '--s10': '40px',
  '--s12': '48px',
  '--s16': '64px',
  '--r-ctl': '6px',
  '--r-panel': '10px',
  '--r-pill': '999px',
  '--font': 'ui-sans-serif, system-ui, -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif',
  '--mono': 'ui-monospace, "SF Mono", Menlo, monospace',
  '--ease-out': 'cubic-bezier(.2,.7,.2,1)',
  '--t-fast': '120ms',
  '--t-med': '180ms',
  '--rail-w': '248px',
  '--header-h': '56px'
}

/** Normative dark-mode colour, hairline, glow, and popover shadow tokens. */
export const TIANSHU_DARK_TOKENS: Readonly<Record<string, string>> = {
  ...TIANSHU_BASE_TOKENS,
  '--bg': 'oklch(0.165 0.018 262)',
  '--bg-rail': 'oklch(0.185 0.02 262)',
  '--surface': 'oklch(0.205 0.02 262)',
  '--surface-2': 'oklch(0.235 0.022 262)',
  '--line': 'oklch(0.30 0.02 262)',
  '--line-soft': 'oklch(0.26 0.018 262)',
  '--text': 'oklch(0.95 0.008 85)',
  '--text-2': 'oklch(0.76 0.012 262)',
  '--text-3': 'oklch(0.60 0.014 262)',
  '--accent': 'oklch(0.83 0.12 85)',
  '--accent-ink': 'oklch(0.22 0.03 85)',
  '--accent-soft': 'oklch(0.83 0.12 85 / 0.14)',
  '--accent-glow': '0 0 0 3px oklch(0.83 0.12 85 / 0.18), 0 0 12px oklch(0.83 0.12 85 / 0.35)',
  '--indigo': 'oklch(0.72 0.09 275)',
  '--ok': 'oklch(0.74 0.09 155)',
  '--warn': 'oklch(0.80 0.10 75)',
  '--danger': 'oklch(0.68 0.13 25)',
  '--shadow-pop': '0 12px 32px oklch(0.08 0.02 262 / 0.5)'
}

/** Normative light-mode colour, hairline, glow, and popover shadow tokens. */
export const TIANSHU_LIGHT_TOKENS: Readonly<Record<string, string>> = {
  ...TIANSHU_BASE_TOKENS,
  '--bg': 'oklch(0.985 0.004 250)',
  '--bg-rail': 'oklch(0.965 0.006 250)',
  '--surface': 'oklch(1 0 0)',
  '--surface-2': 'oklch(0.97 0.005 250)',
  '--line': 'oklch(0.88 0.01 255)',
  '--line-soft': 'oklch(0.92 0.008 255)',
  '--text': 'oklch(0.20 0.02 262)',
  '--text-2': 'oklch(0.42 0.02 262)',
  '--text-3': 'oklch(0.56 0.018 262)',
  '--accent': 'oklch(0.66 0.13 75)',
  '--accent-ink': 'oklch(0.99 0.01 85)',
  '--accent-soft': 'oklch(0.66 0.13 75 / 0.12)',
  '--accent-glow': '0 0 0 3px oklch(0.66 0.13 75 / 0.20)',
  '--indigo': 'oklch(0.50 0.12 275)',
  '--ok': 'oklch(0.55 0.11 155)',
  '--warn': 'oklch(0.62 0.12 70)',
  '--danger': 'oklch(0.55 0.16 25)',
  '--shadow-pop': '0 12px 32px oklch(0.3 0.02 262 / 0.12)'
}

/** Canonical `defineTheme` export consumable by console, editor, and generated projects. */
export const TIANSHU_THEME: IThemeConfig = defineTheme({
  default: 'dark',
  system: true,
  tokens: {
    dark: TIANSHU_DARK_TOKENS,
    light: TIANSHU_LIGHT_TOKENS
  }
})
