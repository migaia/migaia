/**
 * Shared editor tooltip wrapper (`StudioTip`) using shadcn Tooltip: displays control name, one-line
 * effect description, optional keyboard shortcut, and disabled explanation.
 */
import type { ReactElement } from 'react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@migaia/part-plugin-shadcn/ui/tooltip'

/** Props accepted by `StudioTip`. */
export type IStudioTipProps = {
  /** Short control title shown in bold. */
  readonly name: string
  /** One-line description of what the control does. */
  readonly description?: string
  /** Optional keyboard shortcut badge (e.g. `⌘Z`). */
  readonly shortcut?: string
  /** Explanation shown when the wrapped control is disabled. */
  readonly disabledReason?: string
  /** Preferred tooltip placement side. */
  readonly side?: 'top' | 'right' | 'bottom' | 'left'
  /** Interactive element wrapped by the tooltip trigger. */
  readonly children: ReactElement
}

/** Wraps an editor control with a 300ms-delayed shadcn Tooltip explaining name, effect & shortcut. */
export function StudioTip(props: IStudioTipProps): ReactElement {
  /** True when the wrapped control is disabled and requires a non-disabled wrapper span. */
  const childProps = props.children.props as { readonly disabled?: boolean } | undefined
  const wrapInSpan = Boolean(props.disabledReason) || childProps?.disabled === true
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        {wrapInSpan ? <span className="inline-flex">{props.children}</span> : props.children}
      </TooltipTrigger>
      <TooltipContent
        side={props.side ?? 'bottom'}
        className="flex max-w-[240px] flex-col items-start gap-0.5 px-2.5 py-1.5 text-left"
      >
        <div className="flex w-full items-center justify-between gap-2 font-medium">
          <span>{props.name}</span>
          {props.shortcut ? (
            <kbd
              data-slot="kbd"
              className="rounded bg-background/15 px-1 py-0.5 font-mono text-[10px] leading-none"
            >
              {props.shortcut}
            </kbd>
          ) : null}
        </div>
        {props.description ? (
          <span className="text-[11px] leading-snug opacity-85">{props.description}</span>
        ) : null}
        {props.disabledReason ? (
          <span className="text-[11px] leading-snug text-amber-300">{props.disabledReason}</span>
        ) : null}
      </TooltipContent>
    </Tooltip>
  )
}
