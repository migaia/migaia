import type { ReactElement } from 'react'
import { cn } from '../lib/utils.ts'

/** One localized message key row inside `TianshuMessageMatrix`. */
export type ITianshuMessageRow = {
  readonly key: string
  readonly zh: string
  readonly en: string
  readonly missing?: boolean
}

/** Props for `TianshuMessageMatrix`. */
export type ITianshuMessageMatrixProps = {
  readonly keyHeader: string
  readonly zhHeader: string
  readonly enHeader: string
  readonly rows: readonly ITianshuMessageRow[]
  readonly readOnly?: boolean
  readonly activeLocale?: 'zh' | 'en' | 'all'
  readonly onChange?: (key: string, locale: 'zh' | 'en', value: string) => void
  readonly className?: string
}

/** Normative side-by-side editable zh/en message matrix for i18n namespaces. */
export function TianshuMessageMatrix(props: ITianshuMessageMatrixProps): ReactElement {
  /** Whether to show the Chinese column (hidden when `activeLocale === 'en'`). */
  const showZh = props.activeLocale !== 'en'
  return (
    <table className={cn('ts-table', props.className)}>
      <thead>
        <tr>
          <th>{props.keyHeader}</th>
          {showZh ? <th>{props.zhHeader}</th> : null}
          <th>{props.enHeader}</th>
        </tr>
      </thead>
      <tbody>
        {props.rows.map((row) => (
          <tr key={row.key}>
            <td className="ts-mono">
              <span className={row.missing === true ? 'text-[var(--danger)]' : undefined}>
                {row.key}
              </span>
            </td>
            {showZh ? (
              <td>
                {props.readOnly === true || props.onChange === undefined ? (
                  <span>{row.zh}</span>
                ) : (
                  <input
                    className="ts-input w-full"
                    aria-label={`${row.key} ${props.zhHeader}`}
                    value={row.zh}
                    onChange={(event) => props.onChange?.(row.key, 'zh', event.target.value)}
                  />
                )}
              </td>
            ) : null}
            <td>
              {props.readOnly === true || props.onChange === undefined ? (
                <span>{row.en}</span>
              ) : (
                <input
                  className="ts-input w-full"
                  aria-label={`${row.key} ${props.enHeader}`}
                  value={row.en}
                  onChange={(event) => props.onChange?.(row.key, 'en', event.target.value)}
                />
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
