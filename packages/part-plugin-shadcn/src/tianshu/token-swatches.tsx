import type { ReactElement } from 'react'
import { cn } from '../lib/utils.ts'

/** One design token row rendered with live dark and light colour swatches. */
export type ITianshuTokenSwatchRow = {
  readonly name: string
  readonly label?: string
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

/** Copies a raw CSS token name to the clipboard when available. */
function copyTokenName(tokenName: string): void {
  if (typeof navigator !== 'undefined' && navigator.clipboard !== undefined) {
    void navigator.clipboard.writeText(tokenName)
  }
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
            <td>
              {row.label !== undefined && row.label !== '' && row.label !== row.name ? (
                <div className="flex flex-col gap-0.5">
                  <span className="font-medium text-[var(--text)]">{row.label}</span>
                  <button
                    type="button"
                    title={row.name}
                    onClick={() => copyTokenName(row.name)}
                    className="ts-mono inline-flex min-h-[30px] min-w-[30px] w-fit cursor-pointer items-center rounded-[4px] bg-transparent px-1.5 py-1 text-left text-xs text-[var(--text-3)] hover:bg-[var(--surface-2)] hover:text-[var(--text)]"
                  >
                    {row.name}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  title={row.name}
                  onClick={() => copyTokenName(row.name)}
                  className="ts-mono inline-flex min-h-[30px] min-w-[30px] w-fit cursor-pointer items-center rounded-[4px] bg-transparent px-1.5 py-1 text-left text-xs text-[var(--text)] hover:bg-[var(--surface-2)]"
                >
                  {row.name}
                </button>
              )}
            </td>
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
