/**
 * Node error boundary layer inspector (`studio:boundary-section`): toggles `node.boundary` presence
 * and edits `fallback`, `fallbackText`, and `resetOn`.
 */
import { useEffect, useRef, useState } from 'react'
import { Input } from '@migaia/part-plugin-shadcn/ui/input'
import { Label } from '@migaia/part-plugin-shadcn/ui/label'
import { Switch } from '@migaia/part-plugin-shadcn/ui/switch'
import { definePart, type IRootProps } from '@migaia/part-host'
import { formatResetOn, normalizeBoundary, parseResetOn } from '../../runtime-entry.ts'
import type { IBoundarySpec, IBoundaryView, INodePatch } from '../../studio-helpers/types.ts'

/** Props accepted by `StudioBoundarySection`. */
type IBoundarySectionProps = {
  readonly boundary?: IBoundaryView
  readonly enabledLabel?: string
  readonly fallbackLabel?: string
  readonly fallbackTextLabel?: string
  readonly resetOnLabel?: string
  readonly readOnly?: boolean
  readonly onPatch?: (patch: INodePatch) => void
} & IRootProps

/** Emits an immediate boundary enable/disable toggle patch. */
function emitBoundaryToggle(enabled: boolean, onPatch?: (patch: INodePatch) => void): void {
  onPatch?.({ op: 'boundary', boundary: enabled ? {} : undefined, immediate: true })
}

/** Emits an updated boundary spec after changing `fallback` or `fallbackText`. */
function emitBoundaryTextField(
  current: IBoundarySpec | undefined,
  field: 'fallback' | 'fallbackText',
  value: string,
  onPatch?: (patch: INodePatch) => void
): void {
  /** Next boundary spec with the edited string field applied. */
  const next: IBoundarySpec = normalizeBoundary({ ...current, [field]: value })
  onPatch?.({ op: 'boundary', boundary: next })
}

/** Parses comma-separated `resetOn` text, emits a boundary patch, and returns the formatted string. */
function applyResetOnText(
  view: IBoundaryView,
  text: string,
  onPatch?: (patch: INodePatch) => void
): string {
  /** Known store ids for resolving `store.field` resetOn tokens. */
  const storeSet = new Set(view.storeIds)
  /** Parsed resetOn items from the current input value. */
  const resetOn = parseResetOn(text, storeSet)
  /** Normalized boundary spec containing the parsed `resetOn` list. */
  const next: IBoundarySpec = normalizeBoundary({ ...view.spec, resetOn })
  onPatch?.({ op: 'boundary', boundary: next })
  return formatResetOn(next.resetOn)
}

export default definePart({
  examples: [{ boundary: {} }],
  library: 'studio',
  component: 'StudioBoundarySection',
  props: {
    boundary: 'object',
    enabledLabel: 'string',
    fallbackLabel: 'string',
    fallbackTextLabel: 'string',
    resetOnLabel: 'string',
    readOnly: 'boolean'
  },
  events: ['patch'],
  eventPayloads: { patch: 'studio-action' }
})

/** Inspector section editing the selected node's declarative `boundary` layer. */
export function StudioBoundarySection(props: IBoundarySectionProps) {
  /** Derived boundary view model for the active selection. */
  const view = props.boundary
  /** Current formatted resetOn text derived from the page draft. */
  const derivedReset = view?.resetOnText ?? ''
  /** Active selected node id used to reset draft state across selection changes. */
  const activeNodeId = view?.nodeId ?? ''
  /** Local draft for `resetOn` input so trailing commas/spaces are preserved while typing. */
  const [resetDraft, setResetDraft] = useState(derivedReset)
  /** Tracks the last normalized resetOn string emitted by this input to avoid clobbering mid-edit. */
  const lastEmittedRef = useRef<string>(derivedReset)
  /** Tracks the last node id synced into `resetDraft`. */
  const lastNodeRef = useRef<string>(activeNodeId)

  useEffect(() => {
    if (lastNodeRef.current !== activeNodeId || derivedReset !== lastEmittedRef.current) {
      lastNodeRef.current = activeNodeId
      lastEmittedRef.current = derivedReset
      setResetDraft(derivedReset)
    }
  }, [activeNodeId, derivedReset])

  if (!view) return null
  const readOnly = Boolean(props.readOnly)

  return (
    <div
      {...(props.attrs as object)}
      style={props.style}
      data-testid="boundary-section"
      className="flex flex-col gap-2 rounded-md border border-border bg-card p-2 text-xs"
    >
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor="boundary-toggle-switch" className="text-[11px] font-medium">
          {props.enabledLabel ?? 'Wrap in error boundary'}
        </Label>
        <Switch
          id="boundary-toggle-switch"
          size="sm"
          disabled={readOnly}
          data-testid="boundary-toggle"
          checked={view.enabled}
          onCheckedChange={(checked) => !readOnly && emitBoundaryToggle(checked, props.onPatch)}
        />
      </div>
      {view.enabled ? (
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-col gap-1">
            <Label htmlFor="boundary-fallback-text" className="text-[10px] text-muted-foreground">
              {props.fallbackTextLabel ?? 'Fallback text'}
            </Label>
            <Input
              id="boundary-fallback-text"
              disabled={readOnly}
              readOnly={readOnly}
              data-testid="boundary-fallback-text-input"
              value={view.fallbackText}
              placeholder="Something went wrong"
              onChange={(e) =>
                !readOnly &&
                emitBoundaryTextField(view.spec, 'fallbackText', e.target.value, props.onPatch)
              }
              className="h-7 text-[11px]"
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="boundary-fallback-part" className="text-[10px] text-muted-foreground">
              {props.fallbackLabel ?? 'Fallback part / fragment'}
            </Label>
            <Input
              id="boundary-fallback-part"
              disabled={readOnly}
              readOnly={readOnly}
              data-testid="boundary-fallback-input"
              value={view.fallback}
              placeholder="e.g. error-card"
              onChange={(e) =>
                !readOnly &&
                emitBoundaryTextField(view.spec, 'fallback', e.target.value, props.onPatch)
              }
              className="h-7 font-mono text-[11px]"
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="boundary-reset-on" className="text-[10px] text-muted-foreground">
              {props.resetOnLabel ?? 'Reset on (comma-separated)'}
            </Label>
            <Input
              id="boundary-reset-on"
              disabled={readOnly}
              readOnly={readOnly}
              data-testid="boundary-reset-on-input"
              value={resetDraft}
              placeholder="e.g. shell-demo.shouldCrash"
              onChange={(e) => {
                if (readOnly) return
                setResetDraft(e.target.value)
                lastEmittedRef.current = applyResetOnText(view, e.target.value, props.onPatch)
              }}
              onBlur={() => setResetDraft(view.resetOnText)}
              className="h-7 font-mono text-[11px]"
            />
          </div>
        </div>
      ) : null}
    </div>
  )
}
