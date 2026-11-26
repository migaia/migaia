/**
 * Structured node extra layers inspector (`studio:layer-extras-section`):
 * replaces raw JSON text boxes with structured controls (selects, switches, typed inputs)
 * for `motion`, `hooks`, `form`, `when`, and `template`, fully localized in `zh` and `en`.
 */
import { useEffect, useRef, useState } from 'react'
import { Button } from '@migaia/part-plugin-shadcn/ui/button'
import { Input } from '@migaia/part-plugin-shadcn/ui/input'
import { Label } from '@migaia/part-plugin-shadcn/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@migaia/part-plugin-shadcn/ui/select'
import { Switch } from '@migaia/part-plugin-shadcn/ui/switch'
import { definePart, type IRootProps } from '@migaia/part-host'
import { studioMessages } from '../../messages/studio.ts'
import type { INodePatch } from '../../types.ts'
import type { INodeExtrasView } from '../../types-ext.ts'

/** Structured draft fields backing the inspector controls (zero raw JSON editing). */
type IStructuredDraft = {
  readonly motionPreset: 'none' | 'fade' | 'slide' | 'scale'
  readonly motionDuration: string
  readonly hookName: string
  readonly hookInterval: string
  readonly formModel: string
  readonly formEngine: 'rhf' | 'mini'
  readonly formLeavePrompt: boolean
  readonly whenStore: string
  readonly whenField: string
  readonly tplStore: string
  readonly tplField: string
  readonly tplItemKey: string
  readonly tplRowSubscribe: boolean
}

/** Props accepted by `StudioLayerExtrasSection`. */
type ILayerExtrasProps = {
  readonly extras?: INodeExtrasView
  readonly locale?: 'en' | 'zh'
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
  const motionDuration =
    typeof motionObj?.duration === 'number' ? String(motionObj.duration) : '180'
  const whenObj = safeParse(view?.whenJson)
  const tplObj = safeParse(view?.templateRowsJson)
  const rawEngine = view?.formEngine === 'mini' ? 'mini' : 'rhf'
  return {
    motionPreset,
    motionDuration,
    hookName: '',
    hookInterval: '1000',
    formModel: view?.formModel ?? '',
    formEngine: rawEngine,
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
  library: 'studio',
  component: 'StudioLayerExtrasSection',
  props: { extras: 'object', locale: 'string' },
  events: ['patch'],
  eventPayloads: { patch: 'studio-action' }
})

