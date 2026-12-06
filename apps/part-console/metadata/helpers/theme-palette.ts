/** Colours a theme preview paints with, read from a theme draft's token map. */
import { defineHelper } from '@migaia/part-host'

/** The four colours of a sample panel. */
export type IThemePalette = {
  readonly bg: string
  readonly text: string
  readonly surface: string
  readonly accent: string
}

/** Token names tried for each colour, first defined wins. Fixed size: four colours, two names each. */
const PALETTE_TOKENS: Readonly<Record<keyof IThemePalette, readonly string[]>> = {
  bg: ['--bg', '--background'],
  text: ['--text', '--foreground'],
  surface: ['--surface', '--card'],
  accent: ['--accent', '--primary']
}

/** Value of the first of `names` defined in `tokens`; empty when none is. */
function tokenOf(tokens: Readonly<Record<string, string>>, names: readonly string[]): string {
  for (const name of names) {
    /** Value of this token. */
    const value = tokens[name]
    if (value !== undefined && value !== '') return value
  }
  return ''
}

/** Palette of one theme; a colour the theme does not define is empty, so SVG paints nothing. */
export function themePalette(tokens: Readonly<Record<string, string>>): IThemePalette {
  return {
    bg: tokenOf(tokens, PALETTE_TOKENS.bg),
    text: tokenOf(tokens, PALETTE_TOKENS.text),
    surface: tokenOf(tokens, PALETTE_TOKENS.surface),
    accent: tokenOf(tokens, PALETTE_TOKENS.accent)
  }
}

export default defineHelper({})
