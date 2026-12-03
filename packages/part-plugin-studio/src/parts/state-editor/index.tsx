/**
 * Interaction States editor (`studio:state-editor`) rendered inside `inspector-section-appearance`:
 * capability-filtered state tabs (`hover` | `focus` | `disabled` | `loading` | `empty`), token
 * style selects (`state-style-opacity`, surface, border/outline), prop overrides, and live canvas
 * preview toggle (`state-preview`).
 */
import { useEffect, useState } from 'react'
import { Button } from '@migaia/part-plugin-shadcn/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@migaia/part-plugin-shadcn/ui/select'
import { Switch } from '@migaia/part-plugin-shadcn/ui/switch'
import {
  definePart,
  normalizeUiLocale,
  type INodeStateSpec,
  type IRootProps,
  type NodeStateName
} from '@migaia/part-host'
import { studioMessages } from '../../studio-helpers/messages.ts'

/** Sentinel representing an unset optional style token. */
const UNSET = '__unset__'

/** Payload emitted when a per-state style token or prop override changes. */
export type IStateEditDetail = {
  readonly state: NodeStateName
  readonly style?: Readonly<Record<string, string | null>>
  readonly props?: Readonly<Record<string, unknown>>
}

/** Props accepted by `StudioStateEditor`. */
export type IStudioStateEditorProps = {
  readonly nodeId?: string
  readonly supportedStates?: readonly NodeStateName[]
  readonly states?: Partial<Readonly<Record<NodeStateName, INodeStateSpec>>>
  readonly previewState?: string
  readonly locale?: 'en' | 'zh'
  readonly readOnly?: boolean
  readonly onStatePatch?: (detail: IStateEditDetail) => void
  readonly onPreviewStateChange?: (state: string) => void
} & IRootProps

export default definePart({
  library: 'studio',
  component: 'StudioStateEditor',
  examples: [{ nodeId: 'reload', supportedStates: ['hover', 'focus', 'disabled'] }],
  props: {
    nodeId: 'string',
    supportedStates: 'array',
    states: 'object',
    previewState: 'string',
    locale: 'string',
    readOnly: 'boolean'
  },
  events: ['statePatch', 'previewStateChange'],
  eventPayloads: { statePatch: 'studio-action', previewStateChange: 'studio-action' }
})

