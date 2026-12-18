/** Code shown under the theme strategy choice of the new-project wizard. */
import { defineHelper, deriveThemeCssEntries } from '@migaia/part-host'

/** A part that declares a hook, and a page that sets it on one instance. */
const HOOK_FILES = `// parts/card/index.tsx
definePart({ component: 'Card', styleHooks: { 'card-bg': 'token' } })

// pages/home.json
{ "part": "card", "style": { "card-bg": "var(--accent)" } }`

/** Where a card's background comes from: the token, the hook, or the hook with the token as default. */
const CARD_BACKGROUND = {
  'global-style': 'var(--surface)',
  'style-hooks': 'var(--card-bg)',
  hybrid: 'var(--card-bg, var(--surface))'
} as const

/** Theme strategy of a form value; anything unknown is the form's default. */
export function themeModeOf(value: unknown): 'global-style' | 'style-hooks' | 'hybrid' {
  return value === 'global-style' || value === 'style-hooks' ? value : 'hybrid'
}

/** Entry stylesheet as the service writes it, followed by how a card is styled in that mode. */
export function buildThemeExample(modeValue: unknown, entryValue: unknown): string {
  const mode = themeModeOf(modeValue)
  const entryCss = entryValue === 'main.css' ? 'main.css' : 'root.css'
  /** Stylesheets by file name. */
  const files = deriveThemeCssEntries({
    strategy: { mode, entryCss, tokenCss: 'token.css', importTokensInEntry: true },
    tokens: {}
  })
  return [
    `/* themes/${entryCss} */\n${String(files[entryCss]).trimEnd()}`,
    `/* parts/card/card.css */\n.card {\n  background: ${CARD_BACKGROUND[mode]};\n  color: var(--text);\n}`,
    ...(mode === 'global-style' ? [] : [HOOK_FILES])
  ].join('\n\n')
}

export default defineHelper({})
