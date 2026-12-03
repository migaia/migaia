/**
 * Visual Layout & Responsive Overrides editor (`studio:layout-editor`) rendered inside
 * `inspector-section-layout`: shows active breakpoint badge, responsive visibility toggle, flex
 * direction/wrap/gap/align/justify controls, grid columns & child span, and token-scale box-model
 * padding/margin selects.
 */
import type { ReactElement } from 'react'
import { Button } from '@migaia/part-plugin-shadcn/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@migaia/part-plugin-shadcn/ui/select'
import { definePart, normalizeUiLocale, type IRootProps } from '@migaia/part-host'
import type {
  ILayoutPatch,
  ILayoutView,
  ISpacingTokenOption
} from '../../studio-helpers/layout-tokens.ts'
import { studioMessages } from '../../studio-helpers/messages.ts'

/** Sentinel representing an unset optional Select value. */
const UNSET = '__unset__'

/** Fixed cross-axis alignment choices. */
const ALIGN_CHOICES = ['start', 'center', 'end', 'stretch'] as const
/** Fixed main-axis justification choices. */
const JUSTIFY_CHOICES = ['start', 'center', 'end', 'between', 'around', 'evenly'] as const
/** Fixed grid column count options. */
const GRID_COLUMN_OPTIONS = ['1', '2', '3', '4', '6', '12'] as const
/** Fixed child grid span options. */
const SPAN_OPTIONS = ['1', '2', '3', '4', '6', '12'] as const

/** Props accepted by `StudioLayoutEditor`. */
export type IStudioLayoutEditorProps = {
  readonly nodeId?: string
  readonly isContainer?: boolean
  readonly deviceWidth?: 'desktop' | 'tablet' | 'mobile'
  readonly layoutView?: ILayoutView
  readonly spacingTokens?: readonly ISpacingTokenOption[]
  readonly locale?: 'en' | 'zh'
  readonly readOnly?: boolean
  readonly onLayoutPatch?: (patch: ILayoutPatch) => void
} & IRootProps

export default definePart({
  library: 'studio',
  component: 'StudioLayoutEditor',
  examples: [{ nodeId: 'stack-1', isContainer: true, deviceWidth: 'desktop' }],
  props: {
    nodeId: 'string',
    isContainer: 'boolean',
    deviceWidth: 'string',
    layoutView: 'object',
    spacingTokens: 'array',
    locale: 'string',
    readOnly: 'boolean'
  },
  events: ['layoutPatch'],
  eventPayloads: { layoutPatch: 'studio-action' }
})

/** Resolves the localized breakpoint badge label for `deviceWidth`. */
function resolveBreakpointLabel(
  deviceWidth: 'desktop' | 'tablet' | 'mobile',
  t: (typeof studioMessages)['en'] | (typeof studioMessages)['zh']
): string {
  if (deviceWidth === 'mobile') return t.bpLabelMobile
  if (deviceWidth === 'tablet') return t.bpLabelTablet
  return t.bpLabelDesktop
}