/** Per-state style token selects, prop overrides, and live canvas preview trigger. */
export function StudioStateEditor(props: IStudioStateEditorProps) {
  const supported = props.supportedStates ?? ['hover']
  /** Currently selected interaction state tab. */
  const [activeState, setActiveState] = useState<NodeStateName>(supported[0] ?? 'hover')

  useEffect(() => {
    setActiveState(supported[0] ?? 'hover')
  }, [props.nodeId])

  if (!props.nodeId) return null
  const locale = normalizeUiLocale(props.locale)
  const t = studioMessages[locale]
  const readOnly = Boolean(props.readOnly)
  if (supported.length === 0) {
    return <p className="text-[11px] text-muted-foreground">{t.stateNoStates}</p>
  }

  const effectiveState: NodeStateName = supported.includes(activeState)
    ? activeState
    : (supported[0] ?? 'hover')
  const activeSpec = props.states?.[effectiveState]
  const opacityVal = activeSpec?.style?.opacity ?? UNSET
  const bgVal = activeSpec?.style?.backgroundColor ?? UNSET
  const outlineVal = activeSpec?.style?.outline ?? UNSET
  const isPreviewingThis = props.previewState === effectiveState

  const stateLabels: Readonly<Record<NodeStateName, string>> = {
    hover: t.stateHover,
    focus: t.stateFocus,
    disabled: t.stateDisabled,
    loading: t.stateLoading,
    empty: t.stateEmpty
  }

  return (
    <div {...(props.attrs as object)} style={props.style} className="flex min-w-0 flex-col gap-2">
      <div role="tablist" className="flex flex-wrap gap-1">
        {supported.map((st) => (
          <Button
            key={st}
            type="button"
            role="tab"
            aria-selected={effectiveState === st}
            size="xs"
            variant={effectiveState === st ? 'secondary' : 'outline'}
            data-testid={`state-tab-${st}`}
            className="h-6 px-2 text-[10px]"
            onClick={() => setActiveState(st)}
          >
            {stateLabels[st]}
          </Button>
        ))}
      </div>

      {/* Opacity token select */}
      <div className="flex min-w-0 flex-col gap-1">
        <span className="text-[10px] text-muted-foreground">{t.stateStyleOpacity}</span>
        <Select
          disabled={readOnly}
          value={opacityVal}
          onValueChange={(v) =>
            !readOnly &&
            props.onStatePatch?.({
              state: effectiveState,
              style: { opacity: v === UNSET ? null : v }
            })
          }
        >
          <SelectTrigger
            disabled={readOnly}
            size="sm"
            data-testid="state-style-opacity"
            aria-label={t.stateStyleOpacity}
            className="h-7 min-w-0 text-xs"
          >
            <SelectValue placeholder={t.layoutUnset} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={UNSET} className="text-xs">
              {t.layoutUnset}
            </SelectItem>
            <SelectItem value="1" className="text-xs">
              {t.stateOpacity100}
            </SelectItem>
            <SelectItem value="0.8" className="text-xs">
              {t.stateOpacity80}
            </SelectItem>
            <SelectItem value="0.6" className="text-xs">
              {t.stateOpacity60}
            </SelectItem>
            <SelectItem value="0.5" className="text-xs">
              {t.stateOpacity50}
            </SelectItem>
            <SelectItem value="0.3" className="text-xs">
              {t.stateOpacity30}
            </SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Surface & outline token selects */}
      <div className="grid min-w-0 grid-cols-2 gap-1.5">
        <div className="flex min-w-0 flex-col gap-1">
          <span className="text-[10px] text-muted-foreground">{t.stateStyleBg}</span>
          <Select
            disabled={readOnly}
            value={bgVal}
            onValueChange={(v) =>
              !readOnly &&
              props.onStatePatch?.({
                state: effectiveState,
                style: { backgroundColor: v === UNSET ? null : v }
              })
            }
          >
            <SelectTrigger
              disabled={readOnly}
              size="sm"
              data-testid="state-style-bg"
              aria-label={t.stateStyleBg}
              className="h-7 min-w-0 text-xs"
            >
              <SelectValue placeholder={t.layoutUnset} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={UNSET} className="text-xs">
                {t.layoutUnset}
              </SelectItem>
              <SelectItem value="var(--surface-2)" className="text-xs">
                {t.stateBgMuted}
              </SelectItem>
              <SelectItem value="var(--accent-soft)" className="text-xs">
                {t.stateBgAccent}
              </SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="flex min-w-0 flex-col gap-1">
          <span className="text-[10px] text-muted-foreground">{t.stateStyleBorder}</span>
          <Select
            disabled={readOnly}
            value={outlineVal}
            onValueChange={(v) =>
              !readOnly &&
              props.onStatePatch?.({
                state: effectiveState,
                style: { outline: v === UNSET ? null : v }
              })
            }
          >
            <SelectTrigger
              disabled={readOnly}
              size="sm"
              data-testid="state-style-outline"
              aria-label={t.stateStyleBorder}
              className="h-7 min-w-0 text-xs"
            >
              <SelectValue placeholder={t.layoutUnset} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={UNSET} className="text-xs">
                {t.layoutUnset}
              </SelectItem>
              <SelectItem value="2px solid var(--accent)" className="text-xs">
                {t.stateRingPrimary}
              </SelectItem>
              <SelectItem value="1px solid var(--danger)" className="text-xs">
                {t.stateBorderDestructive}
              </SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Prop override toggle for disabled/loading states */}
      {effectiveState === 'disabled' ? (
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] text-muted-foreground">{t.stateDisabledProp}</span>
          <Switch
            disabled={readOnly}
            checked={activeSpec?.props?.disabled === true}
            onCheckedChange={(checked) =>
              !readOnly &&
              props.onStatePatch?.({
                state: effectiveState,
                props: { disabled: Boolean(checked) }
              })
            }
          />
        </div>
      ) : null}

      {/* Live canvas preview trigger */}
      <Button
        type="button"
        size="sm"
        variant={isPreviewingThis ? 'default' : 'outline'}
        data-testid="state-preview"
        aria-pressed={isPreviewingThis}
        disabled={readOnly}
        className="h-7 w-full text-xs"
        onClick={() =>
          !readOnly && props.onPreviewStateChange?.(isPreviewingThis ? '' : effectiveState)
        }
      >
        {isPreviewingThis ? t.statePreviewOn : t.statePreviewOff}
      </Button>
    </div>
  )
}
