import type { ReactElement, ReactNode } from 'react'
import { cn } from '../lib/utils.ts'
import { TianshuMark } from './mark.tsx'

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
          {props.brandTitle !== undefined ? <span>{props.brandTitle}</span> : null}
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
