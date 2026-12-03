/** Motion and Hook structured sub-fields for `StudioLayerExtrasSection`. */
import { Button } from '@migaia/part-plugin-shadcn/ui/button'
import { Input } from '@migaia/part-plugin-shadcn/ui/input'
import { Label } from '@migaia/part-plugin-shadcn/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@migaia/part-plugin-shadcn/ui/select'
import type { INodePatch } from '../../studio-helpers/types.ts'

/** Structured draft shape shared across layer-extras sub-panels. */
export type IStructuredDraft = {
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

/** Localized catalog slice consumed by layer-extras sub-panels. */
export type IExtrasLabels = Readonly<Record<string, string>>

/** Renders Motion preset/duration and Hook name/interval structured controls. */
export function MotionHookFields(props: {
  readonly draft: IStructuredDraft
  readonly catalog: IExtrasLabels
  readonly readOnly?: boolean
  readonly onDraft: (next: IStructuredDraft) => void
  readonly onPatch?: (patch: INodePatch) => void
}) {
  const { draft, catalog, onDraft, onPatch } = props
  const readOnly = Boolean(props.readOnly)
  return (
    <>
      <div data-testid="inspector-motion" className="grid gap-4">
        <Label className="text-xs font-medium text-foreground">{catalog.motionTitle}</Label>
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-3">
          <div className="grid gap-2">
            <Label className="text-xs text-muted-foreground">{catalog.motionPreset}</Label>
            <Select
              value={draft.motionPreset}
              disabled={readOnly}
              onValueChange={(v) => {
                if (readOnly) return
                const preset = v as IStructuredDraft['motionPreset']
                onDraft({ ...draft, motionPreset: preset })
                onPatch?.({
                  op: 'motion',
                  value:
                    preset === 'none'
                      ? undefined
                      : { preset, duration: Number(draft.motionDuration) || 180 },
                  immediate: true
                })
              }}
            >
              <SelectTrigger disabled={readOnly} className="h-8 text-xs">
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
              disabled={readOnly}
              readOnly={readOnly}
              value={draft.motionDuration}
              placeholder="180"
              onChange={(e) => !readOnly && onDraft({ ...draft, motionDuration: e.target.value })}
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
              disabled={readOnly}
              readOnly={readOnly}
              value={draft.hookName}
              placeholder={catalog.hookNamePlaceholder}
              onChange={(e) => !readOnly && onDraft({ ...draft, hookName: e.target.value })}
              className="h-8 text-xs text-foreground"
            />
          </label>
          <label className="grid gap-2 text-xs text-muted-foreground">
            <span>{catalog.hookInterval}</span>
            <Input
              type="number"
              disabled={readOnly}
              readOnly={readOnly}
              value={draft.hookInterval}
              placeholder="1000"
              onChange={(e) => !readOnly && onDraft({ ...draft, hookInterval: e.target.value })}
              className="h-8 font-mono text-xs text-foreground"
            />
          </label>
          <Button
            size="default"
            variant="outline"
            disabled={readOnly}
            title={readOnly ? catalog.readOnlyHint : undefined}
            onClick={() =>
              onPatch?.({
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
    </>
  )
}