/** Structured inspector section for motion, hooks, form, visibility, and list template layers. */
export function StudioLayerExtrasSection(props: ILayerExtrasProps) {
  const view = props.extras
  const nodeId = view?.nodeId ?? ''
  const catalog = studioMessages[props.locale ?? 'en'] ?? studioMessages.en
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
      <div data-testid="inspector-motion" className="grid gap-2">
        <Label className="text-xs font-medium text-muted-foreground">{catalog.motionTitle}</Label>
        <div className="grid grid-cols-2 gap-2">
          <Select
            value={draft.motionPreset}
            onValueChange={(v) => {
              const preset = v as IStructuredDraft['motionPreset']
              setDraft({ ...draft, motionPreset: preset })
              props.onPatch?.({
                op: 'motion',
                value:
                  preset === 'none'
                    ? undefined
                    : { preset, duration: Number(draft.motionDuration) || 180 },
                immediate: true
              })
            }}
          >
            <SelectTrigger className="h-8 text-xs">
              <SelectValue placeholder={catalog.motionPreset} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">{catalog.motionNone}</SelectItem>
              <SelectItem value="fade">{catalog.motionFade}</SelectItem>
              <SelectItem value="slide">{catalog.motionSlide}</SelectItem>
              <SelectItem value="scale">{catalog.motionScale}</SelectItem>
            </SelectContent>
          </Select>
          <Input
            type="number"
            value={draft.motionDuration}
            placeholder={catalog.motionDuration}
            onChange={(e) => setDraft({ ...draft, motionDuration: e.target.value })}
            className="h-8 font-mono text-xs"
          />
        </div>
      </div>

      <div data-testid="inspector-hooks" className="grid gap-2">
        <Label className="text-xs font-medium text-muted-foreground">{catalog.hooksTitle}</Label>
        <div className="grid grid-cols-[1fr_76px_auto] gap-2">
          <Input
            value={draft.hookName}
            placeholder={catalog.hookName}
            onChange={(e) => setDraft({ ...draft, hookName: e.target.value })}
            className="h-8 text-xs"
          />
          <Input
            type="number"
            value={draft.hookInterval}
            placeholder={catalog.hookInterval}
            onChange={(e) => setDraft({ ...draft, hookInterval: e.target.value })}
            className="h-8 font-mono text-xs"
          />
          <Button
            size="default"
            variant="outline"
            onClick={() =>
              props.onPatch?.({
                op: 'hooks',
                value:
                  draft.hookName.trim() === ''
                    ? undefined
                    : [{ use: draft.hookName.trim(), ms: Number(draft.hookInterval) || 1000 }],
                immediate: true
              })
            }
          >
            {catalog.apply}
          </Button>
        </div>
      </div>

      <div data-testid="inspector-form" className="grid gap-2">
        <Label className="text-xs font-medium text-muted-foreground">{catalog.formTitle}</Label>
        <div className="grid grid-cols-2 gap-2">
          <Input
            value={draft.formModel}
            placeholder={catalog.formModel}
            onChange={(e) => setDraft({ ...draft, formModel: e.target.value })}
            className="h-8 text-xs"
          />
          <Select
            value={draft.formEngine}
            onValueChange={(v) => setDraft({ ...draft, formEngine: v === 'mini' ? 'mini' : 'rhf' })}
          >
            <SelectTrigger className="h-8 text-xs">
              <SelectValue placeholder={catalog.formEngine} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="rhf">rhf</SelectItem>
              <SelectItem value="mini">mini</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="flex items-center justify-between gap-2">
          <label className="flex items-center gap-2 text-xs text-muted-foreground">
            <Switch
              checked={draft.formLeavePrompt}
              onCheckedChange={(checked) => setDraft({ ...draft, formLeavePrompt: checked })}
            />
            <span>{catalog.formLeavePrompt}</span>
          </label>
          <Button
            size="default"
            variant="outline"
            onClick={() =>
              props.onPatch?.({
                op: 'form',
                value:
                  draft.formModel.trim() === ''
                    ? undefined
                    : {
                        model: draft.formModel.trim(),
                        engine: draft.formEngine,
                        ...(draft.formLeavePrompt ? { leavePrompt: true } : {})
                      },
                immediate: true
              })
            }
          >
            {catalog.apply}
          </Button>
        </div>
      </div>

      <div data-testid="inspector-when" className="grid gap-2">
        <Label className="text-xs font-medium text-muted-foreground">{catalog.whenTitle}</Label>
        <div className="grid grid-cols-[1fr_1fr_auto] gap-2">
          <Input
            value={draft.whenStore}
            placeholder={catalog.whenStore}
            onChange={(e) => setDraft({ ...draft, whenStore: e.target.value })}
            className="h-8 text-xs"
          />
          <Input
            value={draft.whenField}
            placeholder={catalog.whenField}
            onChange={(e) => setDraft({ ...draft, whenField: e.target.value })}
            className="h-8 text-xs"
          />
          <Button
            size="default"
            variant="outline"
            onClick={() =>
              props.onPatch?.({
                op: 'when',
                value:
                  draft.whenStore.trim() && draft.whenField.trim()
                    ? { store: draft.whenStore.trim(), select: draft.whenField.trim() }
                    : undefined,
                immediate: true
              })
            }
          >
            {catalog.apply}
          </Button>
        </div>
      </div>

      <div data-testid="inspector-template" className="grid gap-2">
        <Label className="text-xs font-medium text-muted-foreground">{catalog.templateTitle}</Label>
        <div className="grid grid-cols-2 gap-2">
          <Input
            value={draft.tplStore}
            placeholder={catalog.tplRowsStore}
            onChange={(e) => setDraft({ ...draft, tplStore: e.target.value })}
            className="h-8 text-xs"
          />
          <Input
            value={draft.tplField}
            placeholder={catalog.tplRowsField}
            onChange={(e) => setDraft({ ...draft, tplField: e.target.value })}
            className="h-8 text-xs"
          />
        </div>
        <div className="flex items-center justify-between gap-2">
          <Input
            value={draft.tplItemKey}
            placeholder={catalog.tplItemKey}
            onChange={(e) => setDraft({ ...draft, tplItemKey: e.target.value })}
            className="h-8 w-24 text-xs"
          />
          <label className="flex items-center gap-2 text-xs text-muted-foreground">
            <Switch
              checked={draft.tplRowSubscribe}
              onCheckedChange={(checked) => setDraft({ ...draft, tplRowSubscribe: checked })}
            />
            <span>{catalog.tplRowSubscribe}</span>
          </label>
          <Button
            size="default"
            variant="outline"
            onClick={() =>
              props.onPatch?.({
                op: 'template',
                value:
                  draft.tplStore.trim() && draft.tplField.trim()
                    ? {
                        rows: { store: draft.tplStore.trim(), select: draft.tplField.trim() },
                        itemKey: draft.tplItemKey.trim() || 'id',
                        rowSubscribe: draft.tplRowSubscribe
                      }
                    : undefined,
                immediate: true
              })
            }
          >
            {catalog.apply}
          </Button>
        </div>
      </div>
    </div>
  )
}
