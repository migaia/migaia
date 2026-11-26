/**
 * Node extra layers inspector (`studio:layer-extras-section`):
 * edits `motion`, `hooks`, `form`, `when`, `template` (`virtual` + `rowSubscribe`), and chain `when`.
 */
import { useEffect, useRef, useState } from 'react'
import { Button } from '@migaia/part-plugin-shadcn/ui/button'
import { Input } from '@migaia/part-plugin-shadcn/ui/input'
import { Label } from '@migaia/part-plugin-shadcn/ui/label'
import { Switch } from '@migaia/part-plugin-shadcn/ui/switch'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { INodePatch } from '../../types.ts'
import type { INodeExtrasView } from '../../types-ext.ts'
import {
  commitChainWhenExtra,
  commitFormExtra,
  commitJsonExtra,
  commitTemplateExtra,
  draftFromView,
  type IExtrasDraft
} from './helpers.ts'

/** Props accepted by `StudioLayerExtrasSection`. */
type ILayerExtrasProps = {
  readonly extras?: INodeExtrasView
  readonly onPatch?: (patch: INodePatch) => void
} & IRootProps

export default definePart({
  library: 'studio',
  component: 'StudioLayerExtrasSection',
  props: { extras: 'object' },
  events: ['patch'],
  eventPayloads: { patch: 'studio-action' }
})

