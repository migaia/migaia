/**
 * Inspect theme-token editor: lets the user inspect and live-edit key 天枢 CSS custom properties
 * (`--primary`, `--background`, `--radius`) on the editor/preview document.
 */
import { useState } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { Input } from '@migaia/part-plugin-shadcn/ui/input'

/** Editable theme token definitions surfaced in Inspect. */
const TOKEN_KEYS = ['--primary', '--background', '--radius'] as const

/** Props accepted by `ThemeTokenEditor`. */
type IThemeTokenEditorProps = {
  readonly theme?: 'dark' | 'light'
  readonly readOnly?: boolean
} & IRootProps

export default definePart({
  examples: [{ theme: { name: 'tianshu', tokens: {} } }],
  library: 'studio',
  component: 'ThemeTokenEditor',
  props: {
    theme: 'string',
    readOnly: 'boolean'
  },
  events: []
})

/** Renders live-editable CSS token fields for Inspect theme editing. */
export function ThemeTokenEditor(props: IThemeTokenEditorProps) {
  const readOnly = Boolean(props.readOnly)
  const [values, setValues] = useState<Record<string, string>>({
    '--primary': 'oklch(0.83 0.12 85)',
    '--background': 'oklch(0.17 0.02 260)',
    '--radius': '0.375rem'
  })

  return (
    <div
      {...(props.attrs as object)}
      style={props.style}
      className="grid gap-1.5"
      data-testid="theme-token-editor"
    >
      {TOKEN_KEYS.map((token) => (
        <label
          key={token}
          className="grid min-w-0 grid-cols-[96px_minmax(0,1fr)] items-center gap-2 text-[11px]"
        >
          <span className="truncate font-mono text-muted-foreground">{token}</span>
          <Input
            disabled={readOnly}
            readOnly={readOnly}
            className="h-6 min-w-0 font-mono text-[11px]"
            data-testid={`theme-token-${token.slice(2)}`}
            value={values[token] ?? ''}
            onChange={(e) => {
              if (readOnly) return
              const next = e.target.value
              setValues((prev) => ({ ...prev, [token]: next }))
              if (typeof document !== 'undefined') {
                document.documentElement.style.setProperty(token, next)
              }
            }}
          />
        </label>
      ))}
    </div>
  )
}
