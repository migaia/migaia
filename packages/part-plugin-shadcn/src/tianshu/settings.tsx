import type { ReactElement, ReactNode } from 'react'
import { cn } from '../lib/utils.ts'

/** Props for `TianshuSettingsSection`. */
export type ITianshuSettingsSectionProps = {
  readonly title: string
  readonly description?: ReactNode
  readonly danger?: boolean
  readonly children?: ReactNode
  readonly className?: string
}

/** Normative two-column settings section (280px title & description left, form or controls right). */
export function TianshuSettingsSection(props: ITianshuSettingsSectionProps): ReactElement {
  return (
    <section
      className={cn(
        'ts-set-sec',
        props.danger === true ? 'ts-set-sec-danger' : undefined,
        props.className
      )}
    >
      <div>
        <h3>{props.title}</h3>
        {props.description !== undefined ? <p>{props.description}</p> : null}
      </div>
      <div>{props.children}</div>
    </section>
  )
}

/** Props for `TianshuFormFooter`. */
export type ITianshuFormFooterProps = {
  readonly secondaryAction?: ReactNode
  readonly primaryAction?: ReactNode
  readonly children?: ReactNode
  readonly className?: string
}

/** Normative hairline-separated right-aligned form footer for Cancel + Save actions. */
export function TianshuFormFooter(props: ITianshuFormFooterProps): ReactElement {
  return (
    <div className={cn('ts-form-foot', props.className)}>
      {props.secondaryAction}
      {props.primaryAction}
      {props.children}
    </div>
  )
}

/** Props for `TianshuDangerZone`. */
export type ITianshuDangerZoneProps = {
  readonly title: string
  readonly description: ReactNode
  readonly action?: ReactNode
  readonly children?: ReactNode
  readonly confirmation?: ReactNode
  readonly className?: string
}

/** Normative danger-zone settings section with destructive border tint and optional confirmation. */
export function TianshuDangerZone(props: ITianshuDangerZoneProps): ReactElement {
  return (
    <TianshuSettingsSection
      title={props.title}
      description={props.description}
      danger
      className={props.className}
    >
      <div className="grid gap-[var(--s4)]">
        <div className="flex items-center justify-end">{props.action ?? props.children}</div>
        {props.confirmation}
      </div>
    </TianshuSettingsSection>
  )
}
