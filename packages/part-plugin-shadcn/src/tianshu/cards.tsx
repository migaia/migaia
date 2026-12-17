import type { ReactElement, ReactNode } from 'react'
import { cn } from '../lib/utils.ts'
import { toneDotClass } from './mark.tsx'
import type { ITianshuProjectEnvRow, ITianshuStatItem, ITianshuTone } from './types.ts'

/** Props for `TianshuStatStrip`. */
export type ITianshuStatStripProps = {
  readonly items: readonly ITianshuStatItem[]
  readonly className?: string
}

/** Normative 4-column hairline-divided stat strip with tabular numerals. */
export function TianshuStatStrip(props: ITianshuStatStripProps): ReactElement {
  return (
    <div className={cn('ts-stats', props.className)}>
      {props.items.map((item) => (
        <div key={item.id} className="ts-stat">
          <span className="ts-k">{item.label}</span>
          <span className="ts-v ts-num">{item.value}</span>
          {item.detail !== undefined ? <span className="ts-d">{item.detail}</span> : null}
        </div>
      ))}
    </div>
  )
}

/** Props for `TianshuProjectCard`. */
export type ITianshuProjectCardProps = {
  readonly avatar?: string
  readonly title: string
  readonly slug: string
  readonly statusLabel: string
  readonly statusTone?: ITianshuTone
  readonly rows: readonly ITianshuProjectEnvRow[]
  readonly footerLeft?: ReactNode
  readonly footerRight?: ReactNode
  readonly onClick?: () => void
  readonly className?: string
}

/** Normative project card with 20px padding, version/build/env rows, and hairline footer. */
export function TianshuProjectCard(props: ITianshuProjectCardProps): ReactElement {
  /** Monogram shown in the square project avatar. */
  const glyph = (props.avatar ?? props.title.trim().slice(0, 1)) || 'P'
  return (
    <article className={cn('ts-card', props.className)} onClick={props.onClick}>
      <div className="ts-card-head">
        <div className="ts-avatar">{glyph}</div>
        <div>
          <h3>{props.title}</h3>
          <span className="ts-mono">{props.slug}</span>
        </div>
        <span className="ts-tag">
          {props.statusTone !== undefined ? (
            <span className={toneDotClass(props.statusTone)} />
          ) : null}
          {props.statusLabel}
        </span>
      </div>
      <div className="grid gap-[6px]">
        {props.rows.map((row) => (
          <button key={row.id} type="button" className="ts-proj" onClick={row.onClick}>
            <span className={toneDotClass(row.tone)} />
            <div className="ts-name">
              <span>{row.title}</span>
              {row.subtitle !== undefined ? <small>{row.subtitle}</small> : null}
            </div>
            <span className="ts-tag">{row.tag}</span>
          </button>
        ))}
      </div>
      {props.footerLeft !== undefined || props.footerRight !== undefined ? (
        <div className="ts-card-foot">
          <span className="ts-num">{props.footerLeft}</span>
          <span className="ml-auto">{props.footerRight}</span>
        </div>
      ) : null}
    </article>
  )
}
