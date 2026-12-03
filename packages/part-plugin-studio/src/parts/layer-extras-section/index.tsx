/**
 * Structured node extra layers inspector (`studio:layer-extras-section`): coordinates
 * `MotionHookFields` and `FormWhenTemplateFields` cleanly under 100 lines.
 */
import { useEffect, useRef, useState } from 'react'
import { definePart, normalizeUiLocale, type IRootProps } from '@migaia/part-host'
import { studioMessages } from '../../studio-helpers/messages.ts'
import type { INodePatch } from '../../studio-helpers/types.ts'
import type { INodeExtrasView } from '../../studio-helpers/types-ext.ts'
import { FormWhenTemplateFields } from './form-when-tpl.tsx'
import { MotionHookFields, type IStructuredDraft } from './motion-hooks.tsx'

/** Props accepted by `StudioLayerExtrasSection`. */
type ILayerExtrasProps = {
  readonly extras?: INodeExtrasView
  readonly locale?: 'en' | 'zh'
  readonly readOnly?: boolean
  readonly onPatch?: (patch: INodePatch) => void
} & IRootProps

/** Parses a JSON string safely for hydrating structured fields from existing node layers. */
function safeParse(raw: string | undefined): Record<string, unknown> | undefined {
  if (!raw || raw.trim() === '') return undefined
  try {
    const parsed = JSON.parse(raw) as unknown
    return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : undefined
  } catch {
    return undefined
  }
}

/** Builds structured draft state from `INodeExtrasView`. */
function buildStructuredDraft(view: INodeExtrasView | undefined): IStructuredDraft {
  const motionObj = safeParse(view?.motionJson)
  const rawPreset = typeof motionObj?.preset === 'string' ? motionObj.preset : 'none'
  const motionPreset: IStructuredDraft['motionPreset'] =
    rawPreset === 'fade' || rawPreset === 'slide' || rawPreset === 'scale' ? rawPreset : 'none'
  const whenObj = safeParse(view?.whenJson)
  const tplObj = safeParse(view?.templateRowsJson)
  return {
    motionPreset,
    motionDuration: typeof motionObj?.duration === 'number' ? String(motionObj.duration) : '180',
    hookName: '',
    hookInterval: '1000',
    formModel: view?.formModel ?? '',
    formEngine: view?.formEngine === 'mini' ? 'mini' : 'rhf',
    formLeavePrompt: Boolean(view?.formLeavePrompt),
    whenStore: typeof whenObj?.store === 'string' ? whenObj.store : '',
    whenField: typeof whenObj?.select === 'string' ? whenObj.select : '',
    tplStore: typeof tplObj?.store === 'string' ? tplObj.store : '',
    tplField: typeof tplObj?.select === 'string' ? tplObj.select : '',
    tplItemKey: view?.templateItemKey ?? 'id',
    tplRowSubscribe: Boolean(view?.templateRowSubscribe)
  }
}

export default definePart({
  examples: [{ extras: {} }],
  library: 'studio',
  component: 'StudioLayerExtrasSection',
  props: { extras: 'object', locale: 'string', readOnly: 'boolean' },
  events: ['patch'],
  eventPayloads: { patch: 'studio-action' }
})

/** Structured inspector section for motion, hooks, form, visibility, and list template layers. */
export function StudioLayerExtrasSection(props: ILayerExtrasProps) {
  const view = props.extras
  const nodeId = view?.nodeId ?? ''
  const catalog = studioMessages[normalizeUiLocale(props.locale)]
  const [draft, setDraft] = useState<IStructuredDraft>(() => buildStructuredDraft(view))
  const syncedNodeRef = useRef(nodeId)

  useEffect(() => {
    if (syncedNodeRef.current !== nodeId) {
      syncedNodeRef.current = nodeId
      setDraft(buildStructuredDraft(view))
    }
  }, [nodeId, view])

  if (!view || !view.nodeId) return null

  return (
    <div
      {...(props.attrs as object)}
      style={props.style}
      className="grid gap-4 rounded-lg border border-border bg-card p-3 text-xs"
    >
      <MotionHookFields
        draft={draft}
        catalog={catalog}
        readOnly={Boolean(props.readOnly)}
        onDraft={setDraft}
        onPatch={props.onPatch}
      />
      <FormWhenTemplateFields
        draft={draft}
        catalog={catalog}
        locale={props.locale}
        readOnly={Boolean(props.readOnly)}
        onDraft={setDraft}
        onPatch={props.onPatch}
      />
    </div>
  )
}
