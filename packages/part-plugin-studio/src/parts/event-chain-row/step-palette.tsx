/**
 * Step palette of an event chain (`data-testid="step-palette"`): one entry per step catalog type,
 * in catalog order, with the localized title and the description as its tooltip.
 */
import type { ReactElement } from 'react'
import { STEP_CATALOG, type IStepType } from '@migaia/part-host'
import { Button } from '@migaia/part-plugin-shadcn/ui/button'
import { studioMessages } from '../../studio-helpers/messages.ts'

/** Props accepted by `StudioStepPalette`. */
export type IStudioStepPaletteProps = {
  readonly locale: 'en' | 'zh'
  /** True while the palette is shown. */
  readonly open: boolean
  readonly onPick: (type: IStepType) => void
}

/** Grid of step types; picking one calls `onPick`. */
export function StudioStepPalette(props: IStudioStepPaletteProps): ReactElement | null {
  if (!props.open) return null
  /** Localized studio messages. */
  const t = studioMessages[props.locale]
  return (
    <div
      data-testid="step-palette"
      role="group"
      aria-label={t.stepPaletteTitle}
      className="grid grid-cols-2 gap-1 rounded-md border border-border bg-popover p-1.5"
    >
      {(Object.keys(STEP_CATALOG) as IStepType[]).map((type) => (
        <Button
          key={type}
          type="button"
          size="sm"
          variant="ghost"
          data-step-type={type}
          title={STEP_CATALOG[type].description[props.locale]}
          className="h-7 justify-start px-2 text-[11px]"
          onClick={() => props.onPick(type)}
        >
          {STEP_CATALOG[type].title[props.locale]}
        </Button>
      ))}
    </div>
  )
}
