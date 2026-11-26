import { defineTheme } from '@migaia/part-host'

/** Canonical Tianshu dark/light token theme unit for Acme Commerce. */
export default defineTheme({
  default: 'dark',
  system: true,
  tokens: {
    dark: {
      '--background': 'oklch(0.17 0.02 260)',
      '--foreground': 'oklch(0.96 0.006 250)',
      '--primary': 'oklch(0.83 0.12 85)',
      '--primary-foreground': 'oklch(0.17 0.02 260)',
      '--radius': '0.375rem'
    },
    light: {
      '--background': 'oklch(0.985 0.004 250)',
      '--foreground': 'oklch(0.19 0.02 260)',
      '--primary': 'oklch(0.54 0.13 85)',
      '--primary-foreground': 'oklch(0.985 0.004 250)',
      '--radius': '0.375rem'
    }
  }
})
