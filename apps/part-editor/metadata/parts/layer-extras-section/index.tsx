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
      <div data-testid="inspector-motion" className="grid gap-4">
        <Label className="text-xs font-medium text-foreground">{catalog.motionTitle}</Label>
        <div className="grid grid-cols-2 gap-4">
          <div className="grid gap-2">
            <Label className="text-xs text-muted-foreground">{catalog.motionPreset}</Label>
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
                <SelectValue placeholder={catalog.motionNone} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">{catalog.motionNone}</SelectItem>
                <SelectItem value="fade">{catalog.motionFade}</SelectItem>
                <SelectItem value="slide">{catalog.motionSlide}</SelectItem>
                <SelectItem value="scale">{catalog.motionScale}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <label className="grid gap-2 text-xs text-muted-foreground">
            <span>{catalog.motionDuration}</span>
            <Input
              type="number"
              value={draft.motionDuration}
              placeholder="180"
              onChange={(e) => setDraft({ ...draft, motionDuration: e.target.value })}
              className="h-8 font-mono text-xs text-foreground"
            />
          </label>
        </div>
      </div>

      <div data-testid="inspector-hooks" className="grid gap-4 border-t border-border pt-4">
        <Label className="text-xs font-medium text-foreground">{catalog.hooksTitle}</Label>
        <div className="grid gap-4">
          <label className="grid gap-2 text-xs text-muted-foreground">
            <span>{catalog.hookName}</span>
            <Input
              value={draft.hookName}
              placeholder="live-tick"
              onChange={(e) => setDraft({ ...draft, hookName: e.target.value })}
              className="h-8 text-xs text-foreground"
            />
          </label>
          <label className="grid gap-2 text-xs text-muted-foreground">
            <span>{catalog.hookInterval}</span>
            <Input
              type="number"
              value={draft.hookInterval}
              placeholder="1000"
              onChange={(e) => setDraft({ ...draft, hookInterval: e.target.value })}
              className="h-8 font-mono text-xs text-foreground"
            />
          </label>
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

      <div data-testid="inspector-form" className="grid gap-4 border-t border-border pt-4">
        <Label className="text-xs font-medium text-foreground">{catalog.formTitle}</Label>
        <div className="grid gap-4">
          <label className="grid gap-2 text-xs text-muted-foreground">
            <span>{catalog.formModel}</span>
            <Input
              value={draft.formModel}
              placeholder="order-form"
              onChange={(e) => setDraft({ ...draft, formModel: e.target.value })}
              className="h-8 text-xs text-foreground"
            />
          </label>
          <div className="grid gap-2">
            <Label className="text-xs text-muted-foreground">{catalog.formEngine}</Label>
            <Select
              value={draft.formEngine}
              onValueChange={(v) => setDraft({ ...draft, formEngine: v === 'mini' ? 'mini' : 'rhf' })}
            >
              <SelectTrigger className="h-8 text-xs">
                <SelectValue placeholder="rhf" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="rhf">rhf</SelectItem>
                <SelectItem value="mini">mini</SelectItem>
              </SelectContent>
            </Select>
          </div>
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

      <div data-testid="inspector-when" className="grid gap-4 border-t border-border pt-4">
        <Label className="text-xs font-medium text-foreground">{catalog.whenTitle}</Label>
        <div className="grid gap-4">
          <label className="grid gap-2 text-xs text-muted-foreground">
            <span>{catalog.whenStore}</span>
            <Input
              value={draft.whenStore}
              placeholder="ui"
              onChange={(e) => setDraft({ ...draft, whenStore: e.target.value })}
              className="h-8 text-xs text-foreground"
            />
          </label>
          <label className="grid gap-2 text-xs text-muted-foreground">
            <span>{catalog.whenField}</span>
            <Input
              value={draft.whenField}
              placeholder="open"
              onChange={(e) => setDraft({ ...draft, whenField: e.target.value })}
              className="h-8 text-xs text-foreground"
            />
          </label>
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

      <div data-testid="inspector-template" className="grid gap-4 border-t border-border pt-4">
        <Label className="text-xs font-medium text-foreground">{catalog.templateTitle}</Label>
        <div className="grid gap-4">
          <label className="grid gap-2 text-xs text-muted-foreground">
            <span>{catalog.tplRowsStore}</span>
            <Input
              value={draft.tplStore}
              placeholder="orders"
              onChange={(e) => setDraft({ ...draft, tplStore: e.target.value })}
              className="h-8 text-xs text-foreground"
            />
          </label>
          <label className="grid gap-2 text-xs text-muted-foreground">
            <span>{catalog.tplRowsField}</span>
            <Input
              value={draft.tplField}
              placeholder="rows"
              onChange={(e) => setDraft({ ...draft, tplField: e.target.value })}
              className="h-8 text-xs text-foreground"
            />
          </label>
          <label className="grid gap-2 text-xs text-muted-foreground">
            <span>{catalog.tplItemKey}</span>
            <Input
              value={draft.tplItemKey}
              placeholder="id"
              onChange={(e) => setDraft({ ...draft, tplItemKey: e.target.value })}
              className="h-8 text-xs text-foreground"
            />
          </label>
        </div>
        <div className="flex items-center justify-between gap-2">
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
