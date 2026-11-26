import type { ReactElement, ReactNode } from 'react'
import { cn } from '../lib/utils.ts'
import { TianshuMark, toneDotClass } from './shell.tsx'
import type {
  ITianshuActivityItem,
  ITianshuMapLegendItem,
  ITianshuPipelineStep,
  ITianshuProjectEnvRow,
  ITianshuStatItem,
  ITianshuTone
} from './types.ts'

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
          <div key={row.id} className="ts-proj" onClick={row.onClick}>
            <span className={toneDotClass(row.tone)} />
            <div className="ts-name">
              <span>{row.title}</span>
              {row.subtitle !== undefined ? <small>{row.subtitle}</small> : null}
            </div>
            <span className="ts-tag">{row.tag}</span>
          </div>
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

/** Props for `TianshuActivityTimeline`. */
export type ITianshuActivityTimelineProps = {
  readonly title: string
  readonly items: readonly ITianshuActivityItem[]
  readonly emptyText?: string
  readonly className?: string
}

/** Normative panel with connected-points vertical activity timeline. */
export function TianshuActivityTimeline(props: ITianshuActivityTimelineProps): ReactElement {
  return (
    <aside className={cn('ts-panel', props.className)}>
      <h2 className="ts-sec-title mb-[var(--s3)]">{props.title}</h2>
      {props.items.length > 0 ? (
        <ul className="ts-timeline">
          {props.items.map((item) => (
            <li key={item.id}>
              <span className={toneDotClass(item.tone)} />
              <div>
                <div className="ts-t">{item.title}</div>
                <div className="ts-when">{item.when}</div>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="m-0 text-[13px] ts-faint">{props.emptyText ?? '—'}</p>
      )}
    </aside>
  )
}

/** Props for `TianshuDeliveryPipeline`. */
export type ITianshuDeliveryPipelineProps = {
  readonly title: string
  readonly steps: readonly ITianshuPipelineStep[]
  readonly className?: string
}

/** Normative connected-points delivery pipeline (`version -> build -> dev -> prod`). */
export function TianshuDeliveryPipeline(props: ITianshuDeliveryPipelineProps): ReactElement {
  return (
    <aside className={cn('ts-panel', props.className)}>
      <h2 className="ts-sec-title">{props.title}</h2>
      <div className="ts-pipeline">
        {props.steps.map((step) => (
          <div key={step.id} className={cn('ts-pipe', step.live ? 'ts-pipe-live' : undefined)}>
            <span className="ts-pt" aria-hidden="true">
              <i />
            </span>
            <div>
              <div className="ts-title">{step.title}</div>
              <div className="ts-sub">{step.subtitle}</div>
            </div>
            {step.trailing}
          </div>
        ))}
      </div>
    </aside>
  )
}

/** Maps a legend tone to inline CSS style matching the normative map palette. */
function legendDotStyle(tone: ITianshuMapLegendItem['tone']): Readonly<Record<string, string>> {
  if (tone === 'text') return { background: 'var(--text)' }
  if (tone === 'surface') return { background: 'var(--surface-2)', border: '1px solid var(--line)' }
  if (tone === 'indigo') return { background: 'var(--indigo)' }
  return { background: 'var(--accent)', boxShadow: 'var(--accent-glow)' }
}

/** Props for `TianshuMapPanel`. */
export type ITianshuMapPanelProps = {
  readonly ariaLabel?: string
  readonly canvas: ReactNode
  readonly tools?: ReactNode
  readonly legend?: readonly ITianshuMapLegendItem[]
  readonly agentCard?: ReactNode
  readonly className?: string
}

/** Normative 520px radial map frame with floating tools, legend, and optional live agent card. */
export function TianshuMapPanel(props: ITianshuMapPanelProps): ReactElement {
  return (
    <div className={cn('ts-map', props.className)} aria-label={props.ariaLabel ?? 'Project map'}>
      {props.canvas}
      {props.tools !== undefined ? <div className="ts-map-tools">{props.tools}</div> : null}
      {props.legend !== undefined && props.legend.length > 0 ? (
        <div className="ts-map-legend">
          {props.legend.map((item) => (
            <span key={item.id}>
              <span className="ts-dot" style={legendDotStyle(item.tone)} />
              {item.label}
            </span>
          ))}
        </div>
      ) : null}
      {props.agentCard !== undefined ? (
        <div className="ts-agent-card">{props.agentCard}</div>
      ) : null}
    </div>
  )
}

/** Props for `TianshuAuthSplit`. */
export type ITianshuAuthSplitProps = {
  readonly brandTitle?: string
  readonly art?: ReactNode
  readonly title: string
  readonly subtitle?: string
  readonly children?: ReactNode
  readonly className?: string
}

/** Normative split sign-in layout: `1.1fr` ambient map art + `1fr` centered `380px` form column. */
export function TianshuAuthSplit(props: ITianshuAuthSplitProps): ReactElement {
  return (
    <div className={cn('ts-auth', props.className)}>
      <div className="ts-auth-art" aria-hidden="true">
        <div className="ts-brand-lg">
          <TianshuMark size={22} />
          <span>{props.brandTitle ?? '天枢'}</span>
        </div>
        {props.art ?? (
          <svg
            viewBox="0 0 600 700"
            preserveAspectRatio="xMidYMid slice"
            className="absolute inset-0 h-full w-full"
          >
            <g fill="none" stroke="var(--line-soft)">
              <circle cx="300" cy="380" r="90" />
              <circle cx="300" cy="380" r="170" />
              <circle cx="300" cy="380" r="250" />
              <circle cx="300" cy="380" r="330" />
            </g>
            <g stroke="var(--line)" strokeWidth="1">
              <line x1="300" y1="380" x2="372" y2="326" />
              <line x1="372" y1="326" x2="452" y2="250" />
              <line x1="300" y1="380" x2="214" y2="430" />
              <line x1="214" y1="430" x2="140" y2="520" />
              <line x1="300" y1="380" x2="318" y2="212" />
            </g>
            <g stroke="var(--accent)" strokeWidth="1.2" opacity="0.85">
              <line x1="300" y1="380" x2="372" y2="326" />
              <line x1="372" y1="326" x2="452" y2="250" />
            </g>
            <circle cx="372" cy="326" r="3.5" fill="var(--text)" />
            <circle cx="452" cy="250" r="4" fill="var(--accent)" />
            <circle cx="300" cy="380" r="5" fill="var(--accent)" />
          </svg>
        )}
      </div>
      <div className="ts-auth-form">
        <div className="ts-auth-card">
          <div>
            <h1>{props.title}</h1>
            {props.subtitle !== undefined ? <p className="ts-sub">{props.subtitle}</p> : null}
          </div>
          {props.children}
        </div>
      </div>
    </div>
  )
}
