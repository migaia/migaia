/**
 * The theme preview paints each theme's sample panel from its tokens. A theme that only defines a
 * background and a text colour must still show readable sample text: an undefined surface or accent
 * must not paint black.
 */
import { describe, expect, it } from 'vitest'
import { themePalette } from '../metadata/helpers/theme-palette.ts'

describe('theme preview palette', () => {
  it('uses the background for a missing surface and the text colour for a missing accent', () => {
    expect(themePalette({ '--bg': 'white', '--text': 'black' })).toEqual({
      bg: 'white',
      text: 'black',
      surface: 'white',
      accent: 'black'
    })
  })

  it('keeps colours the theme defines', () => {
    expect(
      themePalette({ '--background': 'a', '--foreground': 'b', '--card': 'c', '--primary': 'd' })
    ).toEqual({ bg: 'a', text: 'b', surface: 'c', accent: 'd' })
  })
})