/** Container-only flex & grid layout controls (direction, wrap, gap, align, justify, grid cols). */
function ContainerLayoutControls(props: {
  readonly view: ILayoutView
  readonly spacing: readonly ISpacingTokenOption[]
  readonly t: (typeof studioMessages)['en'] | (typeof studioMessages)['zh']
  readonly readOnly: boolean
  readonly onPatch?: (patch: ILayoutPatch) => void
}): ReactElement {
  const { view, spacing, t, readOnly, onPatch } = props
  const alignLabels: Readonly<Record<(typeof ALIGN_CHOICES)[number], string>> = {
    start: t.layoutAlignStart,
    center: t.layoutAlignCenter,
    end: t.layoutAlignEnd,
    stretch: t.layoutAlignStretch
  }
  const justifyLabels: Readonly<Record<(typeof JUSTIFY_CHOICES)[number], string>> = {
    start: t.layoutJustifyStart,
    center: t.layoutJustifyCenter,
    end: t.layoutJustifyEnd,
    between: t.layoutJustifyBetween,
    around: t.layoutJustifyAround,
    evenly: t.layoutJustifyEvenly
  }

  return (
    <div className="flex min-w-0 flex-col gap-2">
      {/* Direction */}
      <div className="flex flex-col gap-1">
        <span className="text-[10px] text-muted-foreground">{t.layoutDirection}</span>
        <div className="grid grid-cols-2 gap-1">
          <Button
            type="button"
            size="sm"
            variant={view.direction === 'row' ? 'secondary' : 'outline'}
            data-testid="layout-direction-row"
            disabled={readOnly}
            className="h-7 px-2 text-xs"
            onClick={() => !readOnly && onPatch?.({ direction: 'row' })}
          >
            {t.layoutRow}
          </Button>
          <Button
            type="button"
            size="sm"
            variant={view.direction === 'column' ? 'secondary' : 'outline'}
            data-testid="layout-direction-column"
            disabled={readOnly}
            className="h-7 px-2 text-xs"
            onClick={() => !readOnly && onPatch?.({ direction: 'column' })}
          >
            {t.layoutColumn}
          </Button>
        </div>
      </div>

      {/* Wrap + Gap token select */}
      <div className="grid min-w-0 grid-cols-2 gap-1.5">
        <div className="flex min-w-0 flex-col gap-1">
          <span className="text-[10px] text-muted-foreground">{t.layoutWrap}</span>
          <Select
            disabled={readOnly}
            value={view.wrap}
            onValueChange={(v) => !readOnly && onPatch?.({ wrap: v as 'nowrap' | 'wrap' })}
          >
            <SelectTrigger
              disabled={readOnly}
              size="sm"
              data-testid="layout-wrap"
              aria-label={t.layoutWrap}
              className="h-7 min-w-0 text-xs"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="nowrap" className="text-xs">
                {t.layoutNowrap}
              </SelectItem>
              <SelectItem value="wrap" className="text-xs">
                {t.layoutWrapOn}
              </SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="flex min-w-0 flex-col gap-1">
          <span className="text-[10px] text-muted-foreground">{t.layoutGap}</span>
          <Select
            disabled={readOnly}
            value={view.gap || UNSET}
            onValueChange={(v) => !readOnly && onPatch?.({ gap: v === UNSET ? '' : v })}
          >
            <SelectTrigger
              disabled={readOnly}
              size="sm"
              data-testid="layout-gap"
              aria-label={t.ariaLayoutGap}
              className="h-7 min-w-0 text-xs"
            >
              <SelectValue placeholder={t.layoutUnset} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={UNSET} className="text-xs">
                {t.layoutUnset}
              </SelectItem>
              {spacing.map((opt) => (
                <SelectItem key={opt.token} value={opt.px} className="text-xs">
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Align */}
      <div className="flex flex-col gap-1">
        <span className="text-[10px] text-muted-foreground">{t.layoutAlign}</span>
        <div className="grid grid-cols-2 gap-1">
          {ALIGN_CHOICES.map((al) => (
            <Button
              key={al}
              type="button"
              size="sm"
              variant={view.align === al ? 'secondary' : 'outline'}
              data-testid={`layout-align-${al}`}
              disabled={readOnly}
              className="h-7 px-1.5 text-[11px]"
              onClick={() => !readOnly && onPatch?.({ align: al })}
            >
              {alignLabels[al]}
            </Button>
          ))}
        </div>
      </div>

      {/* Justify + Grid columns */}
      <div className="grid min-w-0 grid-cols-2 gap-1.5">
        <div className="flex min-w-0 flex-col gap-1">
          <span className="text-[10px] text-muted-foreground">{t.layoutJustify}</span>
          <Select
            disabled={readOnly}
            value={view.justify || UNSET}
            onValueChange={(v) =>
              !readOnly &&
              onPatch?.({
                justify: (v === UNSET ? 'start' : v) as ILayoutPatch['justify']
              })
            }
          >
            <SelectTrigger
              disabled={readOnly}
              size="sm"
              data-testid="layout-justify"
              aria-label={t.layoutJustify}
              className="h-7 min-w-0 text-xs"
            >
              <SelectValue placeholder={t.layoutUnset} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={UNSET} className="text-xs">
                {t.layoutUnset}
              </SelectItem>
              {JUSTIFY_CHOICES.map((j) => (
                <SelectItem key={j} value={j} className="text-xs">
                  {justifyLabels[j]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex min-w-0 flex-col gap-1">
          <span className="text-[10px] text-muted-foreground">{t.layoutGridCols}</span>
          <Select
            disabled={readOnly}
            value={view.columns || UNSET}
            onValueChange={(v) => !readOnly && onPatch?.({ columns: v === UNSET ? '' : v })}
          >
            <SelectTrigger
              disabled={readOnly}
              size="sm"
              data-testid="layout-grid-columns"
              aria-label={t.ariaGridColumns}
              className="h-7 min-w-0 text-xs"
            >
              <SelectValue placeholder={t.layoutUnset} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={UNSET} className="text-xs">
                {t.layoutUnset}
              </SelectItem>
              {GRID_COLUMN_OPTIONS.map((cols) => (
                <SelectItem key={cols} value={cols} className="text-xs">
                  {`${cols} ${t.layoutGridCols}`}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
    </div>
  )
}

/** Visual Flex/Grid, box-model spacing, child span, and per-breakpoint visibility controls. */
export function StudioLayoutEditor(props: IStudioLayoutEditorProps) {
  if (!props.nodeId) return null
  const locale = normalizeUiLocale(props.locale)
  const t = studioMessages[locale]
  const readOnly = Boolean(props.readOnly)
  const deviceWidth = props.deviceWidth ?? 'desktop'
  const spacing = props.spacingTokens ?? []
  const view: ILayoutView = props.layoutView ?? {
    display: 'flex',
    direction: 'column',
    wrap: 'nowrap',
    gap: '',
    align: '',
    justify: '',
    columns: '',
    colSpan: '',
    rowSpan: '',
    padding: '',
    margin: '',
    hidden: false
  }

  return (
    <div {...(props.attrs as object)} style={props.style} className="flex min-w-0 flex-col gap-2">
      {/* Breakpoint indicator & per-breakpoint visibility toggle */}
      <div className="flex items-center justify-between gap-2 rounded border border-border bg-muted/40 px-2 py-1">
        <span
          data-testid="responsive-breakpoint"
          className="truncate text-[11px] font-medium text-foreground"
        >
          {resolveBreakpointLabel(deviceWidth, t)}
        </span>
        <Button
          type="button"
          size="xs"
          variant={view.hidden ? 'destructive' : 'outline'}
          data-testid="responsive-hidden"
          aria-pressed={view.hidden}
          disabled={readOnly}
          className="h-6 shrink-0 px-2 text-[10px]"
          onClick={() => !readOnly && props.onLayoutPatch?.({ hidden: !view.hidden })}
        >
          {view.hidden ? t.responsiveHiddenOn : t.responsiveHideAtBp}
        </Button>
      </div>

      {props.isContainer ? (
        <ContainerLayoutControls
          view={view}
          spacing={spacing}
          t={t}
          readOnly={readOnly}
          onPatch={props.onLayoutPatch}
        />
      ) : (
        <p className="text-[11px] text-muted-foreground">{t.layoutNonContainerHint}</p>
      )}

      {/* Box-model token scale: Padding & Margin */}
      <div className="grid min-w-0 grid-cols-2 gap-1.5 border-t border-border/70 pt-2">
        <div className="flex min-w-0 flex-col gap-1">
          <span className="text-[10px] text-muted-foreground">{t.layoutPadding}</span>
          <Select
            disabled={readOnly}
            value={view.padding || UNSET}
            onValueChange={(v) =>
              !readOnly && props.onLayoutPatch?.({ padding: v === UNSET ? '' : v })
            }
          >
            <SelectTrigger
              disabled={readOnly}
              size="sm"
              data-testid="layout-padding"
              aria-label={t.layoutPadding}
              className="h-7 min-w-0 text-xs"
            >
              <SelectValue placeholder={t.layoutUnset} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={UNSET} className="text-xs">
                {t.layoutUnset}
              </SelectItem>
              {spacing.map((opt) => (
                <SelectItem key={opt.token} value={opt.px} className="text-xs">
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex min-w-0 flex-col gap-1">
          <span className="text-[10px] text-muted-foreground">{t.layoutMargin}</span>
          <Select
            disabled={readOnly}
            value={view.margin || UNSET}
            onValueChange={(v) =>
              !readOnly && props.onLayoutPatch?.({ margin: v === UNSET ? '' : v })
            }
          >
            <SelectTrigger
              disabled={readOnly}
              size="sm"
              data-testid="layout-margin"
              aria-label={t.layoutMargin}
              className="h-7 min-w-0 text-xs"
            >
              <SelectValue placeholder={t.layoutUnset} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={UNSET} className="text-xs">
                {t.layoutUnset}
              </SelectItem>
              {spacing.map((opt) => (
                <SelectItem key={opt.token} value={opt.px} className="text-xs">
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Child grid spans */}
      <div className="grid min-w-0 grid-cols-2 gap-1.5">
        <div className="flex min-w-0 flex-col gap-1">
          <span className="text-[10px] text-muted-foreground">{t.layoutColSpan}</span>
          <Select
            disabled={readOnly}
            value={view.colSpan || UNSET}
            onValueChange={(v) =>
              !readOnly && props.onLayoutPatch?.({ colSpan: v === UNSET ? 0 : Number(v) })
            }
          >
            <SelectTrigger
              disabled={readOnly}
              size="sm"
              data-testid="layout-col-span"
              aria-label={t.layoutColSpan}
              className="h-7 min-w-0 text-xs"
            >
              <SelectValue placeholder={t.layoutUnset} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={UNSET} className="text-xs">
                {t.layoutUnset}
              </SelectItem>
              {SPAN_OPTIONS.map((span) => (
                <SelectItem key={span} value={span} className="text-xs">
                  {span}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex min-w-0 flex-col gap-1">
          <span className="text-[10px] text-muted-foreground">{t.layoutRowSpan}</span>
          <Select
            disabled={readOnly}
            value={view.rowSpan || UNSET}
            onValueChange={(v) =>
              !readOnly && props.onLayoutPatch?.({ rowSpan: v === UNSET ? 0 : Number(v) })
            }
          >
            <SelectTrigger
              disabled={readOnly}
              size="sm"
              data-testid="layout-row-span"
              aria-label={t.layoutRowSpan}
              className="h-7 min-w-0 text-xs"
            >
              <SelectValue placeholder={t.layoutUnset} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={UNSET} className="text-xs">
                {t.layoutUnset}
              </SelectItem>
              {SPAN_OPTIONS.map((span) => (
                <SelectItem key={span} value={span} className="text-xs">
                  {span}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
    </div>
  )
}
