/**
 * Structured editing of a governance asset changes one text value of its `defineXXX({ ... })`
 * config in place: the rest of the source stays byte for byte, so comments and layout survive and
 * the source tab shows exactly what the table edit did.
 */
import { describe, expect, it } from 'vitest'
import { extractDefineMetadataWithOxc, setDefineConfigText } from '../src/index.ts'

/** Theme source with quoted token keys and a comment that must survive. */
const THEME = `import { defineTheme } from '@migaia/part-host'

// Brand colours.
export default defineTheme({
  default: 'dark',
  system: true,
  tokens: {
    dark: { '--bg': 'oklch(0.20 0.02 262)', '--text': 'oklch(0.98 0.005 85)' },
    light: { '--bg': 'oklch(0.985 0.004 250)' }
  }
})
`

/** Messages source with identifier keys. */
const MESSAGES = `import { defineMessages } from '@migaia/part-host'

export default defineMessages({
  defaultLocale: 'zh',
  locales: {
    zh: { title: '示例标题' },
    en: { title: "Sample title" }
  }
})
`

describe('setDefineConfigText', () => {
  it('replaces one token value and leaves every other byte alone', () => {
    /** Edited theme. */
    const next = setDefineConfigText(THEME, ['tokens', 'dark', '--bg'], '#101010')
    expect(next).toBe(THEME.replace(`'--bg': 'oklch(0.20 0.02 262)'`, `'--bg': '#101010'`))
    /** Metadata the service reads back. */
    const meta = extractDefineMetadataWithOxc(next)
    expect(meta.valid && meta.metadata.tokens).toMatchObject({
      dark: { '--bg': '#101010' },
      light: { '--bg': 'oklch(0.985 0.004 250)' }
    })
  })

  it('edits a message under identifier keys, whatever quote the old value used', () => {
    /** Edited messages. */
    const next = setDefineConfigText(MESSAGES, ['locales', 'en', 'title'], "Shop's title\nline 2")
    /** Metadata read back. */
    const meta = extractDefineMetadataWithOxc(next)
    expect(meta.valid && meta.metadata.locales).toEqual({
      zh: { title: '示例标题' },
      en: { title: "Shop's title\nline 2" }
    })
    expect(next.split('\n')[5]).toBe(`    zh: { title: '示例标题' },`)
  })

  it('adds a missing last key to the object that holds the row', () => {
    /** Light theme without `--text` gains it after its last token. */
    const next = setDefineConfigText(THEME, ['tokens', 'light', '--text'], '#111')
    expect(next).toBe(
      THEME.replace(
        `light: { '--bg': 'oklch(0.985 0.004 250)' }`,
        `light: { '--bg': 'oklch(0.985 0.004 250)', '--text': '#111' }`
      )
    )
    /** An empty locale gains its first key, unquoted when it is an identifier. */
    const empty = MESSAGES.replace("zh: { title: '示例标题' }", 'zh: {}')
    expect(setDefineConfigText(empty, ['locales', 'zh', 'title'], '标题')).toBe(
      MESSAGES.replace("zh: { title: '示例标题' }", "zh: { title: '标题' }")
    )
  })

  it('refuses a path that does not exist or does not end at a text', () => {
    expect(() => setDefineConfigText(THEME, ['tokens', 'dim', '--bg'], 'x')).toThrow(
      expect.objectContaining({ code: 'EDIT_TARGET_NOT_FOUND' })
    )
    expect(() => setDefineConfigText(THEME, ['system'], 'x')).toThrow(
      expect.objectContaining({ code: 'EDIT_INVALID_COMMAND' })
    )
    expect(() => setDefineConfigText('export const x = 1', ['a'], 'x')).toThrow(
      expect.objectContaining({ code: 'INVALID_DEFAULT_EXPORT' })
    )
  })
})
