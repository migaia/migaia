/**
 * Live preview of a theme draft (`console-theme-preview`): one sample panel per theme, painted with
 * that theme's own token values, so a token edit shows as colour, not as text.
 */
import { definePart } from '@migaia/part-host'

/** One theme to preview and its token map. */
export type IThemePreviewEntry = {
  readonly name: string
  readonly tokens: Readonly<Record<string, string>>
}

/** Props accepted by `ConsoleThemePreview`; `sample` is the translated sample text. */
export type IThemePreviewProps = {
  readonly themes?: readonly IThemePreviewEntry[]
  readonly sample?: string
  readonly className?: string
}

export default definePart({
  component: 'ConsoleThemePreview',
  escape: {
    reason: 'paints sample panels with token values that only exist in the draft being edited',
    kind: 'native-render'
  },
  props: { themes: 'array', sample: 'string' }
})

/** Token value of `entry`, trying `names` in order; empty when the theme defines none of them. */
function tokenOf(entry: IThemePreviewEntry, names: readonly string[]): string {
  for (const name of names) {
    /** Value of this token. */
    const value = entry.tokens[name]
    if (value !== undefined && value !== '') return value
  }
  return ''
}

/** Panel style: the theme's background and text colours. */
function panelStyle(entry: IThemePreviewEntry) {
  return {
    background: tokenOf(entry, ['--bg', '--background']),
    color: tokenOf(entry, ['--text', '--foreground']),
    border: '1px solid var(--line-soft)',
    borderRadius: 8,
    padding: 12
  }
}

/** One sample panel per theme: background, a surface card with sample text and an accent bar. */
export function ConsoleThemePreview(p: IThemePreviewProps) {
  return (
    <div className={p.className} style={{ display: 'grid', gap: 8, gridAutoFlow: 'column' }}>
      {(p.themes ?? []).map((entry) => (
        <div key={entry.name} data-theme-preview={entry.name} style={panelStyle(entry)}>
          <div style={{ fontSize: 12, opacity: 0.8 }}>{entry.name}</div>
          <div style={{ background: tokenOf(entry, ['--surface', '--card']), padding: 8 }}>
            {p.sample}
          </div>
          <div style={{ background: tokenOf(entry, ['--accent', '--primary']), height: 6 }} />
        </div>
      ))}
    </div>
  )
}
