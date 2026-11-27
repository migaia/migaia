import type { ReactElement } from 'react'
import { cn } from '../lib/utils.ts'

/** One design token row rendered with live dark and light colour swatches. */
export type ITianshuTokenSwatchRow = {
  readonly name: string
  readonly dark: string
  readonly light: string
}

/** Props for `TianshuTokenSwatches`. */
export type ITianshuTokenSwatchesProps = {
  readonly tokenHeader: string
  readonly darkHeader: string
  readonly lightHeader: string
  readonly rows: readonly ITianshuTokenSwatchRow[]
  readonly className?: string
}

/** Normative live dark/light OKLCH token table & colour swatch viewer for Styles/Themes. */
export function TianshuTokenSwatches(props: ITianshuTokenSwatchesProps): ReactElement {
  return (
    <table className={cn('ts-table', props.className)}>
      <thead>
        <tr>
          <th>{props.tokenHeader}</th>
          <th>{props.darkHeader}</th>
          <th>{props.lightHeader}</th>
        </tr>
      </thead>
      <tbody>
        {props.rows.map((row) => (
          <tr key={row.name}>
            <td className="ts-mono">{row.name}</td>
            <td>
              <span className="inline-flex items-center gap-[var(--s2)]">
                <span
                  aria-hidden="true"
                  className="inline-block w-[18px] h-[18px] rounded-[4px] border border-[var(--line)]"
                  style={{ background: row.dark }}
                />
                <code className="ts-mono">{row.dark}</code>
              </span>
            </td>
            <td>
              <span className="inline-flex items-center gap-[var(--s2)]">
                <span
                  aria-hidden="true"
                  className="inline-block w-[18px] h-[18px] rounded-[4px] border border-[var(--line)]"
                  style={{ background: row.light }}
                />
                <code className="ts-mono">{row.light}</code>
              </span>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
