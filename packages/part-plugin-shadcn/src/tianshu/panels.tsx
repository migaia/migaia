import type { ReactElement, ReactNode } from 'react'
import { cn } from '../lib/utils.ts'
import { toneDotClass } from './mark.tsx'
import type { ITianshuActivityItem, ITianshuMapLegendItem, ITianshuPipelineStep } from './types.ts'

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
      ) : props.emptyText !== undefined ? (
        <p className="m-0 text-[13px] ts-faint">{props.emptyText}</p>
      ) : null}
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
    <div className={cn('ts-map', props.className)} aria-label={props.ariaLabel}>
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
