/** Code shown under the theme strategy choice of the new-project wizard. */
import {
  defineHelper,
  THEME_SAMPLE_PATH,
  themeSampleNodes,
  themeSampleSource
} from '@migaia/part-host'

/** Theme strategy of a form value; anything unknown is the form's default. */
export function themeModeOf(value: unknown): 'global-style' | 'style-hooks' | 'hybrid' {
  return value === 'global-style' || value === 'style-hooks' ? value : 'hybrid'
}

/** Heading of the lines that show the card on a page. */
const THEME_USAGE_NOTE = 'in a page'

/** The sample card the project gets in that strategy, then how a page places it. */
export function buildThemeExample(modeValue: unknown): string {
  const mode = themeModeOf(modeValue)
  /** One line per card, leaving out the ids and texts all strategies share. */
  const nodes = themeSampleNodes(mode).map((node) =>
    node.style === undefined
      ? `{ "part": "${node.part}" }`
      : `{ "part": "${node.part}", "style": ${styleLine(node.style)} }`
  )
  return `// ${THEME_SAMPLE_PATH}\n${themeSampleSource(mode).trim()}\n\n// ${THEME_USAGE_NOTE}\n${nodes.join('\n')}`
}

/** A style record on one line, as `{ "name": "value", … }`. */
function styleLine(style: Readonly<Record<string, string>>): string {
  return `{ ${Object.entries(style)
    .map(([name, value]) => `"${name}": "${value}"`)
    .join(', ')} }`
}

export default defineHelper({})