/** Inspector section editing `motion`, `hooks`, `form`, `when`, `template`, and chain `when`. */
export function StudioLayerExtrasSection(props: ILayerExtrasProps) {
  /** Derived layer-extras view model for the selected node. */
  const view = props.extras
  /** Active node id used to resync draft text on selection switches. */
  const nodeId = view?.nodeId ?? ''
  /** Local form draft values for all 6 layer editors. */
  const [draft, setDraft] = useState<IExtrasDraft>(() => draftFromView(view))
  /** Validation feedback shown when invalid JSON is submitted. */
  const [errorMsg, setErrorMsg] = useState('')
  /** Tracks last synced node id so typing is not clobbered. */
  const syncedNodeRef = useRef(nodeId)

  useEffect(() => {
    if (syncedNodeRef.current !== nodeId) {
      syncedNodeRef.current = nodeId
      setDraft(draftFromView(view))
      setErrorMsg('')
    }
  }, [nodeId, view])

  if (!view || !view.nodeId) return null

  return (
    <div {...(props.attrs as object)} style={props.style} className="flex flex-col gap-2 rounded-md border border-border bg-card p-2 text-xs">
      <div data-testid="inspector-motion" className="flex flex-col gap-1">
        <Label className="text-[10px] text-muted-foreground">Motion (JSON)</Label>
        <div className="flex gap-1">
          <Input value={draft.motion} placeholder='{"preset":"fade","duration":200}' onChange={(e) => setDraft({ ...draft, motion: e.target.value })} className="h-7 flex-1 font-mono text-[11px]" />
          <Button size="xs" variant="outline" onClick={() => setErrorMsg(commitJsonExtra('motion', draft.motion, props.onPatch))}>Apply</Button>
        </div>
      </div>

      <div data-testid="inspector-hooks" className="flex flex-col gap-1">
        <Label className="text-[10px] text-muted-foreground">Hooks (JSON array)</Label>
        <div className="flex gap-1">
          <Input value={draft.hooks} placeholder='[{"use":"live-tick","as":"t"}]' onChange={(e) => setDraft({ ...draft, hooks: e.target.value })} className="h-7 flex-1 font-mono text-[11px]" />
          <Button size="xs" variant="outline" onClick={() => setErrorMsg(commitJsonExtra('hooks', draft.hooks, props.onPatch))}>Apply</Button>
        </div>
      </div>

      <div data-testid="inspector-form" className="flex flex-col gap-1">
        <Label className="text-[10px] text-muted-foreground">Form (model / engine / discriminator / leavePrompt)</Label>
        <div className="grid grid-cols-2 gap-1">
          <Input value={draft.formModel} placeholder="model id" onChange={(e) => setDraft({ ...draft, formModel: e.target.value })} className="h-7 font-mono text-[11px]" />
          <Input value={draft.formEngine} placeholder="engine (rhf)" onChange={(e) => setDraft({ ...draft, formEngine: e.target.value })} className="h-7 font-mono text-[11px]" />
          <Input value={draft.formDiscriminator} placeholder="discriminator" onChange={(e) => setDraft({ ...draft, formDiscriminator: e.target.value })} className="h-7 font-mono text-[11px]" />
          <Input value={draft.formLeavePrompt} placeholder="leavePrompt" onChange={(e) => setDraft({ ...draft, formLeavePrompt: e.target.value })} className="h-7 font-mono text-[11px]" />
        </div>
        <Button size="xs" variant="outline" className="self-end" onClick={() => commitFormExtra(draft, props.onPatch)}>Apply Form</Button>
      </div>

      <div data-testid="inspector-when" className="flex flex-col gap-1">
        <Label className="text-[10px] text-muted-foreground">When Condition (JSON)</Label>
        <div className="flex gap-1">
          <Input value={draft.when} placeholder='{"store":"ui","select":"open"}' onChange={(e) => setDraft({ ...draft, when: e.target.value })} className="h-7 flex-1 font-mono text-[11px]" />
          <Button size="xs" variant="outline" onClick={() => setErrorMsg(commitJsonExtra('when', draft.when, props.onPatch))}>Apply</Button>
        </div>
      </div>

      <div data-testid="inspector-template" className="flex flex-col gap-1">
        <Label className="text-[10px] text-muted-foreground">Template (rows, itemKey, rowSubscribe, virtual)</Label>
        <Input value={draft.tplRows} placeholder='{"store":"items","select":"list"}' onChange={(e) => setDraft({ ...draft, tplRows: e.target.value })} className="h-7 font-mono text-[11px]" />
        <div className="grid grid-cols-2 gap-1">
          <Input value={draft.tplItemKey} placeholder="itemKey (id)" onChange={(e) => setDraft({ ...draft, tplItemKey: e.target.value })} className="h-7 font-mono text-[11px]" />
          <label className="flex items-center justify-between rounded border border-border px-2 text-[10px]">
            <span>rowSubscribe</span>
            <Switch size="sm" checked={draft.tplRowSubscribe} onCheckedChange={(checked) => setDraft({ ...draft, tplRowSubscribe: checked })} />
          </label>
        </div>
        <div className="grid grid-cols-3 gap-1">
          <Input value={draft.tplItemHeight} placeholder="itemHeight" onChange={(e) => setDraft({ ...draft, tplItemHeight: e.target.value })} className="h-7 font-mono text-[10px]" />
          <Input value={draft.tplOverscan} placeholder="overscan" onChange={(e) => setDraft({ ...draft, tplOverscan: e.target.value })} className="h-7 font-mono text-[10px]" />
          <Input value={draft.tplHeight} placeholder="height" onChange={(e) => setDraft({ ...draft, tplHeight: e.target.value })} className="h-7 font-mono text-[10px]" />
        </div>
        <Button size="xs" variant="outline" className="self-end" onClick={() => setErrorMsg(commitTemplateExtra(draft, props.onPatch))}>Apply Template</Button>
      </div>

      <div data-testid="inspector-chain-when" className="flex flex-col gap-1">
        <Label className="text-[10px] text-muted-foreground">Event Chain When (event + condition JSON)</Label>
        <div className="flex gap-1">
          <Input value={draft.chainEvent} placeholder="press" onChange={(e) => setDraft({ ...draft, chainEvent: e.target.value })} className="h-7 w-20 font-mono text-[11px]" />
          <Input value={draft.chainWhen} placeholder='{"store":"ui","select":"ready"}' onChange={(e) => setDraft({ ...draft, chainWhen: e.target.value })} className="h-7 flex-1 font-mono text-[11px]" />
          <Button size="xs" variant="outline" onClick={() => setErrorMsg(commitChainWhenExtra(draft.chainEvent, draft.chainWhen, props.onPatch))}>Apply</Button>
        </div>
      </div>

      {errorMsg ? <p className="font-mono text-[10px] text-destructive">{errorMsg}</p> : null}
    </div>
  )
}
