/**
 * Sample card of a new project, written in the project's theme strategy so its author sees how
 * parts are styled there. The catalog service writes it; the new-project wizard shows it before.
 */
import type { ThemeStrategyMode } from './preset-manifest.ts'

/** Project path of the sample card part. */
export const THEME_SAMPLE_PATH = 'parts/theme-card/index.tsx'

/** Page node placing a sample card. */
export type IThemeSampleNode = {
  readonly id: string
  readonly part: 'theme-card'
  readonly props: { readonly text: { readonly $t: string } }
  readonly style?: Readonly<Record<string, string>>
}

/**
 * Where the card's two colors come from: the design tokens, the hooks a page sets, or the hooks
 * with the tokens as defaults.
 */
const CARD_COLORS: Readonly<
  Record<ThemeStrategyMode, { readonly background: string; readonly color: string }>
> = {
  'global-style': { background: 'var(--surface)', color: 'var(--text)' },
  'style-hooks': { background: 'var(--card-bg)', color: 'var(--card-ink)' },
  hybrid: {
    background: 'var(--card-bg, var(--surface))',
    color: 'var(--card-ink, var(--text))'
  }
}

/** Source of the sample card part in `mode`. */
export function themeSampleSource(mode: ThemeStrategyMode): string {
  const { background, color } = CARD_COLORS[mode]
  return [
    "import { definePart, type IRootProps } from '@migaia/part-host'",
    '',
    'export default definePart({',
    "  component: 'ThemeCard',",
    "  escape: { reason: 'shows how this project styles its parts', kind: 'primitive' },",
    mode === 'global-style'
      ? "  props: { text: 'string' }"
      : "  props: { text: 'string' },\n  styleHooks: { 'card-bg': 'token', 'card-ink': 'token' }",
    '})',
    '',
    'export function ThemeCard(props: { readonly text?: string } & IRootProps) {',
    '  /** Card colors; the page may add its own style. */',
    `  const style = { background: '${background}', color: '${color}', ...props.style }`,
    '  return (',
    "    <section {...props.attrs} style={style} className={`rounded-xl p-4 ${props.className ?? ''}`}>",
    '      {props.text}',
    '    </section>',
    '  )',
    '}',
    ''
  ].join('\n')
}

/** Page nodes showing the sample card in `mode`; with hooks, a second card sets its own colors. */
export function themeSampleNodes(mode: ThemeStrategyMode): readonly IThemeSampleNode[] {
  /** Card without colors of its own. */
  const card = {
    id: 'theme-card-1',
    part: 'theme-card',
    props: { text: { $t: 'app.title' } }
  } as const
  if (mode === 'global-style') return [card]
  return [
    // Without a default in the part, every card needs its colors from the page.
    mode === 'hybrid'
      ? card
      : { ...card, style: { 'card-bg': 'var(--surface)', 'card-ink': 'var(--text)' } },
    {
      ...card,
      id: 'theme-card-2',
      style: { 'card-bg': 'var(--accent)', 'card-ink': 'var(--accent-ink)' }
    }
  ]
}
