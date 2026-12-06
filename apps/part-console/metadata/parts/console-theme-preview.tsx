/**
 * Live preview of a theme draft (`console-theme-preview`): one sample panel per theme, painted with
 * that theme's own token values, so a token edit shows as colour, not as text.
 */
import { definePart } from '@migaia/part-host'
import { themePalette } from '../helpers/theme-palette.ts'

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

/** One sample panel per theme: background, a surface card with sample text and an accent bar. */
export function ConsoleThemePreview(p: IThemePreviewProps) {
  return (
    <div className={`grid auto-cols-fr grid-flow-col gap-2 ${p.className ?? ''}`}>
      {(p.themes ?? [])
        .map((entry) => ({ entry, c: themePalette(entry.tokens) }))
        .map(({ entry, c }) => (
          <svg
            key={entry.name}
            data-theme-preview={entry.name}
            viewBox="0 0 200 96"
            role="img"
            aria-label={entry.name}
            className="block h-auto w-full rounded-lg border border-[var(--line-soft)]"
          >
            <rect width="200" height="96" fill={c.bg} />
            <text x="12" y="20" fontSize="11" opacity="0.8" fill={c.text}>
              {entry.name}
            </text>
            <rect x="12" y="30" width="176" height="36" rx="4" fill={c.surface} />
            <text x="20" y="53" fontSize="12" fill={c.text}>
              {p.sample}
            </text>
            <rect x="12" y="76" width="176" height="6" rx="3" fill={c.accent} />
          </svg>
        ))}
    </div>
  )
}
